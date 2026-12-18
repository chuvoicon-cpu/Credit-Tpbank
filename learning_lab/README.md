# Credit Risk Scorecard Interactive Learning Lab

Website học tập và nghiên cứu tương tác được xây dựng trực tiếp trên mã nguồn, dữ liệu và thực nghiệm thật của dự án **Credit Risk Scorecard** (`src/credit_scorecard/` và `src/skorecard/`).

---

## 1. Kiến trúc Hệ thống

```mermaid
flowchart LR
    A["FICO HELOC (10,000 × 22)<br/>configs/scorecard_config.yaml"] --> B["credit_scorecard & skorecard<br/>(Train 6k / Val 2k / Test 2k)"]
    B --> C["cache_builder.py<br/>(.cache/lab_bundle.json + runtime_models.pkl)"]
    C --> D["FastAPI Backend (learning_lab/backend/app.py)<br/>/api/bundle/* + /api/visualize/* + /api/code"]
    B --> E["visualizers.py<br/>Live CPU Traces (Binning, WoE, IRLS, GBDT, Scoring, PSI)"]
    E --> D
    D --> F["React + TypeScript + Vite Frontend<br/>Tailwind + Plotly + Three.js + KaTeX + Monaco"]
```

### Nguyên tắc Thiết kế & Trung thực Khoa học
- **Tái sử dụng 100% logic của repository**: không viết lại mô hình hay bịa số liệu benchmark.
- **Chống rò rỉ (Anti-leakage)**: toàn bộ EDA, SQL, Binning, WoE/IV, chọn biến và Optuna 5-Fold CV chạy **chỉ trên `X_train` (6,000)**; hiệu chuẩn và khóa cutoff (`Score >= 640`) chạy **chỉ trên `X_val` (2,000)**; `X_test` (2,000) chỉ dùng làm benchmark đánh giá.
- **Phân biệt rõ nguồn dữ liệu** qua badge trên từng khối: `Thực nghiệm FICO HELOC`, `Toy Dataset (Học tập)`, và `Mô phỏng trực tiếp (CPU)`.
- **Không retune / không retrain toàn bộ pipeline khi người dùng kéo slider**: kết quả nặng (Optuna CV, 5×2 CV, Bootstrap `B=2,000`, SHAP, PDP/ICE) được cache một lần qua `cache_builder.py`; các bộ mô phỏng tương tác chạy trong `<50ms` trên CPU.

---

## 2. Cấu trúc 13 Chương Tương tác & Tính năng Nổi bật

### Hệ thống Trực quan hóa & Sư phạm Dùng chung
- **4-Layer Progressive Learning Shell** (`ChapterLearningHeader` + `FourLayerDisclosure` + `ChapterSummaryCard`): mục tiêu học tập đầu mỗi chương, phân biệt nguồn dữ liệu (`real_experiment` / `toy_demo` / `live_simulation`), nút `"Bắt đầu học"`, `"Tôi đã hiểu"`, lưu tiến độ từng mục và 4 lớp mở rộng (`Hiểu nhanh` / `Xem dữ liệu` / `Xem phép tính` / `Xem code` / `Truy ngược nguồn gốc`).
- **Visual Data Transformation Engine** (`Input Data → Phép biến đổi & Số bay → Output Data`): đồng bộ thanh điều khiển thống nhất (`Từ đầu`, `Trước`, `Tự chạy/Tạm dừng`, `Tiếp`, `Xem lại phép tính`, tốc độ `0.25x–2x`, timeline click trực tiếp, phím tắt và tôn trọng `prefers-reduced-motion`).
- **Hệ thống Truy ngược Nguồn gốc Thống nhất (Multi-Level Value Provenance)**: click vào Gini Gain / Threshold / Bucket (Ch05), WoE / IV / Feature Selection (Ch06), Điểm thành phần 13 biến (Ch09), Expected Profit & Mẫu số (Ch10), SHAP & Reason Code (Ch11) hoặc PSI (Ch12) để mở ngăn kéo truy ngược hiển thị công thức, đầu vào, file/hàm/dòng code, tập dữ liệu và phím `Escape` để đóng.
- **Hai Hành trình Song song (Two Parallel Journeys)**: chuyển trực tiếp giữa **Hành trình A (Xây dựng mô hình)** và **Hành trình B (Chấm hồ sơ mới)** với 1 hồ sơ mẫu được ghim xuyên suốt các chương (áp dụng quy tắc đã khóa từ Train, không dùng nhãn thật để tính điểm).
- **Chế độ cho Người mới**: mã nguồn Python được thu gọn mặc định trong chế độ nâng cao; bổ sung **Từ điển Thuật ngữ & Ký hiệu** (giải thích đời thường + KaTeX) và **Focus Mode** ẩn thanh bên để tối ưu không gian học.

