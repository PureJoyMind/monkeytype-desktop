//! Auto-update: GitHub-release check, native dialogs, download + install.

use std::{
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};

use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::UpdaterExt;

const RELEASES_URL: &str = "https://github.com/PureJoyMind/monkeytype-desktop/releases/latest";
const APP_TITLE: &str = "Monkeytype Desktop";

static CHECKING: AtomicBool = AtomicBool::new(false);

/// deb/rpm installs (Linux without `APPIMAGE`) are pointed at the release page.
fn is_linux_package_install() -> bool {
    cfg!(target_os = "linux") && std::env::var_os("APPIMAGE").is_none()
}

/// Background check shortly after launch.
pub fn spawn_launch_check(app: &AppHandle) {
    // `tauri dev` and other debug builds never go online
    if cfg!(debug_assertions) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let _ = tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_secs(5)))
            .await;
        check(&app).await;
    });
}

/// Runs a silent check; only an available update or an install failure shows UI.
async fn check(app: &AppHandle) {
    if CHECKING.swap(true, Ordering::SeqCst) {
        return;
    }
    run(app).await;
    CHECKING.store(false, Ordering::SeqCst);
}

async fn run(app: &AppHandle) {
    let current = app.package_info().version.to_string();
    let update = match app.updater().map_err(|e| e.to_string()) {
        Ok(u) => u.check().await.map_err(|e| e.to_string()),
        Err(e) => Err(e),
    };
    let update = match update {
        Ok(Some(u)) => u,
        Ok(None) => return,
        Err(e) => {
            eprintln!("update check failed: {e}");
            return;
        }
    };

    let notes: String = update
        .body
        .as_deref()
        .unwrap_or("")
        .trim()
        .chars()
        .take(600)
        .collect();
    let msg = format!(
        "Monkeytype Desktop {} is available (you have {current}).\n\n{notes}",
        update.version
    );
    let accepted = confirm(app, "Update available", &msg, "Update now", "Later").await;
    if !accepted {
        return;
    }
    if is_linux_package_install() {
        notice(
            app,
            MessageDialogKind::Info,
            "Update available",
            "This copy was installed from a deb/rpm package and cannot update itself. The release page will open in your browser; download the new package there.",
        )
        .await;
        let _ = app.opener().open_url(RELEASES_URL, None::<&str>);
        return;
    }

    let main = app.get_webview_window("main");
    let set_title = |t: &str| {
        if let Some(w) = &main {
            let _ = w.set_title(t);
        }
    };
    let mut downloaded: u64 = 0;
    let mut last_pct: i64 = -1;
    let result = update
        .download_and_install(
            |chunk, total| {
                downloaded += chunk as u64;
                if let Some(total) = total.filter(|t| *t > 0) {
                    let pct = (downloaded * 100 / total) as i64;
                    if pct != last_pct {
                        last_pct = pct;
                        if let Some(w) = &main {
                            let _ = w.set_title(&format!(
                                "{APP_TITLE} \u{2014} downloading update {pct}%"
                            ));
                        }
                    }
                }
            },
            || {},
        )
        .await;
    set_title(APP_TITLE);

    match result {
        Ok(()) => {
            if confirm(
                app,
                "Update installed",
                "Update installed. Restart now?",
                "Restart",
                "Later",
            )
            .await
            {
                app.restart();
            }
        }
        Err(e) => {
            eprintln!("update install failed: {e}");
            error(app, &format!("The update failed:\n\n{e}")).await;
        }
    }
}

async fn confirm(app: &AppHandle, title: &str, msg: &str, ok: &str, cancel: &str) -> bool {
    let app = app.clone();
    let (title, msg) = (title.to_string(), msg.to_string());
    let buttons = MessageDialogButtons::OkCancelCustom(ok.into(), cancel.into());
    tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .message(msg)
            .title(title)
            .buttons(buttons)
            .blocking_show()
    })
    .await
    .unwrap_or(false)
}

async fn notice(app: &AppHandle, kind: MessageDialogKind, title: &str, msg: &str) {
    let app = app.clone();
    let (title, msg) = (title.to_string(), msg.to_string());
    let _ = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .message(msg)
            .title(title)
            .kind(kind)
            .blocking_show()
    })
    .await;
}

async fn error(app: &AppHandle, msg: &str) {
    notice(app, MessageDialogKind::Error, "Update error", msg).await;
}
