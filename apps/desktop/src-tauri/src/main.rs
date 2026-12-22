#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use hold_my_spot::{
    db::Store,
    editor::{Editor, VsCode},
    entire, git, Location, Slot,
};
use std::path::PathBuf;
use tauri::{Manager, State};

fn run<T>(f: impl FnOnce() -> anyhow::Result<T>) -> Result<T, String> {
    f().map_err(|e| e.to_string())
}
#[tauri::command]
fn list(db: State<PathBuf>) -> Result<Vec<Slot>, String> {
    run(|| Store::open(&db)?.list())
}
#[tauri::command]
async fn save(
    db: State<'_, PathBuf>,
    root: String,
    active: Option<Location>,
    next_move: Option<String>,
) -> Result<Slot, String> {
    let path = db.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        run(|| {
            let slot = git::capture(root.as_ref(), active, next_move)?;
            Store::open(&path)?.insert(&slot)?;
            Ok(slot)
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
fn update(db: State<PathBuf>, slot: Slot) -> Result<(), String> {
    run(|| Store::open(&db)?.update(&slot))
}
#[tauri::command]
fn delete(db: State<PathBuf>, id: String) -> Result<(), String> {
    run(|| Store::open(&db)?.delete(&id))
}
#[tauri::command]
async fn sessions(root: String, id: Option<String>) -> Option<serde_json::Value> {
    tauri::async_runtime::spawn_blocking(move || {
        entire::lookup("entire".as_ref(), root.as_ref(), id.as_deref())
    })
    .await
    .ok()
    .flatten()
}
#[tauri::command]
async fn resume(root: String, active: Location) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || run(|| VsCode.resume(root.as_ref(), &active)))
        .await
        .map_err(|e| e.to_string())?
}
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(dir.join("slots.db"));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list, save, update, delete, sessions, resume
        ])
        .run(tauri::generate_context!())
        .expect("Desktop runtime failed");
}
