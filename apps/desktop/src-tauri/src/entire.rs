use serde_json::Value;
use std::{path::Path, process::Command};

// Called separately from capture. Raw responses never leave local IPC.
pub fn lookup(binary: &Path, root: &Path, id: Option<&str>) -> Option<Value> {
    let mut cmd = Command::new(binary);
    cmd.current_dir(root).arg("session");
    match id {
        Some(s) if !s.is_empty() && !s.starts_with('-') => cmd.args(["info", s]),
        Some(_) => return None,
        None => cmd.arg("list"),
    };
    let out = cmd.arg("--json").output().ok()?;
    if !out.status.success() {
        return None;
    }
    serde_json::from_slice(&out.stdout).ok()
}
