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
    let out = Command::new("git")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .current_dir(dir)
        .args(args)
        .output()?;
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
    root = toplevel(&root).unwrap_or(root);
    let Status {
        branch,
        head,
        changed,
        untracked,
    } = status(&root)?;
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
            fingerprints.insert(path.clone(), fingerprint(file)?);
        }
    }
    Ok(Slot {
        title: None,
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

fn fingerprint(file: PathBuf) -> Result<String> {
    let mut hash = Sha256::new();
    std::io::copy(&mut File::open(file)?, &mut hash)?;
    Ok(format!("{:x}", hash.finalize()))
}

#[derive(Default, serde::Serialize)]
pub struct Status {
    pub branch: Option<String>,
    pub head: Option<String>,
    pub changed: Vec<String>,
    pub untracked: Vec<String>,
}
fn status(root: &Path) -> Result<Status> {
    let mut changed = vec![];
    let mut untracked = vec![];
    let mut branch = None;
    let mut head = None;
    if toplevel(root).as_deref() == Some(root) {
        branch = git(root, &["symbolic-ref", "--short", "HEAD"])
            .ok()
            .map(|s| s.trim_end().to_owned());
        head = git(root, &["rev-parse", "--verify", "HEAD"])
            .ok()
            .map(|s| s.trim_end().to_owned());
        let status = git(
            root,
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

    Ok(Status {
        branch,
        head,
        changed,
        untracked,
    })
}

#[derive(Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceInspection {
    pub project_exists: bool,
    pub current: Status,
    pub branch_changed: bool,
    pub head_changed: bool,
    pub has_uncommitted_changes: bool,
    pub unchanged: Vec<String>,
    pub modified: Vec<String>,
    pub missing: Vec<String>,
    pub active_missing: bool,
    pub active_line_stale: bool,
    pub active_line_count: Option<u32>,
    pub files: Vec<String>,
}

fn candidates(root: &Path) -> Vec<String> {
    let mut dirs = vec![root.to_owned()];
    let mut files = vec![];
    while let Some(dir) = dirs.pop() {
        let Ok(entries) = dir.read_dir() else {
            continue;
        };
        for entry in entries.flatten() {
            if matches!(
                entry.file_name().to_str(),
                Some(".git" | "target" | "dist" | "node_modules")
            ) {
                continue;
            }
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if kind.is_dir() {
                dirs.push(entry.path())
            } else if kind.is_file() {
                if let Some(path) = entry.path().strip_prefix(root).ok().and_then(Path::to_str) {
                    files.push(path.to_owned());
                    if files.len() == 200 {
                        return files;
                    }
                }
            }
        }
    }
    files
}

pub fn inspect(slot: &Slot) -> Result<WorkspaceInspection> {
    let root = Path::new(&slot.project_root);
    let mut result = WorkspaceInspection::default();
    if !root.is_dir() || root.canonicalize()? != root {
        result.active_missing = slot.active.is_some();
        result.missing.extend(slot.fingerprints.keys().cloned());
        return Ok(result);
    }
    result.project_exists = true;
    let current = status(root)?;
    result.branch_changed = current.branch != slot.branch;
    result.head_changed = current.head != slot.head;
    result.has_uncommitted_changes = !current.changed.is_empty() || !current.untracked.is_empty();
    result.current = current;
    for (path, hash) in &slot.fingerprints {
        match local_file(root, path) {
            Err(_) => result.missing.push(path.clone()),
            Ok(file) => {
                if fingerprint(file)? == *hash {
                    result.unchanged.push(path.clone())
                } else {
                    result.modified.push(path.clone())
                }
            }
        }
    }
    if let Some(loc) = &slot.active {
        if let Ok(file) = local_file(root, &loc.path) {
            use std::io::{BufRead, BufReader};
            let mut reader = BufReader::new(File::open(file)?);
            let mut count = 0u32;
            while reader.skip_until(b'\n')? > 0 {
                count = count.saturating_add(1)
            }
            result.active_line_count = Some(count);
            result.active_line_stale = loc.line > count;
        } else {
            result.active_missing = true
        }
        if result.active_missing || result.active_line_stale {
            result.files = candidates(root);
            result.files.sort()
        }
    }
    Ok(result)
}
