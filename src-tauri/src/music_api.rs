use axum::{
    body::Body,
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
};
use futures_util::StreamExt;
use regex::Regex;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::Mutex;

#[derive(Clone)]
pub struct MusicApi {
    pub client: reqwest::Client,
    cache: Arc<Mutex<HashMap<String, Stream>>>,
    visitor: Arc<Mutex<Option<(String, Instant)>>>,
}
#[derive(Clone)]
struct Stream {
    url: String,
    ua: String,
    mime: String,
    length: u64,
    bitrate: u64,
    expires: Instant,
}
const VISION_UA: &str =
    "com.google.visionos.youtube/1.04(RealityDevice17,1; U; CPU visionOS 26_6_0 like Mac OS X; US)";
const BROWSER_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const CHUNK: u64 = 1024 * 1024;

pub fn response(status: u16, value: Value) -> Response {
    (StatusCode::from_u16(status).unwrap(), axum::Json(value)).into_response()
}
fn error(status: u16, message: &str) -> Response {
    response(status, json!({"error": message}))
}
fn value<'a>(q: &'a HashMap<String, String>, key: &str) -> &'a str {
    q.get(key).map(String::as_str).unwrap_or("")
}
fn valid(pattern: &str, input: &str) -> bool {
    Regex::new(pattern).unwrap().is_match(input)
}
fn vision_client() -> Value {
    json!({"clientName":"VISIONOS","clientVersion":"1.04","clientScreen":"WATCH","platform":"MOBILE","osName":"visionOS","osVersion":"26.6.0.23O770","deviceMake":"Apple","deviceModel":"RealityDevice17,1","gl":"US","hl":"en","utcOffsetMinutes":0})
}

