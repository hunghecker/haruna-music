# Haruna-music-rust

Bản desktop Windows của Haruna Music, dùng **Tauri + Rust** và giữ giao diện React hiện tại. Phần cửa sổ desktop, API nhạc, luồng âm thanh, Windows Media Session và cầu nối lời Dynamic Island chạy bằng Rust. Bản đóng gói không chạy Electron hay Node.js.

[Tải bản Windows mới nhất](https://github.com/hunghecker/Haruna-music-rust/releases) · [Hướng dẫn kỹ thuật](README-RUST.md) · [Dự án Haruna gốc](https://github.com/hunghecker/haruna-music)

## Chạy và build trên Windows

Cần Node.js, Rust stable MSVC, Visual Studio với workload Desktop development with C++/Windows SDK và WebView2 Runtime. Mở lại PowerShell sau khi cài Rust.

```powershell
git clone https://github.com/hunghecker/Haruna-music-rust.git
cd Haruna-music-rust
npm ci
npm run rust:dev
# Build bộ cài Windows:
npm run rust:build
# Đóng gói bộ cài + portable + SHA256:
powershell -NoProfile -File desktop/package-rust.ps1
```

Bộ cài gốc nằm trong `src-tauri/target/release/bundle/nsis/`; các tệp phát hành nằm trong `release-desktop/rust/` sau bước đóng gói. Portable cần giải nén toàn bộ thư mục rồi chạy `haruna-rust.exe`.

## GitHub Actions

Workflow Windows chạy khi tạo tag `v*`, mở pull request, hoặc bấm **Run workflow**. Nó kiểm tra TypeScript, Rust tests, Clippy, build Tauri và tạo bộ cài/portable. Tag phiên bản tự tạo GitHub Release thử nghiệm kèm các tệp tải xuống và checksum. Các action được ghim theo commit SHA.

Ví dụ phát hành:

```powershell
git tag v1.1.4-rust.1
git push origin v1.1.4-rust.1
```

## Tình trạng bản thử

Đã kiểm tra local: tìm/phát nhạc, tua, dừng/phát lại, đồng bộ cache lời Dynamic Island, Windows media controls và nhập album Spotify/Apple Music. Bộ cài nhỏ hơn bản Electron; **chưa xác minh tổng RAM thấp hơn Electron**. Cần đo cả các tiến trình WebView2 trong cùng điều kiện sử dụng.

WebView2 dùng hồ sơ riêng: xuất bản sao lưu thư viện từ app cũ rồi nhập vào app Rust; các tệp nhạc cục bộ cần nhập lại. Các backend PHP/Vercel và mã Electron cũ vẫn nằm trong repo để phục vụ bản web và tham chiếu.

## Giấy phép và nguồn gốc

GPL-3.0-only; xem [LICENSE](LICENSE) và [NOTICE](NOTICE). Lịch sử Git được giữ từ Haruna Music. Dynamic Island dùng binary chính thức DynamicRust v1.7.1 của [AndrewQng](https://github.com/AndrewQng/DynamicRust), kèm mã nguồn tương ứng và thông báo giấy phép trong bản đóng gói.
