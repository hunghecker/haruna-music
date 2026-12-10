Bản thử **Haruna Music Rust** cho Windows x64: Tauri + backend Rust, giữ giao diện React và các chức năng trình phát hiện có.

- Bộ cài: tệp `*-Setup.exe`.
- Portable: giải nén toàn bộ `*-portable.zip`, chạy `haruna-rust.exe`.
- `SHA256SUMS.txt`: checksum SHA-256 của các tệp tải xuống.

Giữ tìm/phát nhạc, lời đồng bộ, playlist/thư viện, điều khiển nhạc Windows và Dynamic Island. Bản đóng gói không chạy Electron/Node.js; WebView2 dùng runtime của Windows. DynamicRust v1.7.1 kèm LICENSE, NOTICE và source archive tương ứng.

**Chưa xác minh tổng RAM thấp hơn bản Electron.** Đây là bản thử; dung lượng bộ cài không đại diện cho RAM khi chạy.

Để chuyển thư viện, xuất sao lưu từ app Electron rồi nhập vào app Rust. Tệp nhạc cục bộ cần nhập lại.

Các tệp phát hành được build trực tiếp trên GitHub Actions từ commit được gắn tag. Xem README-RUST.md trong repo để biết hướng dẫn build và giới hạn hiện tại.
