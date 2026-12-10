use serde::Deserialize;
use souvlaki::{MediaControls, MediaMetadata, MediaPlayback, MediaPosition, PlatformConfig};
use std::{sync::Mutex, time::Duration};
use tauri::WebviewWindow;
#[derive(Deserialize)]
pub struct Snapshot {
    pub title: String,
    pub artist: String,
    pub artwork: String,
    pub duration: f64,
    pub position: f64,
    pub playing: bool,
}
pub struct Media {
    controls: Mutex<MediaControls>,
    last: Mutex<String>,
}
impl Media {
    pub fn new(window: &WebviewWindow) -> Result<Self, String> {
        #[cfg(windows)]
        let hwnd = Some(window.hwnd().map_err(|e| e.to_string())?.0);
        #[cfg(not(windows))]
        let hwnd = None;
        let mut controls = MediaControls::new(PlatformConfig {
            dbus_name: "haruna_music",
            display_name: "Haruna Music",
            hwnd,
        })
        .map_err(|e| e.to_string())?;
        let window = window.clone();
        controls
            .attach(move |event| {
                use souvlaki::MediaControlEvent::*;
                let (action, time) = match event {
                    Play => ("play", None),
                    Pause => ("pause", None),
                    Toggle => ("toggle", None),
                    Next => ("next", None),
                    Previous => ("previous", None),
                    SetPosition(p) => ("seek", Some(p.0.as_secs_f64())),
                    SeekBy(direction, d) => {
                        use souvlaki::SeekDirection;
                        (
                            "seekBy",
                            Some(if matches!(direction, SeekDirection::Forward) {
                                d.as_secs_f64()
                            } else {
                                -d.as_secs_f64()
                            }),
                        )
                    }
                    Stop => ("pause", None),
                    Seek(direction) => (
                        "seekBy",
                        Some(if matches!(direction, souvlaki::SeekDirection::Forward) {
                            10.0
                        } else {
                            -10.0
                        }),
                    ),
                    _ => return,
                };
                let payload = serde_json::json!({"action":action,"time":time});
                let _ = window.eval(format!(
                    "window.dispatchEvent(new CustomEvent('haruna-media',{{detail:{payload}}}))"
                ));
            })
            .map_err(|e| e.to_string())?;
        Ok(Self {
            controls: Mutex::new(controls),
            last: Mutex::new(String::new()),
        })
    }
    pub fn update(&self, s: Snapshot) -> Result<(), String> {
        if s.title.len() > 2000
            || s.artist.len() > 2000
            || s.artwork.len() > 4096
            || !s.duration.is_finite()
            || !(0.0..=31_536_000.0).contains(&s.duration)
            || !s.position.is_finite()
        {
            return Err("Invalid media state".into());
        }
        let mut controls = self.controls.lock().unwrap();
        let mut last = self.last.lock().unwrap();
        if s.title.is_empty() {
            last.clear();
            return controls
                .set_playback(MediaPlayback::Stopped)
                .map_err(|e| e.to_string());
        }
        let key = format!("{}|{}|{}|{}", s.title, s.artist, s.artwork, s.duration);
        if *last != key {
            controls
                .set_metadata(MediaMetadata {
                    title: Some(&s.title),
                    artist: Some(&s.artist),
                    cover_url: if s.artwork.starts_with("https://") {
                        Some(&s.artwork)
                    } else {
                        None
                    },
                    duration: if s.duration > 0.0 {
                        Some(Duration::from_secs_f64(s.duration))
                    } else {
                        None
                    },
                    ..Default::default()
                })
                .map_err(|e| e.to_string())?;
            *last = key;
        }
        let progress = Some(MediaPosition(Duration::from_secs_f64(
            s.position.clamp(0.0, s.duration.max(0.0)),
        )));
        controls
            .set_playback(if s.playing {
                MediaPlayback::Playing { progress }
            } else {
                MediaPlayback::Paused { progress }
            })
            .map_err(|e| e.to_string())
    }
}
