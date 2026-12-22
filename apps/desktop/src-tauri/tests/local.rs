use hold_my_spot::{db::Store, entire, git, Clue, Location};
use std::{fs, process::Command};
use tempfile::tempdir;

#[test]
fn two_projects_survive_restart_edit_and_delete() -> anyhow::Result<()> {
    let a = tempdir()?;
    let b = tempdir()?;
    let db = a.path().join("slots.db");
    let mut first = git::capture(a.path(), None, Some("Sum first".into()))?;
    let second = git::capture(b.path(), None, None)?;
    {
        let store = Store::open(&db)?;
        store.insert(&first)?;
        store.insert(&second)?;
    }
    assert_eq!(Store::open(&db)?.list()?, [second.clone(), first.clone()]);
    first.next_move = Some("Then round".into());
    first.clue = Some(Clue {
        session_id: "abc".into(),
        agent: "local".into(),
        files: vec!["cart".into()],
        checkpoint: None,
        excerpt: "Tax ruled out".into(),
    });
    Store::open(&db)?.update(&first)?;
    Store::open(&db)?.delete(&second.id)?;
    assert_eq!(Store::open(&db)?.list()?, [first]);
    Ok(())
}

#[test]
fn plain_folder_without_entire_can_save() -> anyhow::Result<()> {
    let dir = tempdir()?;
    let root = dir.path();
    for id in [None, Some("abc")] {
        assert!(entire::lookup(&root.join("absent"), root, id).is_none());
    }
    fs::write(root.join("cart"), "abc")?;
    let s = git::capture(
        root,
        Some(Location {
            path: "cart".into(),
            line: 1,
        }),
        None,
    )?;
    assert!(s.branch.is_none() && s.head.is_none());
    assert_eq!(
        s.fingerprints["cart"],
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
    Store::open(&root.join("slots.db"))?.insert(&s)?;
    assert!(git::local_file(root, "../cart").is_err());
    std::os::unix::fs::symlink("/etc/passwd", root.join("escape"))?;
    assert!(git::local_file(root, "escape").is_err());
    Ok(())
}

#[test]
fn git_status_and_hashes_follow_disk() -> anyhow::Result<()> {
    let dir = tempdir()?;
    let root = dir.path();
    let run = |args: &[&str]| {
        let out = Command::new("git")
            .current_dir(root)
            .env("GIT_CONFIG_GLOBAL", "/dev/null")
            .args(args)
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stderr)
        );
        String::from_utf8(out.stdout).unwrap().trim().to_owned()
    };
    run(&["init", "-b", "demo"]);
    assert!(git::capture(root, None, None)?.head.is_none());
    fs::write(root.join("cart file"), "before")?;
    run(&["add", "cart file"]);
    run(&[
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=test@example.org",
        "commit",
        "-m",
        "fixture",
    ]);
    fs::write(root.join("cart file"), "after")?;
    fs::create_dir(root.join("src"))?;
    fs::write(root.join("src/new"), "abc")?;
    let s = git::capture(&root.join("src"), None, None)?;
    assert_eq!(s.project_root, root.to_str().unwrap());
    assert_eq!(s.branch.as_deref(), Some("demo"));
    assert_eq!(s.head, Some(run(&["rev-parse", "HEAD"])));
    assert_eq!(s.changed, ["cart file"]);
    assert_eq!(s.untracked, ["src/new"]);
    assert_eq!(s.fingerprints.len(), 2);
    fs::write(root.join("cart file"), "later")?;
    assert_ne!(
        s.fingerprints["cart file"],
        git::capture(root, None, None)?.fingerprints["cart file"]
    );
    Ok(())
}
