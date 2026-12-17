## Haruna Music 1.3.8

- **Windows x64** sửa lỗi khựng quanh giây thứ 3 khi nghe từ nguồn Haruna. Ứng dụng tăng bộ đệm ban đầu và chuyển tiếp dữ liệu ngay khi nhận được. Trên mạng chậm, bài hát có thể cần thêm thời gian để bắt đầu.
- Khi nguồn chính trả HTTP 403 hoặc 410, ứng dụng Windows thử tải tiếp từ vị trí còn thiếu qua ytdl nếu định dạng và kích thước tệp khớp nhau.
- **Android** cập nhật phiên bản lên 1.3.8, giữ nguyên cơ chế phát nhạc và Recap của 1.3.7.

## Cài đặt

**Windows x64** — Thoát Haruna trước khi mở bản mới. Chọn Setup để cài đặt hoặc portable để chạy trực tiếp. Hai tệp chưa ký số.

**Android** — APK dùng chữ ký thử nghiệm. Hãy sao lưu trước khi nâng cấp. Nếu Android báo xung đột chữ ký, hãy cân nhắc trước khi gỡ bản cũ. **Gỡ app sẽ xóa lịch sử Recap trên máy. Hãy xuất bản sao lưu từ 1.3.7 trước khi gỡ để giữ lịch sử Recap.**

Mở **Haruna → Giới thiệu & Cài đặt → Backup & Restore → Export Library**. Lưu và kiểm tra tệp JSON bên ngoài ứng dụng. Lưu riêng tệp nhạc cá nhân. Chọn **Import Backup** sau khi cài để khôi phục thư viện.

Đối chiếu mã SHA-256 của tệp tải về với `SHA256SUMS.txt`.
