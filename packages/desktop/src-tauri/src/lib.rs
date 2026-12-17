//! Tauri shell for Monkeytype Desktop (unofficial, fully offline build).
//!
//! The window is created in `setup` (not from tauri.conf.json) so that a
//! navigation guard and a new-window handler can be attached.

mod updater;

use tauri::{
    webview::{NewWindowResponse, WebviewWindowBuilder},
    Url, WebviewUrl,
};
use tauri_plugin_opener::OpenerExt;

/// True for URLs that belong to the app itself and may load in the webview.
fn is_app_url(url: &Url) -> bool {
    match url.scheme() {
        // macOS / Linux / iOS: tauri://localhost
        "tauri" => url.host_str() == Some("localhost"),
        // Windows / Android: http(s)://tauri.localhost
        "http" | "https" => {
            url.host_str() == Some("tauri.localhost")
                // Dev server (tauri dev), debug builds only.
                || (cfg!(debug_assertions)
                    && url.host_str() == Some("localhost")
                    && url.port() == Some(3000))
        }
        // about:blank is used internally by some webviews.
        "about" => url.as_str() == "about:blank",
        _ => false,
    }
}

/// Opens external http(s) links in the system browser; everything else is dropped.
fn open_externally(app: &tauri::AppHandle, url: &Url) {
    if matches!(url.scheme(), "http" | "https") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let nav_handle = app.handle().clone();
            let win_handle = app.handle().clone();

            WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Monkeytype Desktop")
                .inner_size(1280.0, 800.0)
                .min_inner_size(800.0, 600.0)
                .center()
                .background_color(tauri::window::Color(0x32, 0x34, 0x37, 0xff))
                .on_navigation(move |url| {
                    if is_app_url(url) {
                        return true;
                    }
                    open_externally(&nav_handle, url);
                    false
                })
                .on_new_window(move |url, _features| {
                    // window.open / target=_blank: never create a second webview.
                    if !is_app_url(&url) {
                        open_externally(&win_handle, &url);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            updater::spawn_launch_check(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Monkeytype Desktop");
}
