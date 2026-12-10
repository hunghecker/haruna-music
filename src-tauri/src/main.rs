#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod island;
mod media;
mod music_api;
mod server;
mod windows_memory;
use std::sync::Arc;
use tauri::{
    menu::{Menu, MenuItem, Submenu},
    Manager, WebviewUrl, WebviewWindowBuilder,
};
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app,_,_|{if let Some(w)=app.get_webview_window("main"){let _=w.unminimize();let _=w.show();let _=w.set_focus();}}))
        .setup(|app|{
            let appdata=std::env::var_os("APPDATA").map(std::path::PathBuf::from).ok_or("APPDATA missing")?;
            let directory=if cfg!(debug_assertions){std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../desktop/vendor/dynamic-rust")}else{app.path().resource_dir()?.join("dynamic-rust")};
            let island=Arc::new(island::Island::new(directory,appdata,app.path().app_config_dir()?.join("dynamic-island.json")));
            let state=Arc::new(server::AppState::new(app.handle().clone(),island.clone())?);
            let listener=std::net::TcpListener::bind("127.0.0.1:47640")?;listener.set_nonblocking(true)?;
            let boot=format!("http://127.0.0.1:47640/bootstrap/{}",state.token);
            let runtime=state.clone();tauri::async_runtime::spawn(async move{let listener=tokio::net::TcpListener::from_std(listener).unwrap();if let Err(e)=server::serve(listener,runtime).await{eprintln!("Local Rust server: {e}");}});
            let mut browser_args = String::from("--disable-features=msEdgeSidebarV2,msEdgeTranslate,AutofillServerCommunication,HardwareMediaKeyHandling --disk-cache-size=16777216 --media-cache-size=16777216");
            if let Ok(port) = std::env::var("HARUNA_DEBUG_PORT") { if port.parse::<u16>().is_ok() { browser_args.push_str(&format!(" --remote-debugging-port={port}")); } }
            let window=WebviewWindowBuilder::new(app,"main",WebviewUrl::External(boot.parse()?))
                .additional_browser_args(&browser_args)
                .on_new_window(|url,_|{if ["https","http"].contains(&url.scheme()) {let _=open::that(url.as_str());}tauri::webview::NewWindowResponse::Deny})
                .title("Haruna Music — Rust").inner_size(1280.0,840.0).min_inner_size(390.0,540.0)
                .initialization_script("window.__HARUNA_RUST__=true;")
                .on_navigation(|url|{if url.origin().ascii_serialization()=="http://127.0.0.1:47640"{true}else{if ["https","http"].contains(&url.scheme()){let _=open::that(url.as_str());}false}})
                .build()?;
            windows_memory::set_background(&window, !window.is_focused().unwrap_or(true));
            let memory_window = window.clone();
            window.on_window_event(move |event| {
                if let tauri::WindowEvent::Focused(focused) = event {
                    windows_memory::set_background(&memory_window, !focused);
                }
            });
            if let Ok(media)=media::Media::new(&window){*state.media.lock().unwrap()=Some(media);}else{eprintln!("Windows media controls unavailable");}
            let toggle=MenuItem::with_id(app,"island-toggle","Bật / tắt Dynamic Island",true,Some("Ctrl+Shift+D"))?;
            let show=MenuItem::with_id(app,"island-show","Hiện Dynamic Island",true,None::<&str>)?;
            let preset=MenuItem::with_id(app,"island-preset","Lời karaoke Liquid Glass",true,None::<&str>)?;
            let quit=MenuItem::with_id(app,"quit","Thoát Haruna",true,Some("Alt+F4"))?;
            let menu=Menu::with_items(app,&[&Submenu::with_items(app,"Haruna",true,&[&toggle,&show,&preset,&quit])?])?;app.set_menu(menu)?;
            let controls=island.clone();app.on_menu_event(move|app,event|{let result=match event.id().as_ref(){"island-toggle"=>controls.toggle(),"island-show"=>controls.start(),"island-preset"=>{controls.stop();controls.preset().and_then(|_|controls.start())},"quit"=>{app.exit(0);Ok(())},_=>Ok(())};if let Err(e)=result{eprintln!("{e}");}});
            // Preserve existing DynamicRust placement/offsets; apply the preset once for this shell.
            let marker=app.path().app_config_dir()?.join("island-preset-v2");
            if !marker.exists(){match island.preset(){Ok(())=>{if let Some(p)=marker.parent(){let _=std::fs::create_dir_all(p);}let _=std::fs::write(marker,b"2");},Err(e)=>eprintln!("{e}")}}
            if island.enabled(){if let Err(e)=island.start(){eprintln!("{e}");}}
            app.manage(state);Ok(())
        })
        .build(tauri::generate_context!()).expect("Không khởi động được Haruna Rust")
        .run(|app,event|{if matches!(event,tauri::RunEvent::Exit){if let Some(state)=app.try_state::<Arc<server::AppState>>(){state.island.stop();}}});
}
