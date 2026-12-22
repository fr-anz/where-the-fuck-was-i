use crate::{git, Location};
use anyhow::{Context, Result};
use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde::Serialize;
use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Command,
};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditorCapture {
    pub project_root: String,
    pub active: Option<Location>,
}

pub struct Zed;
impl Zed {
    pub fn database() -> Result<PathBuf> {
        let data = env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .or_else(|| env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share")))
            .context("Cannot locate Zed data directory")?;
        Ok(data.join("zed/db/0-stable/db.sqlite"))
    }

    pub fn read_active(
        db_path: &Path,
        preferred_root: Option<&Path>,
    ) -> Result<Option<EditorCapture>> {
        if !db_path.try_exists()? {
            return Ok(None);
        }
        let preferred = preferred_root.map(Path::canonicalize).transpose()?;
        let db = Connection::open_with_flags(db_path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        let mut query = db.prepare(
            "SELECT workspace_id, paths FROM workspaces
             WHERE remote_connection_id IS NULL AND paths IS NOT NULL
             ORDER BY timestamp DESC, workspace_id DESC",
        )?;
        let mut rows = query.query([])?;
        while let Some(row) = rows.next()? {
            let paths: String = row.get(1)?;
            for workspace in paths
                .lines()
                .filter_map(|p| Path::new(p).canonicalize().ok())
                .filter(|p| p.is_dir())
            {
                let root = git::toplevel(&workspace).unwrap_or_else(|| workspace.clone());
                if preferred
                    .as_ref()
                    .is_some_and(|p| p != &workspace && p != &root)
                {
                    continue;
                }
                let active = active_location(&db, row.get(0)?, &workspace, &root)?;
                return Ok(Some(EditorCapture {
                    project_root: root.to_string_lossy().into_owned(),
                    active,
                }));
            }
        }
        Ok(None)
    }

    pub fn resume(root: &Path, loc: &Location) -> Result<String> {
        anyhow::ensure!(loc.line > 0, "Invalid line");
        let file = git::local_file(&root.canonicalize()?, &loc.path)?;
        let target = format!("{}:{}", file.display(), loc.line);
        for binary in ["zeditor", "zed"] {
            if Command::new(binary)
                .arg(&target)
                .status()
                .is_ok_and(|s| s.success())
            {
                return Ok("Opened in Zed".into());
            }
        }
        Ok(format!("Open manually at {target}"))
    }
}

fn active_location(
    db: &Connection,
    id: i64,
    workspace: &Path,
    root: &Path,
) -> Result<Option<Location>> {
    let editor = db
        .query_row(
            "SELECT CAST(e.path AS TEXT), e.buffer_path, COALESCE(e.scroll_top_row,0),
            (SELECT start FROM editor_selections s WHERE s.workspace_id=e.workspace_id
             AND s.editor_id=e.item_id ORDER BY s.item_id LIMIT 1)
         FROM panes p JOIN items i USING(workspace_id,pane_id)
         JOIN editors e USING(workspace_id,item_id)
         WHERE p.workspace_id=? AND p.active=1 AND i.active=1 AND i.kind='Editor' LIMIT 1",
            [id],
            |r| {
                Ok((
                    r.get::<_, Option<String>>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, i64>(2)?,
                    r.get::<_, Option<usize>>(3)?,
                ))
            },
        )
        .optional()?;
    let Some((path, buffer, scroll, start)) = editor else {
        return Ok(None);
    };
    for candidate in [path, buffer].into_iter().flatten() {
        let absolute = workspace.join(candidate);
        let Some(relative) = absolute.strip_prefix(root).ok().and_then(Path::to_str) else {
            continue;
        };
        let Ok(file) = git::local_file(root, relative) else {
            continue;
        };
        let line = start
            .and_then(|offset| {
                let bytes = fs::read(file).ok()?;
                Some(bytes.iter().take(offset).filter(|&&b| b == b'\n').count() as u32)
            })
            .unwrap_or(scroll.max(0) as u32)
            .saturating_add(1);
        return Ok(Some(Location {
            path: relative.into(),
            line,
        }));
    }
    Ok(None)
}
