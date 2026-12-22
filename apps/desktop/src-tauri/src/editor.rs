use crate::{git::local_file, Location};
use anyhow::Result;
use std::{path::Path, process::Command};

pub trait Editor {
    fn resume(&self, root: &Path, loc: &Location) -> Result<String>;
}
pub struct VsCode;
impl Editor for VsCode {
    fn resume(&self, root: &Path, loc: &Location) -> Result<String> {
        let file = local_file(&root.canonicalize()?, &loc.path)?;
        let target = format!("{}:{}", file.display(), loc.line);
        match Command::new("code").args(["--goto", &target]).status() {
            Ok(status) if status.success() => Ok("Opened in VS Code".into()),
            _ => Ok(format!("Open manually at {target}")),
        }
    }
}
