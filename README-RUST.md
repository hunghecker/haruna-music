# Haruna Music — Tauri / Rust (Windows)

This desktop variant keeps the existing React interface and playback features, replacing the Electron host and Node music server with Rust. PHP/Vercel builds remain available separately. Node/npm are build tools only: the packaged Rust application does not start Node or Electron.

## Build

Install Rust stable MSVC, Visual Studio's Desktop development with C++ workload (including Windows SDK), Node.js, and Microsoft Edge WebView2 Runtime. Restart PowerShell after installing Rust.

```powershell
cd C:\Users\admin\Desktop\mochy-web
npm ci
npm run rust:dev
# Optimized Windows executable and NSIS installer:
npm run rust:build
```

The release executable is `src-tauri/target/release/haruna-rust.exe`. Its `dynamic-rust` resource folder must accompany it when copying the executable manually. The installer in `src-tauri/target/release/bundle/nsis/` includes those resources. WebView2 is shared with Windows rather than bundled as Chromium; the installer can install the runtime if missing.

`npm run rust:check` runs Rust tests; `npm run rust:frontend` checks TypeScript and builds the shared UI. The first Rust build downloads dependencies and takes longer.

## Runtime

- Tauri owns the native window, single-instance behavior, menus, and process lifecycle.
- Rust/reqwest implements all six existing music API routes: health, InnerTube, streaming, lyrics, Spotify collections, Apple Music collections.
- Audio is forwarded with backpressure in validated ranges of at most 1 MiB. The URL cache holds at most 40 entries, with a five-minute expiry. Dropping a playback request cancels its in-flight transfer.
- Upstream JSON/HTML and incoming requests have explicit size limits. The API listens only on `127.0.0.1:47640`, checks Host/Origin and requires a random per-launch HttpOnly/SameSite cookie. No general filesystem or shell IPC is exposed to the interface.
- Rust owns Windows SMTC playback controls and the timeline; the UI sends updates once per second while playing. DynamicRust receives the same selected lyric lines/offset as the main player. Its Liquid Glass preset, width smoothing, and independent native process are preserved.
- DynamicRust is AndrewQng's GPL project, distributed with its LICENSE and NOTICE; see `desktop/prepare-dynamic-rust.mjs` for the pinned binary and source archive.
- The release profile enables LTO, size optimization, symbol stripping, and abort-on-panic. Browser disk/media caches are bounded. Inactive windows request the official WebView2 Low memory target; active windows restore Normal. This can evict caches or page out unused browser data. Playback is never suspended, and no forced working-set trimming is used.

## Existing library

WebView2 uses a separate browser profile from Electron. In the old app, use Settings → export backup, then import it in the Rust app. That backup includes the data supported by the existing backup feature; local audio files must be imported again. The old app and its data are retained.

## Verification and limitations

A smaller executable does not guarantee a specific RAM saving. Measure the complete process tree (including WebView2 renderer/GPU/network processes), with the same song and window state. DynamicRust is a separate process and should be reported separately. Debug builds are not suitable for the final comparison.

YouTube can reject upstream requests depending on the network/IP/video. Moving the backend to Rust does not guarantee that every YouTube video becomes playable. The Rust app resolves requests on the user's own machine and does not depend on a new hosting account.

The optional `HARUNA_DEBUG_PORT` environment variable enables local WebView2 DevTools for a test session. Leave it unset for ordinary use and close the test app afterward.

To collect five process-tree samples (replace the PID with the app's parent process):

```powershell
powershell -NoProfile -File desktop/measure-memory.ps1 -RootProcessId 12345
```

Working set includes shared pages, so summing process working sets can count shared memory more than once. Private bytes are committed memory, not a direct count of physical RAM. The script also reports Private Working Set, the physical resident memory unique to each process. All three measurements are reported to avoid presenting a misleading single-process number.
