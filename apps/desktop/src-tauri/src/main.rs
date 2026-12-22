#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use hold_my_spot::{
    db::Store,
    editor::{EditorCapture, Zed},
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
async fn detect_editor(root: Option<String>) -> Result<Option<EditorCapture>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        run(|| Zed::read_active(&Zed::database()?, root.as_deref().map(std::path::Path::new)))
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn entire_sessions(root: String) -> entire::EntireListResult {
    tauri::async_runtime::spawn_blocking(move || {
        entire::list_sessions("entire".as_ref(), root.as_ref())
    })
    .await
    .unwrap_or_default()
}
#[tauri::command]
async fn entire_session_info(root: String, id: String) -> Option<entire::EntireSessionDetail> {
    tauri::async_runtime::spawn_blocking(move || {
        entire::session_info("entire".as_ref(), root.as_ref(), &id)
    })
    .await
    .ok()
    .flatten()
}
#[tauri::command]
async fn inspect_slot(slot: Slot) -> Result<git::WorkspaceInspection, String> {
    tauri::async_runtime::spawn_blocking(move || run(|| git::inspect(&slot)))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn resume(root: String, active: Location) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || run(|| Zed::resume(root.as_ref(), &active)))
        .await
        .map_err(|e| e.to_string())?
}
fn main() {
    use tauri::webview::{PermissionKind, PermissionResponse};
    tauri::Builder::default()
        .on_permission_request(|view, kind| {
            if !matches!(kind, PermissionKind::Microphone) {
                return PermissionResponse::Default;
            }
            let local = view.url().is_ok_and(|url| {
                url.host_str() == Some("localhost")
                    && (url.scheme() == "tauri"
                        || (cfg!(debug_assertions)
                            && url.scheme() == "http"
                            && url.port() == Some(1420)))
            });
            if local && view.label() == "main" {
                PermissionResponse::Allow
            } else {
                PermissionResponse::Deny
            }
        })
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(dir.join("slots.db"));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list,
            save,
            update,
            delete,
            detect_editor,
            entire_sessions,
            entire_session_info,
            inspect_slot,
            resume
        ])
        .run(tauri::generate_context!())
        .expect("Desktop runtime failed");
}
