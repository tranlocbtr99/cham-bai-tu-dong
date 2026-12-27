<p align="center">
  <img src="./assets/icon.png" width="120" height="120" alt="Chấm bài tự động Logo" />
</p>

<h1 align="center">Chấm bài tự động</h1>

<p align="center">
  Ứng dụng chấm nhanh phiếu trả lời trắc nghiệm OMR bằng camera điện thoại — tích hợp sẵn <b>Mẫu phiếu riêng Trường THPT Lê Hoàng Chiếu (Vĩnh Long)</b> và kho mẫu phổ biến chuẩn Bộ GD&ĐT / UnT Chấm Bài, hỗ trợ <b>cập nhật OTA tức thì</b>.
</p>

---

## Tính năng nổi bật

- **Tích hợp sẵn mẫu phiếu Trường THPT Lê Hoàng Chiếu (40-8-6)**:
  - Tự động định vị 10 mốc ô vuông đen trên từng phần (chống cong giấy, nghiêng camera).
  - Nhận diện **Số báo danh 6 chữ số** góc trên phải.
  - **Chọn nhanh Mã đề** ngay trên màn hình camera (phù hợp ô Mã đề ghi tay).
  - Chấm đầy đủ **Phần I (40 câu ABCD)**, **Phần II (8 câu Đúng/Sai - thang điểm lũy tiến 0.1 / 0.25 / 0.5 / 1.0)**, và **Phần III (6 câu trả lời ngắn dạng tô số âm, dấu phẩy, 0–9)**.
- **Kho mẫu phiếu đa dạng (hệ UnT + Bộ GD&ĐT 2025)**:
  - Phiếu chuẩn Bộ GD&ĐT 2025 (40-8-6)
  - UnT Hỗn hợp 3 phần (18-4-6)
  - UnT Trắc nghiệm 50 câu, 40 câu, 20 câu ABCD
- **Chấm bài siêu tốc & trực quan**:
  - Quét trực tiếp bằng camera hoặc chọn ảnh từ thư viện.
  - Phản hồi rung (Haptics), hiển thị ảnh đã chấm có khoanh tròn **Xanh (Đúng)**, **Đỏ (Sai)**, **Xanh dương (Đáp án đúng)**.
  - Chấm liên tục 1 chạm ("Chấm bài tiếp").
- **Quản lý đáp án, thống kê & Xuất Excel**:
  - Hỗ trợ nhiều mã đề trong 1 kỳ thi, dán chuỗi đáp án nhanh cho Phần I.
  - Biểu đồ phổ điểm, điểm trung bình / cao nhất / thấp nhất.
  - Xuất bảng điểm file CSV (UTF-8 BOM) mở trực tiếp bằng Microsoft Excel không lỗi font tiếng Việt.
- **Cập nhật OTA (Over-The-Air)**:
  - Tích hợp `expo-updates` (EAS Update) + kiểm tra GitHub Releases ngay trong mục **Cài đặt & OTA**.

---

## Cài đặt & Chạy thử trên máy tính / điện thoại

```bash
npm install
npx expo start
```

Quét mã QR bằng ứng dụng **Expo Go** trên điện thoại Android/iOS để chạy thử ngay.

## Kích hoạt Build APK & Cập nhật OTA tự động

1. Cài EAS CLI và đăng nhập tài khoản Expo miễn phí:
   ```bash
   npm install -g eas-cli
   eas login
   eas init
   ```
2. Build file `.apk` cài trực tiếp lên điện thoại Android:
   ```bash
   eas build --platform android --profile production
   ```
3. Đẩy bản cập nhật OTA (người dùng tự nhận bản mới không cần cài lại APK):
   ```bash
   eas update --branch production --message "Cập nhật mới"
   ```
4. *(Tùy chọn)* Thêm secret `EXPO_TOKEN` trong **GitHub Repo → Settings → Secrets and variables → Actions** để mỗi lần đẩy code lên `main`, GitHub Actions tự động phát hành OTA!

---

## Kiểm thử thuật toán OMR

```bash
npm run typecheck
npm run test:omr
```
