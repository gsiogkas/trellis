// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Started by Git/SSH as an askpass helper: answer the prompt and exit
    // before any window or WebView is created.
    trellis_core::run_askpass_helper_if_requested();
    trellis_lib::run()
}
