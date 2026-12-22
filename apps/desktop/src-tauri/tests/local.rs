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
    rusqlite::Connection::open(&db)?.execute(
        "UPDATE slots SET data=json_remove(data,'$.title') WHERE id=?",
        [&first.id],
    )?;
    assert_eq!(Store::open(&db)?.list()?[1].title, None);
    first.title = Some("Checkout".into());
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
    assert!(!entire::list_sessions(&root.join("absent"), root).available);
    assert!(entire::session_info(&root.join("absent"), root, "abc").is_none());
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
    let inspection = git::inspect(&s)?;
    assert!(inspection.has_uncommitted_changes);
    assert_eq!(inspection.modified, ["cart file"]);
    assert_eq!(inspection.unchanged, ["src/new"]);
    assert_eq!(fs::read_to_string(root.join("cart file"))?, "later");
    run(&["switch", "-c", "next"]);
    run(&["add", "."]);
    run(&[
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=test@example.org",
        "commit",
        "-m",
        "new",
    ]);
    let head = run(&["rev-parse", "HEAD"]);
    let inspection = git::inspect(&s)?;
    assert!(inspection.head_changed && inspection.branch_changed);
    assert!(!inspection.has_uncommitted_changes);
    assert_eq!(run(&["branch", "--show-current"]), "next");
    assert_eq!(run(&["rev-parse", "HEAD"]), head);
    assert_ne!(
        s.fingerprints["cart file"],
        git::capture(
            root,
            Some(Location {
                path: "cart file".into(),
                line: 1
            }),
            None
        )?
        .fingerprints["cart file"]
    );
    Ok(())
}

#[test]
fn zed_reads_local_selection_and_scroll_fallback() -> anyhow::Result<()> {
    use hold_my_spot::editor::Zed;
    let dir = tempdir()?;
    let root = dir.path();
    let other = tempdir()?;
    let path = root.join("db.sqlite");
    let db = rusqlite::Connection::open(&path)?;
    db.execute_batch("
        CREATE TABLE workspaces(workspace_id INTEGER PRIMARY KEY, paths TEXT, remote_connection_id INTEGER, timestamp TEXT);
        CREATE TABLE panes(pane_id INTEGER PRIMARY KEY, workspace_id INTEGER, active INTEGER);
        CREATE TABLE items(item_id INTEGER, workspace_id INTEGER, pane_id INTEGER, kind TEXT, position INTEGER, active INTEGER);
        CREATE TABLE editors(item_id INTEGER, workspace_id INTEGER, path BLOB, scroll_top_row INTEGER, buffer_path TEXT);
        CREATE TABLE editor_selections(item_id INTEGER PRIMARY KEY, editor_id INTEGER, workspace_id INTEGER, start INTEGER, end INTEGER);
        INSERT INTO panes VALUES(1,1,1);
        INSERT INTO items VALUES(7,1,1,'Editor',0,1);
    ")?;
    db.execute("INSERT INTO workspaces VALUES(1,?,NULL,'2026-01-02'),(2,?,NULL,'2026-01-01'),(3,?,1,'2026-01-03')",
    rusqlite::params![format!("missing-dir\n{}",root.display()),other.path().to_str(),other.path().to_str()])?;
    let file = root.join("cart.ts");
    let prefix = "€€\ntax\n";
    fs::write(&file, format!("{prefix}x\ny\nz"))?;
    db.execute(
        "INSERT INTO editors VALUES(7,1,?,1,NULL)",
        [file.as_os_str().as_encoded_bytes()],
    )?;
    db.execute(
        "INSERT INTO editor_selections VALUES(9,7,1,?1,?1)",
        [prefix.len()],
    )?;
    let capture = Zed::read_active(&path, None)?.unwrap();
    assert_eq!(capture.project_root, root.to_str().unwrap());
    assert_eq!(
        capture.active,
        Some(Location {
            path: "cart.ts".into(),
            line: 3
        })
    );
    assert_eq!(
        Zed::read_active(&path, Some(other.path()))?
            .unwrap()
            .project_root,
        other.path().to_str().unwrap()
    );
    db.execute("DELETE FROM editor_selections", [])?;
    assert_eq!(
        Zed::read_active(&path, None)?.unwrap().active.unwrap().line,
        2
    );
    db.execute("UPDATE editors SET path=NULL, buffer_path='cart.ts'", [])?;
    assert_eq!(
        Zed::read_active(&path, None)?.unwrap().active.unwrap().path,
        "cart.ts"
    );
    db.execute("UPDATE editors SET path='/etc/passwd',buffer_path=NULL", [])?;
    assert!(Zed::read_active(&path, None)?.unwrap().active.is_none());
    Ok(())
}

#[test]
fn entire_filters_worktrees_and_persists_only_chosen_exchange() -> anyhow::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    let dir = tempdir()?;
    let root = dir.path().join("checkout");
    let other = dir.path().join("checkout-other");
    for worktree in [&root, &other] {
        fs::create_dir(worktree)?;
        assert!(Command::new("git")
            .current_dir(worktree)
            .args(["init", "-q"])
            .status()?
            .success());
    }
    let binary = dir.path().join("entire");
    fs::write(
        &binary,
        r#"#!/bin/sh
case "$*" in
  'session list --json')
    cat <<JSON
{"sessions":[
 {"session_id":"a","agent":"One","worktree":"$PWD/."},
 {"sessionId":"b","agent":"Two","worktreePath":"$PWD","summary":"Tax"},
 {"id":"c","agent":"Three","worktree":"$PWD/../checkout-other","repo_root":"$PWD"},
 {"id":"d","agent":"Four"}]}
JSON
    ;;
  'session info b --json')
    echo '{"session_id":"b","agent":"Two","touched_files":["cart.ts"],"checkpoint_id":"rev","turns":[{"id":"1","label":"Other","excerpt":"Skip this"},{"id":"2","prompt":"Check tax","summary":"Tax ruled out"}]}'
    ;;
  *) exit 1 ;;
