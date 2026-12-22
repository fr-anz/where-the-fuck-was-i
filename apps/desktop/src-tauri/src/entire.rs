use serde::Serialize;
use serde_json::Value;
use std::{path::Path, process::Command};

// Called separately from capture. Raw responses never leave local IPC.
fn lookup(binary: &Path, root: &Path, id: Option<&str>) -> Option<Value> {
    let mut cmd = Command::new(binary);
    cmd.current_dir(root).arg("session");
    match id {
        Some(s) if !s.trim().is_empty() && !s.starts_with('-') => cmd.args(["info", s]),
        Some(_) => return None,
        None => cmd.arg("list"),
    };
    let out = cmd.arg("--json").output().ok()?;
    if !out.status.success() {
        return None;
    }
    serde_json::from_slice(&out.stdout).ok()
}

#[derive(Debug, Default, Serialize)]
pub struct EntireListResult {
    pub available: bool,
    pub sessions: Vec<EntireSessionSummary>,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntireSessionSummary {
    pub session_id: String,
    pub agent: String,
    pub worktree: String,
    pub checkpoint: Option<String>,
    pub updated_at: Option<String>,
    pub title: Option<String>,
}
#[derive(Debug, Serialize)]
pub struct EntireExchange {
    pub id: String,
    pub label: String,
    pub excerpt: String,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntireSessionDetail {
    pub session_id: String,
    pub agent: String,
    pub files: Vec<String>,
    pub checkpoint: Option<String>,
    pub exchanges: Vec<EntireExchange>,
}
fn text(row: &Value, keys: &[&str]) -> Option<String> {
    keys.iter().find_map(|k| {
        row[k]
            .as_str()
            .filter(|s| !s.trim().is_empty())
            .map(String::from)
    })
}
fn array<'a>(row: &'a Value, keys: &[&str]) -> &'a [Value] {
    keys.iter()
        .find_map(|k| row[k].as_array())
        .map_or(&[], Vec::as_slice)
}
fn session_id(row: &Value) -> Option<String> {
    text(row, &["session_id", "sessionId", "id"]).filter(|s| !s.starts_with('-'))
}
fn checkpoint(row: &Value) -> Option<String> {
    text(row, &["checkpoint", "checkpoint_id", "checkpointId"])
}
fn worktree(row: &Value) -> Option<String> {
    text(
        row,
        &[
            "worktree",
            "worktree_path",
            "worktreePath",
            "cwd",
            "repo_root",
            "path",
        ],
    )
}
fn matches_root(path: &str, root: &Path, top: Option<&Path>) -> bool {
    let path = Path::new(path);
    path.is_absolute()
        && path
            .canonicalize()
            .is_ok_and(|p| p == root || Some(p.as_path()) == top)
}

pub fn list_sessions(binary: &Path, root: &Path) -> EntireListResult {
    let Ok(root) = root.canonicalize() else {
        return EntireListResult::default();
    };
    let Some(data) = lookup(binary, &root, None) else {
        return EntireListResult::default();
    };
    let Some(rows) = data.as_array().or_else(|| data["sessions"].as_array()) else {
        return EntireListResult::default();
    };
    let top = crate::git::toplevel(&root);
    let sessions = rows
        .iter()
        .filter_map(|row| {
            let path = worktree(row)?;
            if !matches_root(&path, &root, top.as_deref()) {
                return None;
            }
            Some(EntireSessionSummary {
                session_id: session_id(row)?,
                agent: text(row, &["agent"]).unwrap_or_else(|| "Unknown agent".into()),
                worktree: path,
                checkpoint: checkpoint(row),
                updated_at: text(row, &["updated_at", "updatedAt"]),
                title: text(row, &["title", "summary"]),
            })
        })
        .collect();
    EntireListResult {
        available: true,
        sessions,
    }
}

pub fn session_info(binary: &Path, root: &Path, id: &str) -> Option<EntireSessionDetail> {
    let root = root.canonicalize().ok()?;
    let data = lookup(binary, &root, Some(id))?;
    if session_id(&data)? != id
        || worktree(&data)
            .is_some_and(|p| !matches_root(&p, &root, crate::git::toplevel(&root).as_deref()))
    {
        return None;
    }
    let files = array(&data, &["files", "touched_files", "touchedFiles"])
        .iter()
        .filter_map(|v| v.as_str().map(String::from))
        .collect();
    let exchanges = array(&data, &["exchanges", "turns", "messages"])
        .iter()
        .enumerate()
        .filter_map(|(i, row)| {
            let label = text(row, &["label", "prompt"]);
            let excerpt =
                text(row, &["excerpt", "summary", "content"]).or_else(|| label.clone())?;
            Some(EntireExchange {
                id: text(row, &["id"]).unwrap_or_else(|| i.to_string()),
                label: label.unwrap_or_else(|| format!("Exchange {}", i + 1)),
                excerpt,
            })
        })
        .collect();
    Some(EntireSessionDetail {
        session_id: id.into(),
        agent: text(&data, &["agent"])?,
        files,
        checkpoint: checkpoint(&data),
        exchanges,
    })
}
