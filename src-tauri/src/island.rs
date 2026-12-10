use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    path::PathBuf,
    process::{Child, Command},
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::sync::Mutex as AsyncMutex;

#[derive(Deserialize)]
pub struct Lyrics {
    revision: f64,
    title: String,
    artist: String,
    duration: f64,
    offset: f64,
    lines: Vec<Line>,
}
#[derive(Deserialize)]
struct Line {
    time: f64,
    text: String,
}
#[derive(Default)]
struct LyricsState {
    latest: f64,
    signatures: std::collections::HashMap<String, String>,
}
pub struct Island {
    directory: PathBuf,
    appdata: PathBuf,
    preferences: PathBuf,
    child: Mutex<Option<Child>>,
    enabled: Mutex<bool>,
    refresh: Mutex<Option<Instant>>,
    lyrics: AsyncMutex<LyricsState>,
}
impl Island {
    pub fn new(directory: PathBuf, appdata: PathBuf, preferences: PathBuf) -> Self {
        let enabled = std::fs::read(&preferences)
            .ok()
            .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
            .is_none_or(|j| j["enabled"] != false);
        Self {
            directory,
            appdata,
            preferences,
            child: Mutex::new(None),
            enabled: Mutex::new(enabled),
            refresh: Mutex::new(None),
            lyrics: Default::default(),
        }
    }
    pub fn enabled(&self) -> bool {
        *self.enabled.lock().unwrap()
    }
    pub fn start(&self) -> Result<(), String> {
        let mut child = self.child.lock().unwrap();
        if let Some(c) = child.as_mut() {
            if c.try_wait().map_err(|e| e.to_string())?.is_none() {
                return Ok(());
            }
        }
        let mut cmd = Command::new(self.directory.join("DynamicRust.exe"));
        cmd.current_dir(&self.directory);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        *child = Some(
            cmd.spawn()
                .map_err(|e| format!("Không mở được DynamicRust: {e}"))?,
        );
        Ok(())
    }
    pub fn stop(&self) {
        if let Some(mut c) = self.child.lock().unwrap().take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
    pub fn toggle(&self) -> Result<(), String> {
        let enabled = {
            let mut e = self.enabled.lock().unwrap();
            *e = !*e;
            *e
        };
        if let Some(p) = self.preferences.parent() {
            std::fs::create_dir_all(p).map_err(|e| e.to_string())?;
        }
        std::fs::write(&self.preferences, json!({"enabled":enabled}).to_string())
            .map_err(|e| e.to_string())?;
        if enabled {
            self.start()
        } else {
            self.stop();
            Ok(())
        }
    }
    pub fn preset(&self) -> Result<(), String> {
        let dir = self.appdata.join("DynamicRust");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join("config.json");
        let original = std::fs::read_to_string(&path).ok();
        let mut config = match original.as_ref() {
            Some(s) => serde_json::from_str::<Value>(s).map_err(|e| e.to_string())?,
            None => json!({}),
        };
        let Some(map) = config.as_object_mut() else {
            return Err("Invalid DynamicRust config".into());
        };
        let backup = dir.join("config.before-haruna-rust.json");
        if !backup.exists() {
            if let Some(s) = original {
                std::fs::write(backup, s).map_err(|e| e.to_string())?;
            }
        }
        for(k,v)in json!({"showLyrics":true,"lyricsTransition":"karaoke","lyricsIdleLines":1,"lyricsDynamicWidth":false,"lyricsAlign":"center","lyricsShowIcon":true,"lyricsTransitionSpeed":1,"glassPreset":"liquid","glassOpacity":0.46,"specularIntensity":0.86,"shadowIntensity":0.45,"ambientGlow":true}).as_object().unwrap(){map.insert(k.clone(),v.clone());}
        std::fs::write(path, serde_json::to_vec_pretty(&config).unwrap())
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    pub async fn sync(self: &Arc<Self>, message: Lyrics) -> Result<(), String> {
        if !message.revision.is_finite()
            || message.title.len() > 2000
            || message.artist.len() > 2000
            || !message.duration.is_finite()
            || message.duration < 0.0
            || !message.offset.is_finite()
            || message.offset.abs() > 60000.0
            || message.lines.len() > 2000
            || message
                .lines
                .iter()
                .any(|l| !l.time.is_finite() || l.time < 0.0 || l.text.len() > 12000)
        {
            return Err("Invalid lyrics".into());
        }
        let mut state = self.lyrics.lock().await;
        if message.revision <= state.latest {
            return Ok(());
        }
        state.latest = message.revision;
        if message.title.trim().is_empty() {
            return Ok(());
        }
        let (key, lines, duration) = cache_parts(&message);
        let signature = json!({"duration":duration,"lines":lines}).to_string();
        if state.signatures.get(&key) == Some(&signature) {
            return Ok(());
        }
        let dir = self.appdata.join("DynamicRust").join("lyrics_cache");
        tokio::fs::create_dir_all(&dir)
            .await
            .map_err(|e| e.to_string())?;
        let path = dir.join(format!("{:016x}.json", fnv(key.as_bytes())));
        let data=serde_json::to_vec(&json!({"version":9,"saved_secs":SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs(),"track_key":key,"duration_secs":if duration>0.0{Some(duration)}else{None},"lines":lines})).unwrap();
        if data.len() > 256 * 1024 {
            return Err("Lyrics too large".into());
        }
        let temp = path.with_extension("haruna-rust.tmp");
        tokio::fs::write(&temp, data)
            .await
            .map_err(|e| e.to_string())?;
        tokio::fs::rename(temp, path)
            .await
            .map_err(|e| e.to_string())?;
        if state.signatures.len() >= 32 {
            state.signatures.clear();
        }
        state.signatures.insert(key, signature);
        if !lines.is_empty() {
            let ticket = Instant::now();
            *self.refresh.lock().unwrap() = Some(ticket);
            let island = self.clone();
            tokio::spawn(async move {
                tokio::time::sleep(Duration::from_millis(1500)).await;
                if *island.refresh.lock().unwrap() == Some(ticket) && island.enabled() {
                    let running = island
                        .child
                        .lock()
                        .unwrap()
                        .as_mut()
                        .is_some_and(|c| c.try_wait().ok().flatten().is_none());
                    if running {
                        island.stop();
                        if let Err(e) = island.start() {
                            eprintln!("{e}");
                        }
                    }
                }
            });
        }
        Ok(())
    }
}
impl Drop for Island {
    fn drop(&mut self) {
        self.stop();
    }
}
fn fnv(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf29ce484222325, |h, b| {
        (h ^ (*b as u64)).wrapping_mul(0x100000001b3)
    })
}
fn cache_parts(m: &Lyrics) -> (String, Vec<Value>, f64) {
    let duration = m.duration.round();
    let bucket = if duration >= 15.0 {
        (duration / 4.0).round()
    } else {
        0.0
    };
    let key = format!("{}|{}|{bucket}|", m.title.trim(), m.artist.trim());
    let mut lines: Vec<_> = m
        .lines
        .iter()
        .map(|l| json!({"time_secs":(l.time+m.offset/1000.0).max(0.0),"text":l.text}))
        .collect();
    lines.sort_by(|a, b| {
        a["time_secs"]
            .as_f64()
            .unwrap()
            .total_cmp(&b["time_secs"].as_f64().unwrap())
    });
    (key, lines, duration)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn native_cache_compatibility() {
        assert_eq!(fnv(b""), 0xcbf29ce484222325);
        let m = Lyrics {
            revision: 1.0,
            title: " Track ".into(),
            artist: " Artist ".into(),
            duration: 229.4,
            offset: -1000.0,
            lines: vec![
                Line {
                    time: 2.0,
                    text: "Second".into(),
                },
                Line {
                    time: 0.2,
                    text: "First".into(),
                },
            ],
        };
        let (k, l, d) = cache_parts(&m);
        assert_eq!(k, "Track|Artist|57|");
        assert_eq!(d, 229.0);
        assert_eq!(l[0]["text"], "First");
        assert_eq!(l[0]["time_secs"], 0.0);
        assert_eq!(l[1]["time_secs"], 1.0);
    }
}