### Lộ trình 13 Chương & Số liệu Đồng nhất (Cache = Live Runtime)
1. **Chương 01 — Tổng quan hệ thống**: Bản đồ pipeline 12 nút tương tác `Raw Data → Quyết định` (input, output, rows×cols, ví dụ Test `#147`) + bài toán kinh tế học khoản vay (`EL`, `EP`, `PD* = 21.05%`).
2. **Chương 02 — Data Understanding**: Data Dictionary 22 biến phân theo **6 nhóm nghiệp vụ** (`Bureau score`, `Credit history`, `Delinquency`, `Utilization`, `Inquiry`, `Installment`), phân biệt rõ **`567` hồ sơ `ExternalRiskEstimate = -9`** và **`557` hồ sơ toàn bộ 22 biến `= -9`**, so sánh 2 hồ sơ thực tế, Histogram & Boxplot Good/Bad, Heatmap tương quan.
3. **Chương 03 — Data Processing & SQL**: **Mô phỏng Data Leakage song song trên FICO HELOC thật** (`Train fit 6,000` vs `All data fit 10,000` đối chiếu trực tiếp Threshold, Bucket, WoE, IV, AUC, KS và Profit), **Trực quan hóa SQL `SELECT → WHERE → GROUP BY → Weighted vs Unweighted`**, Data Quality Audit, Split 60/20/20.
4. **Chương 04 — Toán học & Thống kê**: Bảng ánh xạ **10 chỉ số → câu hỏi nghiệp vụ ngân hàng** (`Mean, Median, SD, Mann-Whitney U, Rank-Biserial, KS, BH-FDR, Bootstrap, VIF, DeLong`), bộ tính tay Toy + **Phòng mô phỏng Bootstrap 95% CI động**.
5. **Chương 05 — Binning**: Tách bạch **4 lớp thuật toán** (`Equal Width`, `Equal Frequency`, `Decision Tree Prebucket`, `Optimal Monotonic Merge`), **Sandbox Kéo Đường Cắt Phân phối**, cây quyết định Best-First từng vòng + `ThresholdScan`, **Alluvial/Sankey gộp CP-SAT**, **RowTraceLab** và Provenance Drawer cho Gini Gain / Threshold / Bucket.
6. **Chương 06 — WoE, IV & Feature Selection**: **Phòng Biến đổi Trực quan 3 Vùng** (`Input → Formula + Số bay + Đồ thị ln(x) → Output`), chế độ 12 hồ sơ mẫu & 6,000 hồ sơ FICO HELOC Train thật, đối chiếu minh bạch 3 đường tính (`math_reference.py` `s=0.5` `IV=0.9566` vs `skorecard.reporting.iv` `ε=0.0001` `IV=0.9575` vs `WOEEncoder` `reg=1.0` `B0 WoE=1.3445`), Stepper lọc 22 → 13 biến Champion và **Feature Selection Provenance Drawer**.
7. **Chương 07 — Machine Learning Playground**: 3 phòng học riêng biệt: (1) Newton-Raphson IRLS (`β → logits → σ → Gradient → Hessian → Δβ → Loss` + 2D Boundary + 3D Loss Surface), (2) Regularization L1/L2 & Non-Negative L-BFGS-B (`β_j >= 0`), (3) XGBoost / LightGBM Boosting từng cây.
8. **Chương 08 — Benchmark & Evaluation**: Threshold Slider cập nhật Confusion Matrix (`TP/FP/TN/FN`, `Accuracy`, `Precision`, `Recall / Bad Capture`, `Specificity`, `F1`, `Approval Rate`), **Mô phỏng Pairwise ROC-AUC (8 hồ sơ)**, ROC/PR/Learning Curves, Paired DeLong (`p > 0.36`, không diễn giải thành chứng minh bằng nhau tuyệt đối), Bootstrap `B=2,000`, Repeated 5×2 CV.
9. **Chương 09 — Credit Scorecard**: **Phòng Lab Chấm điểm Khách hàng + What-if PDO Scaling (`PDO / Base Score / Ref Odds`) + Waterfall 13 biến + Truy ngược Nguồn gốc 7 Cấp (kèm file/hàm/dòng code)** và **Chế độ So sánh 2 Hồ sơ Khách hàng Cạnh nhau**, kiểm toán làm tròn (`corr = 0.999837`, `max |diff| = 2.90 pts`).
10. **Chương 10 — Calibration & Credit Decisioning**: Tách bạch 3 khái niệm (`PD Calibration`, `Risk Grades A–E`, `Economic Cutoff`), đồng nhất 100% bảng kinh tế học và Live Simulator trên **Integer Scorecard Production** (`Score ≥ 640` khóa từ Val duyệt `353/2,000 = 17.65%`, **Expected Profit `+$85.70/app`**, **Realized Profit `+$72.15/app`** với mẫu số `N_total = 2,000`, **EL/Approved `$564.04`** với mẫu số `N_approved = 353`), đối chiếu minh bạch với thang PDO liên tục (`359/2,000`, `+$85.91 / +$75.75 / $569.50`), phân biệt rõ **Grade B (`610–639`)** với Cutoff kinh tế `≥ 640`, cùng **3D Profit Surface** và **Expected Profit Provenance Drawer**.
11. **Chương 11 — Explainable AI**: Tách 5 lớp (`Global Explanation`, `Model Behavior PDP/ICE`, `Local Explanation Waterfall`, `Policy Reason Codes`, `Causal Limitation`), SHAP Additivity (`2.22e-16`), Top 3 Mean `|SHAP|` nạp trực tiếp từ bundle (`MSinceMostRecentInqexcl7days 0.32853`, `ExternalRiskEstimate 0.26406`, `NetFractionRevolvingBurden 0.23984`) và **SHAP & Reason Code Provenance Drawer**.
12. **Chương 12 — Model Risk & Governance**: Đồng bộ **Train→Test Score PSI = `0.0048` (`Stable`)**, mô phỏng Feature Shock hiển thị đồng thời **6 dịch chuyển (`Feature / Score / PD / Approval / EL / PSI`)**, walkthrough PSI + Provenance Drawer, kiểm toán Thin-File (`-9`, `AUC = 0.5159` vs `0.8030`), 5 Quality Gates kèm **Bảng Phạm vi Kiểm chứng** và bảng sai lệch minh bạch.
13. **Chương 13 — Lộ trình Kiểm tra Cuối khóa (5 Chặng có Lưu Tiến độ)**: (1) **Capstone 11 bước** dạng Stepper + Progressive Disclosure, (2) **Find the Mistake** 5 lỗi kinh điển, (3) **Tính tay** 4 công thức, (4) **Teach-Back Blueprint** 7 phần, (5) **Quiz & Phỏng vấn DS Ngân hàng** — lưu tự động số lần thử, đáp án, điểm tổng hợp, xếp loại và nút nhảy thẳng về chương gốc cho các chủ đề làm sai.

