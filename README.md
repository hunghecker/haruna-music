# Haruna Music

> Based on [Mochy Music](https://github.com/realidkroo/mochy-music) by **realidkroo**, licensed under **GPL-3.0**.

A faithful web port of Mochy Music designed for static + PHP shared hosting (such as iNET `WP-H1` / Apache / LiteSpeed).

## Features
- **Haruna UI**: Pure black (`#000000`) & glassmorphic surfaces (`#1A1A1A`, `#2C2C2C`, `#333333`), `Inter` typography, floating glass bottom navigation, and dynamic cover-extracted player gradients.
- **4 Core Tabs**: Home (Quick Picks, Moods, Trending, Keep Listening), Search (live suggestions & categorized results), Your Library (Playlists, Liked Songs, Local Audio uploads via IndexedDB), and Settings (Glass blur, 5-band Web Audio Equalizer, Proxy fallback, Backup/Restore).
- **Full Player**: MiniPlayer + expandable Full Player with Synced Lyrics (LrcLib), Queue management, Repeat/Shuffle, Seek, Volume, and 5-band Equalizer.
- **PHP Backend Proxy (`public/api/`)**: Handles CORS-free YouTube Music InnerTube requests, audio stream resolution/range proxying, and LrcLib lyrics fetching on standard PHP shared hosting.

## Local Development
```bash
npm install
npm run dev
```
The Vite dev server includes a built-in Node API middleware for `/api/*`, so you can test search, playback, and lyrics locally without PHP installed.

## Windows desktop

Run `npm ci` and `npm run desktop:package` on Windows x64 to build the Setup installer and portable executable in `release-desktop/`. Setup adds Haruna Music shortcuts to the Desktop and Start Menu. Run `npm run desktop:start` to launch a local build. The desktop app stores its library and settings in its own profile. Backup and Restore can transfer settings, liked songs, playlists, and history. Import local audio files separately.

## Deploying to Vercel

Import the repository as a Vite project. Vercel uses `vercel.json` to build the frontend and route the existing music API URLs to a Node.js Function. The Vercel build uses the built-in stream providers. Local and PHP hosting also support the optional Piped setting.

## Deploying to iNET Hosting (`qhung.id.vn`)
1. Run `npm run build`.
2. Upload the entire contents of `dist/` (including `api/` and `.htaccess`) into `public_html/` on your iNET File Manager.
3. Open `https://qhung.id.vn`.

## Credits & License
- Original Android app: **Mochy Music** by [realidkroo](https://github.com/realidkroo/mochy-music) (GPL-3.0).
- Built on top of the architecture and design of Mochy Music, ViviMusic, and Metrolist.
- Licensed under [GPL-3.0](./LICENSE).