// Cap upstream JSON/HTML allocations independently of HTTP Content-Length.
async fn bounded_bytes(r: reqwest::Response, limit: usize) -> Result<Vec<u8>, String> {
    if r.content_length().is_some_and(|n| n > limit as u64) {
        return Err("Upstream response too large".into());
    }
    let mut data = Vec::new();
    let mut stream = r.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| e.to_string())?;
        if data.len() + chunk.len() > limit {
            return Err("Upstream response too large".into());
        }
        data.extend_from_slice(&chunk);
    }
    Ok(data)
}
async fn json_body(r: reqwest::Response) -> Result<Value, String> {
    serde_json::from_slice(&bounded_bytes(r, 8 * 1024 * 1024).await?).map_err(|e| e.to_string())
}
impl MusicApi {
    pub fn new() -> Result<Self, reqwest::Error> {
        Ok(Self {
            client: reqwest::Client::builder()
                .connect_timeout(Duration::from_secs(8))
                .timeout(Duration::from_secs(25))
                .pool_max_idle_per_host(4)
                .redirect(reqwest::redirect::Policy::none())
                .build()?,
            cache: Default::default(),
            visitor: Default::default(),
        })
    }
    async fn visitor_id(&self, refresh: bool) -> Option<String> {
        let mut cached = self.visitor.lock().await;
        if !refresh {
            if let Some((id, expiry)) = cached.as_ref() {
                if *expiry > Instant::now() {
                    return Some(id.clone());
                }
            }
        }
        let r = self
            .client
            .post("https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false")
            .header("User-Agent", VISION_UA)
            .header("X-Goog-Api-Format-Version", "2")
            .header("X-YouTube-Client-Name", "101")
            .header("X-YouTube-Client-Version", "1.04")
            .json(&json!({"context":{"client":vision_client()}}))
            .send()
            .await
            .ok()?;
        if !r.status().is_success() {
            return None;
        }
        let j = json_body(r).await.ok()?;
        let id = j
            .pointer("/responseContext/visitorData")?
            .as_str()?
            .to_string();
        *cached = Some((id.clone(), Instant::now() + Duration::from_secs(1800)));
        Some(id)
    }
    async fn probe(&self, candidate: &Value, ua: &str, check_end: bool) -> Option<Stream> {
        let url = candidate.get("url")?.as_str()?;
        let parsed = reqwest::Url::parse(url).ok()?;
        if parsed.scheme() != "https" || !parsed.host_str()?.ends_with(".googlevideo.com") {
            return None;
        }
        let r = self
            .client
            .get(url)
            .header("User-Agent", ua)
            .header("Range", "bytes=0-0")
            .send()
            .await
            .ok()?;
        if r.status().as_u16() != 206 {
            return None;
        }
        let length = candidate
            .get("contentLength")
            .and_then(Value::as_str)
            .and_then(|n| n.parse().ok())
            .or_else(|| {
                r.headers()
                    .get("content-range")?
                    .to_str()
                    .ok()?
                    .rsplit('/')
                    .next()?
                    .parse()
                    .ok()
            })?;
        if length == 0 {
            return None;
        }
        drop(r); // Don't retain unconsumed response bodies in the pool.
        if check_end {
            let r = self
                .client
                .get(url)
                .header("User-Agent", ua)
                .header("Range", format!("bytes={}-{}", length - 1, length - 1))
                .send()
                .await
                .ok()?;
            if r.status().as_u16() != 206 {
                return None;
            }
        }
        Some(Stream {
            url: url.into(),
            ua: ua.into(),
            length,
            mime: candidate["mimeType"]
                .as_str()
                .unwrap_or("audio/mp4")
                .split(';')
                .next()?
                .trim()
                .into(),
            bitrate: candidate["bitrate"].as_u64().unwrap_or(0),
            expires: Instant::now() + Duration::from_secs(300),
        })
    }
    async fn player(
        &self,
        id: &str,
        client: Value,
        ua: &str,
        visitor: Option<&str>,
        end: bool,
    ) -> Option<Stream> {
        let mut request = self
            .client
            .post("https://www.youtube.com/youtubei/v1/player?prettyPrint=false")
            .header("User-Agent", ua);
        if let Some(v) = visitor {
            request = request
                .header("X-Goog-Visitor-Id", v)
                .header("X-Goog-Api-Format-Version", "2")
                .header("X-YouTube-Client-Name", "101")
                .header("X-YouTube-Client-Version", "1.04");
        }
        let r = request.json(&json!({"context":{"client":client},"videoId":id,"contentCheckOk":true,"racyCheckOk":true})).send().await.ok()?;
        if !r.status().is_success() {
            return None;
        }
        let j = json_body(r).await.ok()?;
        let mut formats: Vec<_> = j
            .pointer("/streamingData/adaptiveFormats")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter(|f| {
                f["url"].is_string()
                    && f["mimeType"]
                        .as_str()
                        .is_some_and(|m| m.starts_with("audio/"))
            })
            .collect();
        formats.sort_by_key(|f| {
            std::cmp::Reverse((
                f["mimeType"]
                    .as_str()
                    .unwrap_or("")
                    .starts_with("audio/mp4"),
                f["bitrate"].as_u64().unwrap_or(0),
            ))
        });
        for f in formats {
            if let Some(s) = self.probe(f, ua, end).await {
                return Some(s);
            }
        }
        eprintln!(
            "[haruna-stream] id={id} client={} playability={} no validated audio",
            client["clientName"],
            j.pointer("/playabilityStatus/status")
                .unwrap_or(&Value::Null)
        );
        None
    }
    async fn resolve(&self, id: &str) -> Option<Stream> {
        if let Some(s) = self
            .cache
            .lock()
            .await
            .get(id)
            .filter(|s| s.expires > Instant::now())
            .cloned()
        {
            return Some(s);
        }
        let mut found = None;
        for attempt in 0..2 {
            if let Some(visitor) = self.visitor_id(attempt > 0).await {
                let mut client = vision_client();
                client["visitorData"] = visitor.clone().into();
                found = self
                    .player(id, client, VISION_UA, Some(&visitor), true)
                    .await;
                if found.is_some() {
                    break;
                }
            }
        }
        if found.is_none() {
            found=self.player(id,json!({"clientName":"IOS","clientVersion":"21.03.1","deviceMake":"Apple","deviceModel":"iPhone16,2","osName":"iPhone","osVersion":"18.2.22C152","hl":"en","gl":"US"}),"com.google.ios.youtube/21.03.1 (iPhone16,2; U; CPU iOS 18_2 like Mac OS X;)",None,false).await;
        }
        if found.is_none() {
            found=self.player(id,json!({"clientName":"ANDROID_VR","clientVersion":"1.61.48","deviceMake":"Oculus","deviceModel":"Quest 3","osName":"Android","osVersion":"12","hl":"en","gl":"US"}),"com.google.android.apps.youtube.vr.oculus/1.61.48 (Linux; U; Android 12; en_US; Oculus Quest 3; Build/SQ3A.220605.009.A1; Cronet/132.0.6808.3)",None,false).await;
        }
        if let Some(s) = found.as_ref() {
            let mut cache = self.cache.lock().await;
            cache.retain(|_, s| s.expires > Instant::now());
            if cache.len() >= 40 {
                if let Some(k) = cache
                    .iter()
                    .min_by_key(|(_, s)| s.expires)
                    .map(|(k, _)| k.clone())
                {
                    cache.remove(&k);
                }
            }
            cache.insert(id.into(), s.clone());
        }
        found
    }
    pub async fn handle(
        &self,
        path: &str,
        q: HashMap<String, String>,
        method: &str,
        headers: &HeaderMap,
        body: &[u8],
    ) -> Response {
        match path {
            "/api/health.php" => response(
                200,
                json!({"ok":true,"service":"haruna-music-api","runtime":"rust","version":env!("CARGO_PKG_VERSION")}),
            ),
            "/api/stream.php" => self.stream(q, headers, method == "HEAD").await,
            "/api/innertube.php" if method == "POST" => self.innertube(body).await,
            "/api/lyrics.php" => self.lyrics(q).await,
            "/api/spotify-album.php" => self.spotify(q).await,
            "/api/apple-music.php" => self.apple(q).await,
            _ => error(404, "API route not found"),
        }
    }
    async fn innertube(&self, body: &[u8]) -> Response {
        if body.len() > 128 * 1024 {
            return error(413, "Request too large");
        }
        let Ok(input) = serde_json::from_slice::<Value>(body) else {
            return error(400, "Invalid JSON");
        };
        let endpoint = input["endpoint"].as_str().unwrap_or("");
        if ![
            "browse",
            "search",
            "next",
            "player",
            "music/get_search_suggestions",
        ]
        .contains(&endpoint)
        {
            return error(400, "Unsupported endpoint");
        }
        let mut payload = input
            .get("body")
            .filter(|b| b.is_object())
            .cloned()
            .unwrap_or(json!({}));
        if payload.get("context").is_none() {
            payload["context"] = json!({"client":{"clientName":"WEB_REMIX","clientVersion":"1.20250101.01.00","hl":input["hl"].as_str().unwrap_or("en"),"gl":input["gl"].as_str().unwrap_or("US")}});
        }
        let r = self
            .client
            .post(format!(
                "https://music.youtube.com/youtubei/v1/{endpoint}?prettyPrint=false"
            ))
            .header("Origin", "https://music.youtube.com")
            .header("Referer", "https://music.youtube.com/")
            .header("User-Agent", BROWSER_UA)
            .json(&payload)
            .send()
            .await;
        match r {
            Ok(r) => {
                let status = r.status().as_u16();
                match json_body(r).await {
                    Ok(j) => response(status, j),
                    Err(_) => error(502, "Invalid upstream response"),
                }
            }
            Err(_) => error(502, "YouTube Music unavailable"),
        }
    }
    async fn lyrics(&self, q: HashMap<String, String>) -> Response {
        let title = value(&q, "title").trim();
        let artist = value(&q, "artist").trim();
        if value(&q, "timing") == "words" {
            let id = value(&q, "id");
            if !valid(r"^[\w-]{11}$", id) || title.is_empty() || artist.is_empty() {
                return response(400, json!({"results":[]}));
            }
            let mut params = vec![
                ("title", title),
                ("artist", artist),
                ("id", id),
                ("duration", value(&q, "duration")),
            ];
            if !value(&q, "album").is_empty() {
                params.push(("album", value(&q, "album")));
            }
            let urls = [
                (
                    "unison",
                    format!("https://unison.betterlyrics.org/lyrics?v={id}"),
                ),
                (
                    "youlyplus",
                    "https://lyricsplus.prjktla.my.id/v2/lyrics/get".into(),
                ),
                (
                    "youlyplus",
                    "https://lyricsplus.binimum.org/v2/lyrics/get".into(),
                ),
            ];
            let results=futures_util::future::join_all(urls.into_iter().map(|(source,url)|{let params=&params; async move{
                let r=self.client.get(url).query(params).timeout(Duration::from_secs(5)).header("User-Agent","HarunaMusic (+https://github.com/hunghecker/haruna-music)").send().await.ok()?;
                if !r.status().is_success(){return None;}
                let p=json_body(r).await.ok()?;
                if source=="unison" {let data=&p["data"];if p["success"]!=true||!data["lyrics"].is_string()||data["videoId"].as_str().is_some_and(|s|s!=id){None}else{Some(json!({"source":source,"text":data["lyrics"],"format":data["format"],"videoId":id}))}}
                else {Some(json!({"source":source,"lines":p["lyrics"],"text":p["syncedLyrics"],"duration":p["duration"]}))}
            }})).await.into_iter().flatten().collect::<Vec<_>>();
            return response(200, json!({"results":results}));
        }
        let mut params = vec![("track_name", title), ("artist_name", artist)];
        for (k, out) in [("album", "album_name"), ("duration", "duration")] {
            if !value(&q, k).is_empty() {
                params.push((out, value(&q, k)));
            }
        }
        let mut plain = Value::Null;
        if let Ok(r) = self
            .client
            .get("https://lrclib.net/api/get")
            .query(&params)
            .header("User-Agent", "MochyMusicWeb/1.0")
            .send()
            .await
        {
            if r.status().is_success() {
                if let Ok(j) = json_body(r).await {
                    if j["syncedLyrics"].as_str().is_some_and(|s| !s.is_empty()) {
                        return response(200, json!({"source":"lrclib","data":j}));
                    }
                    if j["plainLyrics"].is_string() {
                        plain = j;
                    }
                }
            }
        }
        if let Ok(r) = self
            .client
            .get("https://lrclib.net/api/search")
            .query(&[("q", title)])
            .header("User-Agent", "MochyMusicWeb/1.0")
            .send()
            .await
        {
            if r.status().is_success() {
                if let Ok(j) = json_body(r).await {
                    if j.as_array().is_some_and(|a| !a.is_empty()) {
                        return response(
                            200,
                            json!({"source":"lrclib-search","data":plain,"candidates":j}),
                        );
                    }
                }
            }
        }
        response(
            200,
            json!({"source":if plain.is_null(){"none"}else{"lrclib"},"data":plain}),
        )
    }
    async fn spotify(&self, q: HashMap<String, String>) -> Response {
        let id = value(&q, "id");
        let kind = q.get("type").map(String::as_str).unwrap_or("album");
        if !valid(r"^[a-zA-Z0-9]{22}$", id) || !["album", "playlist"].contains(&kind) {
            return error(400, "Invalid Spotify collection");
        }
        let result=async{
            let r=self.client.get(format!("https://open.spotify.com/embed/{kind}/{id}")).timeout(Duration::from_secs(12)).send().await.ok()?;
            if !r.status().is_success(){return None;}
            let html=String::from_utf8(bounded_bytes(r,8*1024*1024).await.ok()?).ok()?;
            let regex=Regex::new(r#"(?s)<script id="__NEXT_DATA__"[^>]*>(.*?)</script>"#).unwrap();
            let j:Value=serde_json::from_str(regex.captures(&html)?.get(1)?.as_str()).ok()?;
            let album=j.pointer("/props/pageProps/state/data/entity")?;
            if album["type"]!=kind{return None;}
            let tracks:Vec<_>=album["trackList"].as_array()?.iter().map(|t|json!({"title":t["title"],"artist":t["subtitle"],"duration":t["duration"].as_f64().unwrap_or(0.0)/1000.0})).collect();
            if tracks.is_empty(){return None;}
            Some(json!({"title":album.get("title").or(album.get("name")),"tracks":tracks}))
        }.await;
        result
            .map(|j| response(200, j))
            .unwrap_or_else(|| error(502, "Spotify collection unavailable"))
    }
    async fn apple(&self, q: HashMap<String, String>) -> Response {
        let id = value(&q, "id");
        let kind = value(&q, "type");
        let store = value(&q, "storefront");
        if !valid(r"^[a-z]{2}$", store)
            || !match kind {
                "album" => valid(r"^\d{1,20}$", id),
                "playlist" => valid(r"^pl\.[\w.-]{1,100}$", id),
                _ => false,
            }
        {
            return error(400, "Invalid Apple Music collection");
        }
        let result=async{
            let mut url=reqwest::Url::parse(&format!("https://music.apple.com/{store}/{kind}/{id}")).ok()?;
            let mut r=self.client.get(url.clone()).timeout(Duration::from_secs(12)).send().await.ok()?;
            for _ in 0..3{if !r.status().is_redirection(){break;}let next=url.join(r.headers().get("location")?.to_str().ok()?).ok()?;if next.origin()!=url.origin()||!next.username().is_empty()||next.password().is_some(){return None;}url=next;r=self.client.get(url.clone()).timeout(Duration::from_secs(12)).send().await.ok()?;}
            if !r.status().is_success(){return None;}
            let html=String::from_utf8(bounded_bytes(r,8*1024*1024).await.ok()?).ok()?;
            let regex=Regex::new(r#"(?si)<script\b[^>]*\bid="serialized-server-data"[^>]*>(.*?)</script>"#).unwrap();
            let j:Value=serde_json::from_str(regex.captures(&html)?.get(1)?.as_str()).ok()?;
            let page=j.pointer("/data/0")?;
            if page.pointer("/intent/contentDescriptor/kind")?!=kind||page.pointer("/intent/contentDescriptor/identifiers/storeAdamID")?!=id{return None;}
            let sections=page.pointer("/data/sections")?.as_array()?;
            let title=sections.iter().find(|s|s["itemKind"]=="containerDetailHeaderLockup")?.pointer("/items/0/title")?;
            let tracks:Vec<_>=sections.iter().filter(|s|s["itemKind"]=="trackLockup").flat_map(|s|s["items"].as_array().into_iter().flatten()).filter(|t|t["title"].is_string()&&t["artistName"].is_string()).map(|t|json!({"title":t["title"],"artist":t["artistName"],"duration":t["duration"].as_f64().unwrap_or(0.0)/1000.0})).collect();
            if tracks.is_empty(){return None;}Some(json!({"title":title,"tracks":tracks}))
        }.await;
        result
            .map(|j| response(200, j))
            .unwrap_or_else(|| error(502, "Apple Music collection unavailable"))
    }
    async fn stream(
        &self,
        q: HashMap<String, String>,
        headers: &HeaderMap,
        head: bool,
    ) -> Response {
        let id = value(&q, "id").to_string();
        if !valid(r"^[A-Za-z0-9_-]{11}$", &id) {
            return error(400, "Invalid video id");
        }
        if q.contains_key("retry") {
            self.cache.lock().await.remove(&id);
        }
        let Some(chosen) = self.resolve(&id).await else {
            return error(404, "No playable audio stream found");
        };
        if value(&q, "info") == "1" {
            return response(
                200,
                json!({"mimeType":chosen.mime,"bitrate":chosen.bitrate,"contentLength":chosen.length}),
            );
        }
        let total = chosen.length;
        let range = headers.get("range").and_then(|s| s.to_str().ok());
        let (start, end) = match parse_range(range, total) {
            Ok(r) => r,
            Err(_) => {
                return Response::builder()
                    .status(416)
                    .header("Content-Range", format!("bytes */{total}"))
                    .body(Body::empty())
                    .unwrap()
            }
        };
        let mut builder = Response::builder()
            .status(if range.is_some() { 206 } else { 200 })
            .header("Content-Type", chosen.mime.clone())
            .header("Accept-Ranges", "bytes")
            .header("Content-Length", end - start + 1);
        if range.is_some() {
            builder = builder.header("Content-Range", format!("bytes {start}-{end}/{total}"));
        }
        if head {
            return builder.body(Body::empty()).unwrap();
        }
        let api = self.clone();
        let stream = async_stream::try_stream! {
            let mut offset=start;let mut current=chosen;
            while offset<=end{
                let stop=(offset+CHUNK-1).min(end);
                let fetch=|s:&Stream|api.client.get(&s.url).header("User-Agent",&s.ua).header("Range",format!("bytes={offset}-{stop}")).send();
                let mut r=fetch(&current).await.map_err(std::io::Error::other)?;
                if [403,410].contains(&r.status().as_u16()){
                    drop(r);api.cache.lock().await.remove(&id);
                    let refreshed=api.resolve(&id).await.ok_or_else(||std::io::Error::other("Stream expired"))?;
                    if refreshed.length!=total||refreshed.mime!=current.mime{Err(std::io::Error::other("Stream changed; reopen audio"))?;}
                    current=refreshed;r=fetch(&current).await.map_err(std::io::Error::other)?;
                }
                let expected=format!("bytes {offset}-{stop}/{total}");
                if r.status().as_u16()!=206||r.headers().get("content-range").and_then(|s|s.to_str().ok())!=Some(expected.as_str()){Err(std::io::Error::other("Unexpected upstream range"))?;}
                let bytes=bounded_bytes(r,CHUNK as usize).await.map_err(std::io::Error::other)?;
                if bytes.len() as u64!=stop-offset+1{Err(std::io::Error::other("Incomplete upstream range"))?;}
                offset=stop+1;yield axum::body::Bytes::from(bytes);
            }
        };
        let stream: std::pin::Pin<
            Box<dyn futures_util::Stream<Item = Result<axum::body::Bytes, std::io::Error>> + Send>,
        > = Box::pin(stream);
        builder.body(Body::from_stream(stream)).unwrap()
    }
}

pub fn parse_range(range: Option<&str>, total: u64) -> Result<(u64, u64), ()> {
    if total == 0 {
        return Err(());
    }
    let Some(range) = range else {
        return Ok((0, total - 1));
    };
    let Some(s) = range.strip_prefix("bytes=") else {
        return Err(());
    };
    let Some((a, b)) = s.split_once('-') else {
        return Err(());
    };
    let (start, end) = if a.is_empty() {
        let suffix = b.parse::<u64>().map_err(|_| ())?;
        if suffix == 0 {
            return Err(());
        }
        (total.saturating_sub(suffix), total - 1)
    } else {
        (
            a.parse::<u64>().map_err(|_| ())?,
            if b.is_empty() {
                total - 1
            } else {
                b.parse::<u64>().map_err(|_| ())?.min(total - 1)
            },
        )
    };
    if start >= total || start > end {
        return Err(());
    }
    Ok((start, end))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn audio_range_contract() {
        assert_eq!(parse_range(None, 100), Ok((0, 99)));
        assert_eq!(parse_range(Some("bytes=20-"), 100), Ok((20, 99)));
        assert_eq!(parse_range(Some("bytes=-10"), 100), Ok((90, 99)));
        assert_eq!(parse_range(Some("bytes=90-999"), 100), Ok((90, 99)));
        for r in [
            "bytes=-0",
            "bytes=-",
            "bytes=100-",
            "bytes=1-0",
            "bytes=1-2,4-5",
            "bad",
        ] {
            assert!(parse_range(Some(r), 100).is_err(), "{r}");
        }
    }
}