---

## 3. Cài đặt & Khởi chạy

### Bước 1: Cài đặt Python + Web dependencies
```bash
uv sync --python 3.13 --extra dev --extra web
```

### Bước 2: Build Frontend (chạy 1 lần hoặc sau khi sửa UI)
```bash
cd learning_lab/frontend
npm install
npm run build
cd ../..
```

### Bước 3: (Tùy chọn) Tạo cache trước từ CLI
*(FastAPI cũng tự động tạo nếu chưa có khi khởi động lần đầu)*
```bash
uv run python -m learning_lab.backend.cache_builder
```

### Bước 4A: Chạy chế độ Single-Command Production (Khuyên dùng)
Một tiến trình `uvicorn` phục vụ cả API `/api/*` và giao diện web đã build tại `http://127.0.0.1:8000`:
```bash
uv run uvicorn learning_lab.backend.app:app --host 127.0.0.1 --port 8000
```

### Bước 4B: Chạy chế độ Dev (Hot Reload cả Backend & Frontend)
- Terminal 1 (Backend):
  ```bash
  uv run uvicorn learning_lab.backend.app:app --reload --port 8000
  ```
- Terminal 2 (Frontend Vite proxy `/api` → `:8000`):
  ```bash
  cd learning_lab/frontend && npm run dev
  ```
  Truy cập `http://127.0.0.1:5173`.

---

## 4. Kiểm thử & Xác minh

```bash
# 1. Backend API, Traces & Cross-Layer Consistency Audit
uv run pytest tests/test_learning_lab_api.py tests/test_learning_lab_traces.py tests/test_learning_lab_consistency.py -q

# 2. Toàn bộ Python tests (toán học, pipeline, API Learning Lab & engine skorecard)
uv run pytest --ignore=tests/core/test_docstring.py --ignore=tests/core/test_manual_bucketer_app.py

# 3. Frontend TypeScript, Vitest & Vite production build
cd learning_lab/frontend && npm run typecheck && npm run test -- --run && npm run build
```

---

## 5. Giới hạn Dữ liệu & Lưu ý Quản trị (Governance Notice)
- Bộ dữ liệu **FICO HELOC** (OpenML `#45026`, 50% balanced sample) **không có** ngày nộp hồ sơ (không làm được Out-of-Time, Vintage, Roll-Rate hay DPD), **không có** EAD/LGD/biên lãi thực tế hoặc chuỗi kinh tế vĩ mô (không làm được Regulatory Macro Stress Testing ICAAP/CCAR), và **không có** biến nhân khẩu học (không kiểm định Demographic Parity / Equalized Odds).
- Tập Test (20%) được sử dụng như **regression evaluation benchmark**; **không tuyên bố đạt chuẩn Basel II/III IRB hoặc IFRS 9**.
