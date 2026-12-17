<div align="center">
  <img src="public/images/haruna-logo.png" alt="" width="96" height="96">
  <h1>Haruna Music</h1>
  <p>Nghe nhạc từ YouTube Music, SoundCloud và thư viện cá nhân trên Windows, Android và web.</p>
  <p><a href="https://github.com/hunghecker/haruna-music/releases/latest"><strong>Tải cho Windows và Android</strong></a> · <a href="https://qhung.id.vn/">Nghe trên web</a> · <a href="https://github.com/hunghecker/haruna-music/issues">Báo lỗi</a></p>
</div>

## Chọn bản tải

Mở [bản phát hành mới nhất](https://github.com/hunghecker/haruna-music/releases/latest) và tìm tệp phù hợp trong mục **Assets**.

| Thiết bị | Tệp | Cách dùng |
| --- | --- | --- |
| Windows x64 | `Haruna-Music-Setup-…-Windows-x64.exe` | Cài đặt và tạo lối tắt. |
| Windows x64 | `Haruna-Music-…-Windows-x64.exe` | Bản portable, mở trực tiếp sau khi thoát bản đang chạy. |
| Android | `Haruna-Music-…-Android-test.apk` | APK cài thủ công. Đọc hướng dẫn sao lưu bên dưới trước khi nâng cấp. |

Hai tệp Windows chưa ký số. APK dùng chữ ký thử nghiệm và có thể đổi chữ ký giữa các lần build. Bạn có thể đối chiếu mã SHA-256 của tệp tải về với `SHA256SUMS.txt` trong cùng bản phát hành.

## Sao lưu và cập nhật

1. Mở **Haruna → Giới thiệu & Cài đặt → Backup & Restore → Export Library**.
2. Lưu tệp JSON bên ngoài thư mục ứng dụng. Kiểm tra tệp trước khi gỡ bản cũ. Bản sao lưu gồm playlist, bài yêu thích, lịch sử và cài đặt. Hãy lưu riêng các tệp nhạc cá nhân.
3. Trên Android, nếu chữ ký khác nhau, hãy gỡ bản cũ sau khi sao lưu rồi cài APK mới. Chọn **Import Backup** để khôi phục thư viện.

Từ **1.3.5**, Windows và Android kiểm tra phiên bản trên GitHub khi mở ứng dụng và định kỳ khi ứng dụng hiển thị. Chọn **Xem bản mới** để mở trang tải hoặc **Để sau** để hoãn nhắc 24 giờ. Bạn cũng có thể chọn **Kiểm tra cập nhật** trong phần cài đặt. Các bản cũ hơn cần cập nhật thủ công lần đầu.

## Nghe nhạc

- **Chọn nguồn** trong mục Tìm kiếm. Chọn **Haruna** để tìm trên YouTube Music hoặc **SoundCloud** để tìm bài công khai có thể phát đầy đủ. Khả năng phát tùy thuộc vào bài hát, khu vực và dịch vụ cung cấp.
- **Khám phá** mục *SoundCloud dành cho bạn* trên trang chủ. Bấm nút làm mới để đổi tối đa 8 gợi ý mà vẫn nghe tiếp bài hiện tại. Với bài YouTube Music, bạn có thể bật tự phát tiếp trong hàng đợi.
- **Theo dõi lời** theo dòng hoặc từng chữ khi có dữ liệu đồng bộ. Chạm vào dòng lời để tua. Trên Windows, mở menu **Haruna** để bật Dynamic Island và tùy chỉnh cách hiển thị lời.
- **Quản lý thư viện** bằng playlist, bài yêu thích và nhạc trên máy. Khi nhập liên kết công khai từ Spotify hoặc Apple Music, Haruna tìm bản phát tương ứng trên YouTube Music.
- **Tùy chỉnh âm thanh** với bộ cân bằng 5 băng tần và hẹn giờ tắt. Chuyển bài mượt (crossfade) không áp dụng khi một trong hai bài đến từ SoundCloud.

## Điểm mới trong 1.3.8

- **Windows x64** sửa lỗi khựng quanh giây thứ 3 khi nghe từ nguồn Haruna. Ứng dụng tăng bộ đệm ban đầu và chuyển tiếp dữ liệu ngay khi nhận được. Trên mạng chậm, bài hát có thể cần thêm thời gian để bắt đầu.
- Khi nguồn chính trả HTTP 403 hoặc 410, ứng dụng Windows thử tải tiếp từ vị trí còn thiếu qua ytdl nếu định dạng và kích thước tệp khớp nhau.
- **Android** cập nhật phiên bản lên 1.3.8, giữ nguyên cơ chế phát nhạc và Recap của 1.3.7.

## Điểm mới trong 1.3.7

Mở **Haruna → Recap** để nhìn lại năm âm nhạc của bạn. Số phần hiển thị tùy vào lịch sử nghe trên thiết bị.

- Khám phá tối đa 18 phần, từ bài hát dẫn đầu mỗi tháng, câu đố đến nghệ sĩ và gu nghe của bạn.
- Phát lại bài hát, thả tim và lưu playlist gồm tối đa 50 bài nghe lâu nhất.
- Lưu hoặc chia sẻ thẻ Tổng kết và Gu nghe ở độ phân giải 1080×1920.
- Bản sao lưu thư viện từ 1.3.7 lưu thêm lịch sử Recap theo tháng.

## Điểm mới trong 1.3.6

- **Android** giảm tình trạng khựng ở giây thứ 3 khi nghe từ nguồn Haruna. Nếu kết nối với qhung.id.vn bị ngắt giữa chừng, ứng dụng thử tải tiếp từ vị trí còn thiếu. Trên mạng chậm, bài hát có thể mất thêm vài giây để bắt đầu.
- **Thông báo Android** hiển thị tên bài hát, nghệ sĩ và các nút điều khiển phát nhạc.
- **Windows x64** có bản cài đặt và bản portable. Các thay đổi phát nhạc trong đợt này tập trung vào Android.

## Điểm mới trong 1.3.5

**Android** ưu tiên hls.js để phát SoundCloud. Nếu quá trình khởi động gặp lỗi hoặc đứng ở 0:00, Haruna thử trình phát HLS của hệ thống khi thiết bị hỗ trợ.

**Windows** tải ảnh nhỏ khi sắp cuộn tới và bật mặc định chế độ tiết kiệm RAM. Nếu hiệu ứng kém mượt hoặc CPU tăng, bỏ chọn **Haruna → Tiết kiệm RAM** rồi mở lại ứng dụng để dùng tăng tốc GPU.

## Chạy từ mã nguồn

Dùng Node.js 22 và npm như trong [quy trình build](.github/workflows/cross-platform.yml).

```bash
npm ci
npm run desktop:test
npm run dev
```

Vite chạy giao diện React và API Node cục bộ. Mở địa chỉ hiện trong terminal.

| Mục tiêu | Lệnh | Kết quả |
| --- | --- | --- |
| Windows | `npm run desktop:start` | Chạy ứng dụng Electron trên máy |
| Đóng gói Windows x64 | `npm run desktop:package` | Setup và portable trong `release-desktop/` |
| Android | `npm run mobile:android` | Build giao diện và đồng bộ dự án Capacitor trong `android/` |
| Hosting PHP | `npm run build` | Tệp web và API PHP trong `dist/` |
| Vercel | `npm run build -- --mode vercel` | Giao diện dùng Node Function theo [vercel.json](vercel.json) |

### Android

Cài JDK 21, Android SDK Platform 36 và Build Tools 36.0.0. Sau `npm run mobile:android`, chạy lệnh sau trong Windows PowerShell.

```powershell
Set-Location android
.\gradlew.bat assembleDebug
```

Trên Linux, dùng `cd android && ./gradlew assembleDebug`. APK nằm ở `android/app/build/outputs/apk/debug/app-debug.apk`. Để đổi máy chủ API mặc định `https://qhung.id.vn`, đặt `VITE_MOBILE_API_ORIGIN` thành địa chỉ HTTPS trước khi build.

### Web

Với Apache hoặc LiteSpeed, dùng PHP 8.1 trở lên và bật cURL. Tải **nội dung** của `dist/` vào thư mục gốc của website, gồm cả `.htaccess`, `api/` và `assets/`. Với Vercel, kết nối kho mã nguồn và giữ cấu hình trong `vercel.json`.

## Nguồn và giấy phép

Haruna phát triển từ [Mochy Music](https://github.com/realidkroo/mochy-music). Phần SoundCloud tham khảo [MotlySCL](https://github.com/motly-suana/MotlySCL) và dùng [hls.js](https://github.com/video-dev/hls.js). Bản Windows tích hợp [DynamicRust 1.7.3](https://github.com/AndrewQng/DynamicRust/releases/tag/v1.7.3).

Mã nguồn Haruna được phát hành theo [GPL-3.0](LICENSE). Xem [NOTICE](NOTICE) để biết thêm về các thành phần đi kèm.
