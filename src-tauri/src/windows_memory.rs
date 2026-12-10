use tauri::WebviewWindow;

// Microsoft recommends Low for inactive WebViews. Do not suspend: music and
// lyric synchronization must keep running when the window is in the background.
pub fn set_background(window: &WebviewWindow, background: bool) {
    #[cfg(windows)]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows_core::Interface;
        let _ = window.with_webview(move |webview| unsafe {
            if let Ok(core) = webview
                .controller()
                .CoreWebView2()
                .and_then(|core| core.cast::<ICoreWebView2_19>())
            {
                let target = if background {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                } else {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                };
                let _ = core.SetMemoryUsageTargetLevel(target);
            }
        });
    }
    #[cfg(not(windows))]
    let _ = (window, background);
}
