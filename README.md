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
