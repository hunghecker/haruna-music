# Windows and Android builds

Haruna releases contain Windows EXE installers/portable builds and Android test APKs. Dynamic Island is available on Windows.

## Android

Android uses Capacitor 8 with the existing interface and the **https://qhung.id.vn** API. Override `VITE_MOBILE_API_ORIGIN` at build time (HTTPS only). Native HTTP handles JSON requests; audio streams directly from the API.

Node 22+, JDK 21 and Android SDK 36: `npm ci`, `npm run mobile:android`, then `cd android && ./gradlew assembleDebug` (`gradlew.bat` on Windows).

## Windows

`npm ci`, then `npm run desktop:package` on Windows. Outputs are in `release-desktop/`. The desktop app runs its own local Node music API.

## GitHub releases

Run **Windows and Android release** manually or push a `v*` tag. The workflow builds Windows EXEs and Android APKs, and tagged builds publish those files with SHA256SUMS.txt after both platforms succeed. Main-branch pushes validate source only.

Android APKs are development-signed for testing, not Play Store distribution. A different test signing key can prevent installing over an older test APK. Back up app-local data before uninstalling an old version. Physical-device playback, background audio and battery use require device testing.
