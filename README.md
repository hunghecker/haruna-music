<div align="center">
  <img src="public/images/haruna-logo.png" alt="Haruna Music" width="96" height="96">
  <h1>Haruna Music</h1>
  <p>Trình phát nhạc cho Windows và trình duyệt với lời đồng bộ, thư viện cá nhân và tùy chỉnh trình phát.</p>
  <p><a href="https://github.com/hunghecker/haruna-music/releases/latest">Tải cho Windows</a> · <a href="https://qhung.id.vn/">Mở trình phát web</a></p>
</div>

## Tính năng

- **Khám phá và tìm kiếm** nhạc trên YouTube Music, xem đề xuất theo tâm trạng và lịch sử nghe.
- **Lời bài hát đồng bộ** theo dòng hoặc từng chữ khi nguồn lời có mốc tương ứng. Bấm vào một dòng để tua tới đoạn đó.
- **Trình phát tùy chỉnh** với hàng đợi, chuyển bài crossfade, bộ cân bằng 5 băng tần và hẹn giờ tắt.
- **Thư viện cá nhân** cho bài yêu thích, lịch sử, playlist và tệp nhạc trên máy. Nhập album hoặc playlist công khai từ Spotify, Apple Music và YouTube. Haruna tìm bản phát tương ứng trên YouTube Music.
- **Tổng kết năm** dựa trên lịch sử nghe trong Haruna.

## Cài đặt trên Windows

Mở [GitHub Releases](https://github.com/hunghecker/haruna-music/releases/latest) và chọn một trong hai bản cho Windows x64.

| Bản tải | Cách sử dụng |
| --- | --- |
| **Setup** | Chạy bộ cài để chọn thư mục và tạo lối tắt trên Desktop và Start Menu. |
| **Portable** | Mở trực tiếp file .exe. |

Bản Windows mặc định tắt hiệu ứng kính mờ cho hồ sơ mới. Bạn có thể bật lại trong **Cài đặt**. Thư viện được lưu trên thiết bị. Mục **Sao lưu và khôi phục** chuyển được cài đặt, bài yêu thích, playlist và lịch sử giữa bản web và Windows. Tệp nhạc cục bộ cần nhập riêng.

## Phát triển

```bash
npm ci
npm run dev
```

Vite chạy frontend và API Node cục bộ. Trên Windows x64, chạy `npm run desktop:start` để mở ứng dụng và `npm run desktop:package` để tạo bộ cài cùng bản portable trong `release-desktop/`.

### Triển khai web

- **Vercel** dùng cấu hình `vercel.json` để build frontend và chuyển các yêu cầu API tới Node Function.
- **Apache hoặc LiteSpeed có PHP** chạy `npm run build` rồi tải toàn bộ nội dung thư mục `dist/` lên thư mục gốc của website, bao gồm `api/` và `.htaccess`.

## Giấy phép

Phát hành theo [GPL-3.0](LICENSE).

### Dynamic Island và tài nguyên (1.1.5)

Bản Windows tích hợp DynamicRust v1.7.3 chính thức, kiểm tra SHA-256 khi chuẩn bị tài nguyên và tải lại source/LICENSE/NOTICE theo đúng phiên bản. Preset đặt `memoryMode=ultra-low`, giới hạn tối đa 60 FPS và giữ mức thấp hơn nếu đã chọn; không thay đổi vị trí hay offset lời hiện có.

Karaoke ngừng cập nhật khi phần giao diện bị ẩn. Căn lời MV chỉ giải mã một bản âm thanh tại một thời điểm, kể cả khi chuyển bài nhanh, và không giữ các chunk nén sau khi ghép dữ liệu. Giảm đỉnh cấp phát không đồng nghĩa tổng RAM sẽ luôn giảm ở mọi trạng thái; cần đo cả cây tiến trình Haruna và Island. Chạy `npm run desktop:test` để kiểm tra các giới hạn tài nguyên này.

### Đề xuất bài hát (1.3.0)

Sau khi chọn một bài online, Haruna lấy radio liên quan từ YouTube Music và hiển thị ở trang chủ cùng tab Hàng đợi. Bấm tên bài để phát ngay hoặc nút thêm để đưa vào cuối hàng đợi. Tự phát tiếp có thể bật/tắt ngay trong phần đề xuất; khi bật, app nối tối đa 5 bài mới khi tới bài cuối, giữ thứ tự playlist hiện có, loại bài trùng và bỏ kết quả cũ khi đổi bài. Bài nhạc lưu trên máy không gửi đi để tìm radio. Nếu API lỗi, phần đề xuất có nút thử lại.
