# Cross-platform builds

Android/iOS use Capacitor 8 with the existing UI. Their JSON requests use native HTTP against **https://qhung.id.vn** (override `VITE_MOBILE_API_ORIGIN` at build time, HTTPS only). Audio streams from that API. Streaming still depends on hosting and upstream availability. macOS uses Electron and its local Node API. DynamicRust is Windows-only.

Node 22+, JDK 21 and Android SDK 36: `npm ci`, `npm run mobile:android`, then `cd android && ./gradlew assembleDebug` (`gradlew.bat` on Windows).

macOS with Xcode 26+: `npm ci`, `npm run mobile:ios`; open `ios/App/App.xcodeproj` to configure Apple signing. Native projects are generated and ignored; keep persistent changes in `mobile/prepare.mjs`.

Run the **Cross-platform release** GitHub workflow or push a `v*` tag to build APK, unsigned device IPA, and macOS DMG/ZIP (Intel and Apple Silicon). Main pushes validate source only. Tagged builds publish binaries after all builds succeed.

The APK is development-signed for testing, not Play Store distribution. Keep its key for future updates, or uninstall the previous test APK. The IPA is **unsigned** and requires signing with an Apple account/provisioning profile before installation. macOS packages are unsigned and not notarized; macOS may require explicit approval in Privacy & Security. No production signing identities are included.

CI compilation does not verify playback, background audio, lock-screen controls or battery use on physical phones. These require device testing. Desktop Dynamic Island is not enabled on mobile.
