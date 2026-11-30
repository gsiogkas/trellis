mod pty;

#[tauri::command]
async fn rpc(cmd: String, args: Option<serde_json::Value>) -> Result<serde_json::Value, String> {
    let args = args.unwrap_or_else(|| serde_json::json!({}));
    tauri::async_runtime::spawn_blocking(move || trellis_core::rpc(&cmd, args))
        .await
        .map_err(|err| err.to_string())?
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
                use tauri::Manager;
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
                if let Some(window) = app.get_webview_window("main") {
                    if let Ok(icon) =
                        tauri::image::Image::from_bytes(include_bytes!("../icons/128x128.png"))
                    {
                        let _ = window.set_icon(icon);
                    }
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
