mod pty;

use tauri::Manager;

#[tauri::command]
async fn rpc(cmd: String, args: Option<serde_json::Value>) -> Result<serde_json::Value, String> {
    let args = args.unwrap_or_else(|| serde_json::json!({}));
    tauri::async_runtime::spawn_blocking(move || trellis_core::rpc(&cmd, args))
        .await
        .map_err(|err| err.to_string())?
}

fn apply_window_icon(window: &tauri::WebviewWindow) {
    // Prefer the icon baked into the Tauri context (from bundle.icon).
    if let Some(icon) = window.app_handle().default_window_icon().cloned() {
        if window.set_icon(icon).is_ok() {
            return;
        }
    }
    // Fallbacks so `tauri dev` / odd PNG decode paths still drop the default Tauri mark.
    for bytes in [
        include_bytes!("../icons/128x128.png").as_slice(),
        include_bytes!("../icons/icon.png").as_slice(),
        include_bytes!("../icons/32x32.png").as_slice(),
    ] {
        if let Ok(icon) = tauri::image::Image::from_bytes(bytes) {
            if window.set_icon(icon).is_ok() {
                return;
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .manage(pty::PtyState::default())
        .setup(|app| {
            #[cfg(desktop)]
            {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
                if let Some(window) = app.get_webview_window("main") {
                    apply_window_icon(&window);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            rpc,
            pty::pty_start,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill
        ])
        .run(tauri::generate_context!())
        .expect("error while running Trellis");
}
