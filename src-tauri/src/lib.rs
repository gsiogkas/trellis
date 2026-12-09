use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::Manager;

mod migrate;

static LAUNCH_PATH: OnceLock<Option<String>> = OnceLock::new();

/// Folder path from `trellis /path` / `trellis .` (ignores Tauri/devtools flags).
fn resolve_launch_path() -> Option<String> {
    let cwd = std::env::current_dir().ok();
    for arg in std::env::args().skip(1) {
        if arg == "--" || arg.starts_with('-') {
            continue;
        }
        let raw = PathBuf::from(&arg);
        let joined = if raw.is_absolute() {
            raw
        } else if let Some(ref cwd) = cwd {
            cwd.join(raw)
        } else {
            raw
        };
        let path = joined.canonicalize().unwrap_or(joined);
        if path.is_file() {
            return path.parent().map(path_string);
        }
        return Some(path_string(&path));
    }
    None
}

fn path_string(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

#[tauri::command]
async fn rpc(cmd: String, args: Option<serde_json::Value>) -> Result<serde_json::Value, String> {
    let args = args.unwrap_or_else(|| serde_json::json!({}));
    tauri::async_runtime::spawn_blocking(move || trellis_core::rpc(&cmd, args))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
fn launch_path() -> Option<String> {
    LAUNCH_PATH.get_or_init(resolve_launch_path).clone()
}

fn apply_window_icon(window: &tauri::WebviewWindow) {
    // Prefer the icon baked into the Tauri context (from bundle.icon).
    if let Some(icon) = window.app_handle().default_window_icon().cloned()
        && window.set_icon(icon).is_ok()
    {
        return;
    }
    // Fallbacks so `tauri dev` / odd PNG decode paths still drop the default Tauri mark.
    for bytes in [
        include_bytes!("../icons/128x128.png").as_slice(),
        include_bytes!("../icons/icon.png").as_slice(),
        include_bytes!("../icons/64x64.png").as_slice(),
        include_bytes!("../icons/32x32.png").as_slice(),
    ] {
        if let Ok(icon) = tauri::image::Image::from_bytes(bytes)
            && window.set_icon(icon).is_ok()
        {
            return;
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Before any window exists, so the WebView opens on the carried-over storage.
    #[cfg(desktop)]
    migrate::webview_storage();

    let result = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let _ = LAUNCH_PATH.set(resolve_launch_path());
            #[cfg(desktop)]
            {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
                if let Some(window) = app.get_webview_window("main") {
                    apply_window_icon(&window);
                    // Some Linux shells paint the default mark before the first set_icon sticks;
                    // re-apply once on first focus.
                    let win = window.clone();
                    let done = std::sync::Arc::new(AtomicBool::new(false));
                    window.on_window_event(move |event| {
                        if matches!(event, tauri::WindowEvent::Focused(true))
                            && !done.swap(true, Ordering::SeqCst)
                        {
                            apply_window_icon(&win);
                        }
                    });
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![rpc, launch_path])
        .run(tauri::generate_context!());
    if let Err(err) = result {
        eprintln!("Trellis could not start: {err}");
        std::process::exit(1);
    }
}