esac
"#,
    )?;
    fs::set_permissions(&binary, fs::Permissions::from_mode(0o755))?;
    let db = dir.path().join("slots.db");
    let mut slot = git::capture(&root, None, None)?;
    Store::open(&db)?.insert(&slot)?;
    let list = entire::list_sessions(&binary, &root);
    assert!(list.available);
    assert_eq!(
        list.sessions
            .iter()
            .map(|s| s.session_id.as_str())
            .collect::<Vec<_>>(),
        ["a", "b"]
    );
    let session = &list.sessions[1];
    assert_eq!(session.title.as_deref(), Some("Tax"));
    let info = entire::session_info(&binary, &root, &session.session_id).unwrap();
    assert_eq!(info.exchanges.len(), 2);
    let exchange = &info.exchanges[1];
    assert_eq!(exchange.id, "2");
    assert_eq!(exchange.label, "Check tax");
    slot.clue = Some(Clue {
        agent: info.agent,
        session_id: info.session_id,
        files: info.files,
        checkpoint: info.checkpoint,
        excerpt: exchange.excerpt.clone(),
    });
    Store::open(&db)?.update(&slot)?;
    assert_eq!(
        Store::open(&db)?.list()?.remove(0).clue,
        Some(Clue {
            agent: "Two".into(),
            session_id: "b".into(),
            files: vec!["cart.ts".into()],
            checkpoint: Some("rev".into()),
            excerpt: "Tax ruled out".into()
        })
    );
    for script in ["exit 1", "echo broken"] {
        fs::write(&binary, format!("#!/bin/sh\n{script}\n"))?;
        let list = entire::list_sessions(&binary, &root);
        assert!(!list.available && list.sessions.is_empty());
    }
    Ok(())
}

// Run the real launcher with an isolated PATH so this test never opens a GUI
// or changes the environment of other tests running in parallel.
#[test]
fn zed_resume_uses_canonical_target_and_fallbacks() -> anyhow::Result<()> {
    use hold_my_spot::editor::Zed;
    use std::os::unix::fs::PermissionsExt;
    const CHILD: &str = "SPOT_TEST_ZED_CHILD";
    if std::env::var_os(CHILD).is_none() {
        let dir = tempdir()?;
        let result = Command::new(std::env::current_exe()?)
            .args(["--exact", "zed_resume_uses_canonical_target_and_fallbacks"])
            .current_dir(dir.path())
            .env("PATH", dir.path())
            .env(CHILD, "1")
            .output()?;
        assert!(
            result.status.success(),
            "{}",
            String::from_utf8_lossy(&result.stdout)
        );
        assert_eq!(fs::read_to_string(dir.path().join("completed"))?, "ok");
        return Ok(());
    }
    let root = std::env::current_dir()?;
    let loc = Location {
        path: "cart file.ts".into(),
        line: 12,
    };
    fs::write(&loc.path, "test")?;
    let target = format!("{}:12", root.join(&loc.path).display());
    for binary in ["zeditor", "zed"] {
        fs::write(
            binary,
            "#!/bin/sh\n[ \"$#\" = 1 ] || exit 1\nprintf '%s' \"$1\" > \"$0.target\"\n",
        )?;
        fs::set_permissions(binary, fs::Permissions::from_mode(0o755))?;
    }
    for binary in ["zeditor", "zed"] {
        assert_eq!(Zed::resume(&root, &loc)?, "Opened in Zed");
        assert_eq!(fs::read_to_string(format!("{binary}.target"))?, target);
        fs::remove_file(binary)?;
    }
    assert_eq!(
        Zed::resume(&root, &loc)?,
        format!("Open manually at {target}")
    );
    fs::write("completed", "ok")?;
    Ok(())
}

#[test]
fn stale_moved_and_missing_workspace_are_safe() -> anyhow::Result<()> {
    let dir = tempdir()?;
    let root = dir.path();
    let file = root.join("original");
    fs::write(&file, "one\ntwo\nthree")?;
    let slot = git::capture(
        root,
        Some(Location {
            path: "original".into(),
            line: 3,
        }),
        Some("touch executed".into()),
    )?;
    assert!(!git::inspect(&slot)?.active_line_stale);
    fs::write(&file, "one\ntwo\n")?;
    let check = git::inspect(&slot)?;
    assert!(check.active_line_stale);
    assert_eq!(check.active_line_count, Some(2));
    fs::rename(&file, root.join("moved"))?;
    fs::create_dir(root.join("target"))?;
    fs::write(root.join("target/skip"), "ignored")?;
    std::os::unix::fs::symlink("/etc/passwd", root.join("outside"))?;
    let check = git::inspect(&slot)?;
    assert!(check.active_missing);
    assert_eq!(check.missing, ["original"]);
    assert_eq!(check.files, ["moved"]);
    assert_eq!(fs::read_to_string(root.join("moved"))?, "one\ntwo\n");
    dir.close()?;
    let missing = git::inspect(&slot)?;
    assert!(!missing.project_exists && missing.active_missing);
    assert_eq!(missing.missing, ["original"]);
    assert!(missing.files.is_empty());
    Ok(())
}
