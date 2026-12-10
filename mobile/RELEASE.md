Haruna Music 1.2.0 adds Android, iOS and macOS builds with the existing interface, and includes the DynamicRust v1.7.3 / resource optimizations for Windows.

- Android: test APK (development signature).
- iOS: **unsigned IPA**. Requires signing with your Apple account/provisioning profile before installation. Not a directly installable or App Store signed IPA.
- macOS: Intel (`x64`) and Apple Silicon (`arm64`) DMG/ZIP. Unsigned and not notarized; macOS may ask for explicit approval in Privacy & Security.
- Android/iOS connect to **https://qhung.id.vn** for the music API and need internet. Playback depends on the hosting and upstream availability.
- The existing desktop Dynamic Island remains Windows-only.

CI verifies compilation, not physical-device playback or background audio.
