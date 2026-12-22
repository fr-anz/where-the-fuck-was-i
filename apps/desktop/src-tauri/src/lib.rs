pub mod db;
pub mod editor;
pub mod entire;
pub mod git;

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Location {
    pub path: String,
    pub line: u32,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Clue {
    pub session_id: String,
    pub agent: String,
    pub files: Vec<String>,
    pub checkpoint: Option<String>,
    pub excerpt: String,
}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Slot {
    pub id: String,
    #[serde(default)]
    pub title: Option<String>,
    pub timestamp: i64,
    pub project_root: String,
    pub branch: Option<String>,
    pub head: Option<String>,
    pub changed: Vec<String>,
    pub untracked: Vec<String>,
    pub fingerprints: BTreeMap<String, String>,
    pub active: Option<Location>,
    pub next_move: Option<String>,
    pub clue: Option<Clue>,
}
