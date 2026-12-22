use crate::{Location, Slot};
use anyhow::{ensure, Result};
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    path::{Component, Path, PathBuf},
    process::Command,
    time::{SystemTime, UNIX_EPOCH},
};

fn git(dir: &Path, args: &[&str]) -> Result<String> {
    let out = Command::new("git").current_dir(dir).args(args).output()?;
    ensure!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    Ok(String::from_utf8(out.stdout)?)
}
pub fn local_file(root: &Path, path: &str) -> Result<PathBuf> {
    ensure!(
        !path.is_empty()
            && Path::new(path)
                .components()
                .all(|c| matches!(c, Component::Normal(_))),
        "Expected a relative path"
    );
    let file = root.join(path).canonicalize()?;
    ensure!(
        file.starts_with(root) && file.is_file(),
        "File outside project or missing"
    );
    Ok(file)
}
pub(crate) fn toplevel(dir: &Path) -> Option<PathBuf> {
    let top = git(dir, &["rev-parse", "--show-toplevel"]).ok()?;
    Path::new(top.trim_end_matches('\n')).canonicalize().ok()
}
pub fn capture(dir: &Path, active: Option<Location>, next_move: Option<String>) -> Result<Slot> {
    let mut root = dir.canonicalize()?;
    ensure!(root.is_dir(), "Choose a project directory");
    let mut changed = vec![];
    let mut untracked = vec![];
    let mut branch = None;
    let mut head = None;
    if let Some(top) = toplevel(&root) {
        root = top;
        branch = git(&root, &["symbolic-ref", "--short", "HEAD"])
            .ok()
            .map(|s| s.trim_end().to_owned());
        head = git(&root, &["rev-parse", "--verify", "HEAD"])
            .ok()
            .map(|s| s.trim_end().to_owned());
        let status = git(
            &root,
            &[
                "status",
                "--porcelain=v1",
                "-z",
                "--no-renames",
                "--untracked-files=all",
            ],
        )?;
        for entry in status.split_terminator('\0') {
            let path = entry[3..].to_owned();
            if entry.starts_with("?? ") {
                untracked.push(path)
            } else {
                changed.push(path)
            }
        }
    }
    if let Some(loc) = &active {
        ensure!(loc.line > 0, "Invalid line");
        local_file(&root, &loc.path)?;
    }
    let mut fingerprints = std::collections::BTreeMap::new();
    for path in changed
        .iter()
        .chain(&untracked)
        .chain(active.iter().map(|l| &l.path))
    {
        if let Ok(file) = local_file(&root, path) {
            let mut hash = Sha256::new();
            std::io::copy(&mut File::open(file)?, &mut hash)?;
            fingerprints.insert(path.clone(), format!("{:x}", hash.finalize()));
        }
    }
    Ok(Slot {
        id: uuid::Uuid::new_v4().to_string(),
        timestamp: SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis() as i64,
        project_root: root.to_string_lossy().into_owned(),
        branch,
        head,
        changed,
        untracked,
        fingerprints,
        active,
        next_move,
        clue: None,
    })
}
