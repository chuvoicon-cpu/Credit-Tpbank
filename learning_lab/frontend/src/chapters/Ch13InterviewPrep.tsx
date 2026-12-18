import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Award, CheckCircle2, HelpCircle, RotateCcw, XCircle } from "lucide-react";
import { KpiTile, SectionCard } from "../components/Common/Card";
import { KaTeXFormula } from "../components/Math/KaTeXFormula";
import { ChapterLearningHeader, ChapterSummaryCard } from "../components/Pedagogy/ChapterLearningBar";

interface TeachBackPart {
  num: string;
  shortTitle: string;
  title: string;
  plain30s: string;
  formulaLatex: string;
  codeEvidence: string;
  counterQuestion: string;
  counterAnswer: string;
}

const TEACH_BACK_PARTS: TeachBackPart[] = [
  {
    num: "01",
    shortTitle: "Nghiệp vụ & Invert Target",
    title: "Phần 01: Bài toán Rủi ro Tín dụng & Chuẩn hóa Nhãn FICO HELOC",
    plain30s:
      "Cho vay là bài toán bất đối xứng: khách tốt trả đủ chỉ lãi khoảng 12%, nhưng một khách vỡ nợ làm mất tới 45% vốn gốc (cần gần 4 khách tốt mới bù nổi 1 khách vỡ nợ). Bước đầu tiên là đảo nhãn gốc của FICO HELOC (vốn mã hóa 1 = Good) về chuẩn y = 1 = Default và nhận diện 557 hồ sơ toàn mã -9.",
    formulaLatex: String.raw`\mathrm{PD}^* = \frac{m}{m + \mathrm{LGD}} = \frac{0.12}{0.12 + 0.45} = 21.05\%`,
    codeEvidence: "configs/scorecard_config.yaml (invert_target: true), src/credit_scorecard/data.py (load_dataset, build_specials_dict), src/credit_scorecard/math_reference.py",
    counterQuestion: "Tại sao tăng EAD lên $20,000 thì điểm hòa vốn PD* vẫn không đổi?",
    counterAnswer: "Trong phương trình (1 - PD*)·m·EAD = PD*·LGD·EAD, thừa số EAD > 0 xuất hiện ở cả hai vế nên bị triệt tiêu hoàn toàn, chỉ còn lại tỷ lệ giữa biên lãi m và tổn thất LGD.",
  },
  {
    num: "02",
    shortTitle: "Split 60/20/20 & SQL",
    title: "Phần 02: Phân tầng 60/20/20, Anti-Leakage & DuckDB SQL Audit",
    plain30s:
      "Toàn bộ 10,000 hồ sơ được chia phân tầng thành 6,000 Train, 2,000 Validation và 2,000 Test. Nguyên tắc sống còn là Train chỉ dùng để học ngưỡng chia giỏ/WoE/trọng số, Validation dùng để chọn siêu tham số và khóa cutoff, còn Test cất hoàn toàn trong két sắt tới lúc báo cáo cuối.",
    formulaLatex: String.raw`10{,}000 = 6{,}000\;\text{Train}\;(60\%) + 2{,}000\;\text{Val}\;(20\%) + 2{,}000\;\text{Test}\;(20\%)`,
    codeEvidence: "src/credit_scorecard/data.py (split_dataset, DatasetSplit), sql/credit_risk_analytics.sql",
    counterQuestion: "Tại sao phải dùng DuckDB SQL với trọng số theo số mẫu (weighted) thay vì trung bình cộng thô các ô?",
    counterAnswer: "Lấy trung bình cộng thô của từng ô (unweighted) sẽ coi một nhóm chỉ có vài chục hồ sơ nặng ngang một nhóm hàng nghìn hồ sơ, làm sai lệch tỷ lệ vỡ nợ thực tế.",
  },
  {
    num: "03",
    shortTitle: "Binning 2 Giai đoạn",
    title: "Phần 03: Cách Cắt Cây Quyết định (Midpoint/Gini) & Gộp CP-SAT Đơn điệu",
    plain30s:
      "Trước khi cắt, các mã đặc biệt (-9, -8, -7) được tách riêng khỏi số hợp lệ. Giai đoạn 1 dùng Cây Quyết định quét mọi trung điểm (u_trái + u_phải)/2 thỏa số mẫu tối thiểu rồi chọn nhát cắt giảm độ hỗn loạn Gini mạnh nhất (tạo ≤25 giỏ mịn). Giai đoạn 2 dùng bộ giải tối ưu CP-SAT gộp các giỏ bị giật zig-zag lại thành ≤6 giỏ có Bad Rate tăng hoặc giảm một chiều mượt mà.",
    formulaLatex: String.raw`t = \frac{u_{\text{trái}} + u_{\text{phải}}}{2}, \quad \Delta G(t) = G_{\text{parent}} - \left(\frac{n_L}{n}G_L + \frac{n_R}{n}G_R\right)`,
    codeEvidence: "src/skorecard/bucketers/base_bucketer.py, src/skorecard/pipeline/bucketing_process.py, src/credit_scorecard/modeling.py (_make_bucketing_process)",
    counterQuestion: "Vì sao các ngưỡng cắt của cây quyết định thường có đuôi .5 (như 70.5, 80.5)?",
    counterAnswer: "Vì các biến FICO là số nguyên; khi xếp tăng dần các giá trị kề nhau (ví dụ 70 và 71), trung điểm (70 + 71) / 2 luôn cho đúng 70.5 để tách rạch ròi ≤ 70 và > 70.",
  },
  {
    num: "04",
    shortTitle: "WoE, IV & Tỉa Suppressors",
    title: "Phần 04: Biến đổi WoE/IV & Loại 3 Biến Ngược Dấu (Suppressors)",
    plain30s:
      "Mỗi giỏ được đổi thành một con số WoE đo độ chênh lệch giữa tỷ trọng khách xấu và khách tốt trong giỏ đó. Từ 22 biến ban đầu, lọc những biến có sức mạnh đơn biến IV ≥ 0.02 và loại đa cộng tuyến |corr| ≤ 0.75, rồi tỉa tiếp 3 biến bị đảo dấu hệ số (suppressors) khi lắp vào Hồi quy Logistic, chốt lại đúng 13 biến sạch.",
    formulaLatex: String.raw`\mathrm{WoE}_b = \ln\!\left(\frac{p_{\text{bad},b}}{p_{\text{good},b}}\right), \qquad \mathrm{IV} = \sum_{b}\left(p_{\text{bad},b} - p_{\text{good},b}\right)\mathrm{WoE}_b`,
    codeEvidence: "src/credit_scorecard/math_reference.py (woe_iv_reference), src/credit_scorecard/modeling.py (select_features_by_iv_and_corr, ChampionScorecard)",
    counterQuestion: "Repository có hai quy ước dấu WoE khác nhau là gì?",
    counterAnswer: "Quy ước bad_over_good (WoE > 0 là rủi ro hơn, dùng trong math_reference) cho hệ số β > 0; còn good_over_bad (như trong skorecard) cho hệ số β < 0 — giá trị IV và xác suất dự báo cuối cùng là hoàn toàn như nhau.",
  },
  {
    num: "05",
    shortTitle: "6 Models & DeLong",
    title: "Phần 05: So sánh 6 Mô hình & Lý do Chọn Champion Scorecard",
    plain30s:
      "Trên Test (n=2,000), Raw L2 LR đạt AUC 0.7959 còn Champion WoE Scorecard đạt 0.7950, XGBoost đạt 0.7933 và LightGBM đạt 0.7921. Kiểm định bắt cặp Paired DeLong cho p > 0.36 (chưa đủ bằng chứng thống kê để bác bỏ H₀: AUC bằng nhau — lưu ý p-value lớn không đồng nghĩa chứng minh bằng nhau tuyệt đối), trong khi Scorecard có mức overfit thấp hơn hẳn GBDT (0.0147 so với 0.0304–0.0419), đơn điệu tuyệt đối và giải thích từng điểm.",
    formulaLatex: String.raw`p_{\text{DeLong}} > 0.36, \qquad \text{Overfit Gap}: 0.0147\;(\text{Scorecard}) \ll 0.0304\text{–}0.0419\;(\text{GBDT})`,
    codeEvidence: "src/credit_scorecard/modeling.py (train_champion_scorecard, tune_and_train_xgboost, tune_and_train_lightgbm)",
    counterQuestion: "Khi bảo vệ trước Hội đồng Rủi ro, nói sao khi sếp hỏi 'Sao không lấy mô hình có AUC cao nhất'?",
    counterAnswer: "Phải đưa 3 bằng chứng song song: Paired DeLong (p = 0.8047 trước Raw L2 LR), Bootstrap CI đều chứa 0, và Overfit Gap + Độ ổn định qua 5×2 CV cho thấy Scorecard ít quá khớp hơn GBDT mà lại sinh bảng điểm cộng tính.",
  },
  {
    num: "06",
    shortTitle: "PDO & Cutoff 640",
    title: "Phần 06: Thang điểm PDO & Tối ưu Lợi nhuận ở Cutoff 640",
    plain30s:
      "Log-odds của mô hình được kéo giãn tuyến tính thành thang điểm nguyên (600 điểm ứng với tỷ lệ Good:Bad = 1:1, tăng thêm 20 điểm liên tục thì tỷ lệ Good:Bad tăng gấp đôi). Bằng cách khóa ngưỡng duyệt Score ≥ 640 (Grade A) trên Validation, kết quả trên Test đảo chiều từ lỗ -$1,650/hồ sơ (nếu duyệt đại trà ở mẫu 50% Bad) sang lãi kỳ vọng +$85.70/hồ sơ và lãi thực tế +$72.15/hồ sơ trên thang điểm nguyên production (hoặc +$85.91 / +$75.75 trên thang PDO liên tục).",
    formulaLatex: String.raw`\text{Score} = 600 - \frac{20}{\ln 2}\cdot \mathrm{logit}(\mathrm{PD}), \qquad \mathrm{Approval}: \mathrm{Score} \ge 640`,
    codeEvidence: "src/skorecard/rescale/rescale.py (ScoreCardPoints, calibrate_to_master_scale), src/credit_scorecard/decisioning.py (select_optimal_cutoff_on_val)",
    counterQuestion: "Khi đưa mô hình từ tập Train cân bằng 50% Bad ra danh mục thật chỉ có 5% Bad, cần hiệu chỉnh gì?",
    counterAnswer: "Áp dụng King-Zeng Prior Shift để dịch chỉnh intercept bằng lượng ln(0.05/0.95) - ln(0.50/0.50) trước khi tính PD thương mại, giúp tỷ lệ duyệt tự điều chỉnh hợp lý theo nền rủi ro thực.",
  },
  {
    num: "07",
    shortTitle: "SHAP, PSI & Non-Basel",
    title: "Phần 07: Giải thích SHAP, Giám sát PSI & Giới hạn Trung thực",
    plain30s:
      "Linear SHAP phân rã chính xác đóng góp từng biến vào log-odds với sai số tái dựng chỉ ~2.22e-16, kèm Reason Codes chỉ ra 3 biến kéo tụt điểm nhiều nhất. Toàn hệ thống vượt qua 5 Quality Gates (AUC, KS, PSI, No-Neg, SHAP), nhưng luôn minh bạch rằng đây là nghiên cứu phi-Basel/IFRS 9.",
    formulaLatex: String.raw`\sigma\!\left(\phi_0 + \sum_{j=1}^{13}\phi_j\right) = \mathrm{PD}\;\;(\text{sai số } \approx 2.22\times 10^{-16})`,
    codeEvidence: "src/credit_scorecard/decisioning.py (audit_fairness_and_segment_parity, run_feature_sensitivity_testing), learning_lab/backend/cache_builder.py",
    counterQuestion: "Những thiếu hụt nào khiến dự án không được phép tuyên bố tuân thủ Basel II/III IRB hay IFRS 9?",
    counterAnswer: "Dữ liệu FICO HELOC thiếu dấu thời gian Out-of-Time (OOT) để kiểm định ổn định qua chu kỳ kinh tế, thiếu lịch sử EAD/LGD thực thu hồi và thiếu biến vĩ mô (lãi suất, thất nghiệp).",
  },
];
interface HandCalcProblem {
  id: string;
  title: string;
  prompt: string;
  formula: string;
  expected: number;
  tolerance: number;
  unit: string;
  steps: string[];
}

const HAND_CALC_PROBLEMS: HandCalcProblem[] = [
  {
    id: "breakeven",
    title: "Bài 1: Tính Break-even PD* (Ngưỡng hòa vốn khoản vay)",
    prompt: "Với EAD = $10,000, LGD = 55% (0.55) và profit_margin_good = 8% (0.08), hãy tính ngưỡng PD* hòa vốn (theo %, vd 12.70).",
    formula: String.raw`\mathrm{PD}^* = \frac{m}{m + \mathrm{LGD}} \times 100\%`,
    expected: 12.7,
    tolerance: 0.25,
    unit: "%",
    steps: [
      "Lãi 1 khách tốt = 0.08 × $10,000 = $800.",
      "Lỗ 1 khách xấu = 0.55 × $10,000 = $5,500.",
      "PD* = 0.08 / (0.08 + 0.55) = 0.08 / 0.63 = 0.12698 ≈ 12.70%.",
    ],
  },
  {
    id: "woe",
    title: "Bài 2: Tính WoE (quy ước bad_over_good)",
    prompt: "Tập Train có 3,000 Bad và 3,000 Good. Một giỏ chứa 600 Bad và 300 Good (smoothing s=0). Tính WoE của giỏ này (làm tròn 3 chữ số thập phân).",
    formula: String.raw`\mathrm{WoE} = \ln\!\left(\frac{b_i / B}{g_i / G}\right)`,
    expected: 0.693,
    tolerance: 0.01,
    unit: "",
    steps: [
      "p_bad = 600 / 3,000 = 0.20; p_good = 300 / 3,000 = 0.10.",
      "Ratio = 0.20 / 0.10 = 2.0.",
      "WoE = ln(2.0) ≈ +0.6931.",
    ],
  },
  {
    id: "pdo",
    title: "Bài 3: Quy đổi PD sang Credit Score (PDO)",
    prompt: "Với PDO = 20, ref_score = 600 tại ref_odds = 1 (Good:Bad = 1:1). Nếu một khách hàng có PD = 11.111% (tức Good:Bad Odds = 8:1), điểm tín dụng là bao nhiêu?",
    formula: String.raw`S = \text{ref\_score} + \frac{\mathrm{PDO}}{\ln 2}\ln\!\left(\frac{1-\mathrm{PD}}{\mathrm{PD}}\right)`,
    expected: 660,
    tolerance: 0.5,
    unit: "pts",
    steps: [
      "Odds(Good:Bad) = (1 - 0.11111) / 0.11111 = 8 = 2^3.",
      "Mỗi lần nhân đôi odds cộng thêm PDO = 20 điểm.",
      "Score = 600 + 3 × 20 = 660 điểm.",
    ],
  },
  {
    id: "prior",
    title: "Bài 4: King-Zeng Prior Shift (50% → 5%)",
    prompt: "Mô hình trên mẫu 50% dự đoán khách A có PD_sample = 50% (logit = 0). Khi chuyển sang danh mục thật có tỷ lệ vỡ nợ nền 5%, PD_prod là bao nhiêu %?",
    formula: String.raw`\mathrm{logit}(\mathrm{PD}_{\text{prod}}) = \mathrm{logit}(\mathrm{PD}_{\text{sample}}) + \ln\frac{0.05}{0.95} - \ln\frac{0.50}{0.50}`,
    expected: 5.0,
    tolerance: 0.2,
    unit: "%",
    steps: [
      "logit(PD_sample) = ln(0.5/0.5) = 0.",
      "Shift = ln(0.05/0.95) - 0 = -2.9444.",
      "PD_prod = sigmoid(-2.9444) = 0.05 = 5.0%.",
    ],
  },
];

const QUIZ_BANK = [
  {
    q: "1. Vì sao trong FICO HELOC phải đặt `invert_target: true` khi nạp dữ liệu?",
    opts: [
      "Vì OpenML #45026 mã hóa RiskPerformance=1 là Good, còn chuẩn Credit Risk cần y=1 là Default/Bad",
      "Vì LightGBM chỉ nhận nhãn âm",
      "Để cân bằng lại dữ liệu 50/50",
      "Để loại bỏ các hàng -9",
    ],
    ans: 0,
    exp: "Kiểm tra trực tiếp từ dữ liệu: với ExternalRiskEstimate >= 80, tỷ lệ y sau đảo thấp hơn hẳn nhóm <= 65 (xem test_load_fico_heloc_target_direction_and_integrity).",
  },
  {
    q: "2. Điều gì xảy ra nếu bỏ qua bước cô lập mã đặc biệt (-9, -8, -7) trong Ablation Study của repo?",
    opts: [
      "Val AUC tăng mạnh",
      "Val AUC giảm mạnh nhất trong tất cả kịch bản (-0.0080, từ 0.7825 xuống 0.7745)",
      "Không ảnh hưởng gì",
      "Số biến chọn được tăng lên 22",
    ],
    ans: 1,
    exp: "Theo kết quả Ablation thực tế ở Notebook 02 Cell 7, bỏ cô lập mã đặc biệt làm tụt Val AUC -0.0080 (lớn hơn cả khi bỏ ExternalRiskEstimate -0.0023).",
  },
  {
    q: "3. Khi chạy Repeated Stratified 5×2 CV trên Champion Scorecard, tại sao ta phải fit lại Bucketing + IV/Corr + Suppressor Pruning bên trong mỗi fold?",
    opts: [
      "Để tránh Post-Selection Inference bias và đo đúng phương sai chọn biến trên dữ liệu chưa thấy",
      "Để chạy lâu hơn",
      "Vì sklearn bắt buộc",
      "Để tạo thêm biến mới",
    ],
    ans: 0,
    exp: "Naive Wald p-value sau khi đã dùng X_train chọn biến & chia giỏ luôn lạc quan giả tạo; Repeated 5×2 CV in-fold chứng minh 11/13 biến ổn định 100% và 0 lần đảo dấu.",
  },
  {
    q: "4. Vì sao `ScoreCardPoints.transform()` được sửa để ném ValueError khi gặp bucket chưa ánh xạ?",
    opts: [
      "Thay vì im lặng trả về NaN rồi sum(skipna=True) làm khách bị tụt điểm oan hoặc lọt duyệt nhầm, hệ thống phải fail loudly",
      "Để bỏ qua các biến mới",
      "Để ép mọi điểm bằng 600",
      "Vì Python 3.13 không có NaN",
    ],
    ans: 0,
    exp: "Trong sản xuất ngân hàng, lỗi im lặng (silent NaN drop) là lỗi P0 nghiêm trọng; fail loudly giúp phát hiện ngay schema/bucket drift.",
  },
];

const INTERVIEW_QA = [
  {
    level: "Cơ bản",
    q: "Giải thích Weight of Evidence (WoE) và Information Value (IV) cho sếp khối Tín dụng không rành toán.",
    a: "WoE đo xem một nhóm khách hàng (vd: dùng 70% hạn mức thẻ) có tỷ lệ vỡ nợ cao hay thấp hơn mặt bằng chung bao nhiêu lần theo thang log. IV là tổng hợp sức mạnh phân biệt Good/Bad của cả biến đó: IV < 0.02 là yếu, 0.1–0.3 trung bình, > 0.3 rất mạnh.",
  },
  {
    level: "Trung bình",
    q: "Tại sao bạn chọn WoE Scorecard (Test AUC 0.7950) làm Champion thay vì Raw L2 LR (0.7959) hay LightGBM (0.7921)?",
    a: "1) Paired DeLong test cho p > 0.36 giữa mọi cặp — chưa đủ bằng chứng bác bỏ H₀: AUC bằng nhau (không diễn giải thành chứng minh tuyệt đối tương đương). 2) Overfit gap của Scorecard chỉ 0.0147 (bằng 1/3 LightGBM 0.0419). 3) Scorecard đảm bảo đơn điệu 100%, VIF max = 4.297, hiệu chuẩn tự nhiên (ECE 0.0182), đạt lợi nhuận thực tế +$72.15/app và kỳ vọng +$85.70/app trên điểm nguyên production (so với +$75.75 / +$85.91 trên điểm PDO liên tục) và giải trình được từng điểm cộng trừ qua Reason Codes.",
  },
  {
    level: "Nâng cao / MRM",
    q: "Nhược điểm của Naive Wald p-value trong statsmodels Logit khi xây Scorecard là gì và bạn xử lý thế nào?",
    a: "Sau khi ta đã dùng X_train để supervised binning, lọc IV/corr và tỉa suppressor, việc tính p-value trên chính X_train mắc lỗi Post-Selection Inference (p-value bị lạc quan quá mức). Trong repo, tôi ghi rõ cảnh báo này và dùng Repeated Stratified 5×2 CV (re-fit toàn bộ pipeline trong từng fold) để chứng minh độ ổn định (Mean AUC 0.8022 ± 0.0129, 0 sign flips).",
  },
  {
    level: "Tình huống Ngân hàng",
    q: "Khách hàng nộp hồ sơ nhưng toàn bộ thông tin Bureau trả về -9 (Thin-file). Mô hình của bạn làm gì?",
    a: "Kiểm toán phân khúc trên Test (n=113) cho thấy mô hình chỉ đạt AUC = 0.5159 (vô nghĩa về xếp hạng) và Approval Rate = 0% ở cutoff 640. Vì vậy ngân hàng không nên ép dùng Bureau Scorecard cho nhóm này mà phải định tuyến sang luồng Alternative Data / Cash-flow / Payroll Underwriting riêng.",
  },
  {
    level: "Bảo vệ Project",
    q: "Dự án này có đạt chuẩn Basel II/III IRB hay IFRS 9 không? Trả lời thế nào để hội đồng đánh giá cao?",
    a: "Trả lời thẳng thắn: KHÔNG. Vì FICO HELOC không có Application Timestamp (không làm OOT, Vintage, Roll-Rate), không có EAD/LGD thực tế và chuỗi vĩ mô (không làm Macro Stress Test ICAAP/CCAR), và không có biến nhân khẩu học. Ngoài ra tập Test đã được quan sát qua các vòng lặp nên được báo cáo trung thực là regression evaluation benchmark.",
  },
];

const CAPSTONE_STEPS = [
  {
    step: "01 · Kiểm tra dữ liệu",
    chapterId: "ch02",
    topic: "Dữ liệu FICO HELOC & mã -9 (567 ERE vs 557 All-22)",
    scenario: "Bạn mở FICO HELOC (10,000 hồ sơ) thấy biến ExternalRiskEstimate có 567 hồ sơ mang giá trị -9 (trong đó 557 hồ sơ có toàn bộ 22 biến bằng -9) và cột RiskPerformance mã hóa 1 = Good.",
    options: [
      "Thay -9 bằng trung bình cột (72) và giữ nguyên nhãn 1 = Good",
      "Đặt invert_target=True (1 = Default/Bad) và cô lập mã -9/-8/-7 thành giỏ đặc biệt riêng",
      "Xóa sạch toàn bộ 557 khách hàng thin-file khỏi tập dữ liệu",
    ],
    ans: 1,
    feedback: "Đúng chuẩn repo (data.py): đảo nhãn về y=1 là Default và cô lập -9/-8/-7 giúp không làm méo thang đo liên tục và giữ nguyên cả 567 hồ sơ ERE=-9 (gồm 557 hồ sơ toàn -9) để kiểm toán thin-file.",
  },
  {
    step: "02 · Chiến lược Binning",
    chapterId: "ch05",
    topic: "Decision Tree Pre-bucketing & CP-SAT Monotonic Merge",
    scenario: "Cây quyết định Stage 1 chia 20 pre-buckets nhưng tỷ lệ Bad Rate tăng giảm zig-zag giữa các nhóm nhỏ.",
    options: [
      "Giữ nguyên 20 giỏ để giữ IV cao nhất",
      "Chuyển sang Equal Width 5 giỏ cố định",
      "Dùng Stage 2 OptimalBucketer (CP-SAT) gộp thành ≤6 giỏ đơn điệu với min_bin_size = 5%",
    ],
    ans: 2,
    feedback: "Chính xác! Hai giai đoạn (DecisionTreeBucketer → OptimalBucketer CP-SAT) đảm bảo Bad Rate đơn điệu 100% và đủ cỡ mẫu mỗi giỏ.",
  },
  {
    step: "03 · Tính WoE & IV",
    chapterId: "ch06",
    topic: "Công thức WoE, mẫu số p_Bad và IV",
    scenario: "Một giỏ trên tập Train (3,000 Bad, 3,000 Good) có 1,242 Bad và 323 Good. Mẫu số đúng của p_Bad là gì?",
    options: [
      "Chia cho tổng giỏ 1,242 + 323 = 1,565",
      "Chia cho Tổng Bad toàn tập Train (3,000, có cộng smoothing/epsilon)",
      "Chia cho tổng 6,000 hồ sơ Train",
    ],
    ans: 1,
    feedback: "Chuẩn! 1,242 / 1,565 là Bad Rate nội bộ P(Bad|Giỏ); còn p_Bad trong WoE là P(Giỏ|Bad) = (1,242 + s)/(3,000 + 2s).",
  },
  {
    step: "04 · Lựa chọn biến",
    chapterId: "ch06",
    topic: "Lọc IV/Correlation & Suppressor Pruning",
    scenario: "Sau khi lọc IV ≥ 0.02 và |corr| ≤ 0.75 còn 16 biến, lắp Logistic Regression thấy 3 biến có hệ số β < 0 (trái chiều rủi ro).",
    options: [
      "Tỉa lặp 3 biến Suppressors để còn 13 biến có hệ số β > 0 đồng nhất với chiều WoE",
      "Giữ cả 16 biến vì Train AUC nhỉnh hơn 0.001",
      "Đổi dấu thủ công 3 hệ số từ âm sang dương",
    ],
    ans: 0,
    feedback: "Đúng! Suppressor Pruning loại 3 biến bị đa cộng tuyến đảo dấu, tránh chuyện bảng điểm thưởng điểm cho hành vi xấu.",
  },
  {
    step: "05 · Huấn luyện mô hình",
    chapterId: "ch07",
    topic: "Huấn luyện LR vs GBDT & Bias-Variance",
    scenario: "LightGBM đạt Train AUC 0.8340 nhưng Val AUC chỉ 0.7791, trong khi WoE Scorecard đạt Train 0.8097 / Val 0.7825.",
    options: [
      "Tăng max_depth của LightGBM lên 12 để kéo Train AUC lên 0.99",
      "Nhận diện LightGBM đang overfit mạnh hơn (gap 0.0419 vs 0.0147) và ưu tiên cấu trúc ít overfit",
      "Đem tập Test gộp vào Train để LightGBM học thêm",
    ],
    ans: 1,
    feedback: "Chính xác! Với chỉ 6,000 mẫu Train bureau, mô hình tuyến tính trên WoE có bias-variance trade-off tối ưu hơn hẳn.",
  },
  {
    step: "06 · Đánh giá & Kiểm định",
    chapterId: "ch08",
    topic: "Benchmark 6 mô hình & Paired DeLong",
    scenario: "Trên Test (n=2,000), Raw L2 LR đạt AUC 0.7959 còn Champion Scorecard đạt 0.7950, Paired DeLong p = 0.8047.",
    options: [
      "Kết luận p = 0.8047 chứng minh hai mô hình bằng nhau tuyệt đối 100%",
      "Chọn Raw L2 LR ngay lập tức vì 0.7959 > 0.7950",
      "Kết luận chưa đủ bằng chứng thống kê để bác bỏ H₀ (AUC bằng nhau) và chọn Scorecard nhờ đơn điệu + ít overfit + giải trình được",
    ],
    ans: 2,
    feedback: "Xuất sắc! Không diễn giải p-value lớn thành 'chứng minh tương đương tuyệt đối', đồng thời dựa trên tiêu chí toàn diện của ngân hàng.",
  },
  {
    step: "07 · Xây dựng Bảng điểm PDO",
    chapterId: "ch09",
    topic: "Thang điểm PDO Scaling",
    scenario: "Với PDO = 20, ref_score = 600 tại Odds 1:1. Một khách hàng tăng từ 620 lên 660 điểm nghĩa là gì?",
    options: [
      "Tỷ lệ Good:Bad Odds tăng gấp 4 lần (2² vì tăng 2 lần PDO = 40 điểm)",
      "Xác suất vỡ nợ giảm đúng 40%",
      "Lợi nhuận tăng gấp 2 lần",
    ],
    ans: 0,
    feedback: "Chuẩn xác! Cứ mỗi +20 điểm thì Odds(Good:Bad) nhân đôi; +40 điểm nhân 4 lần.",
  },
  {
    step: "08 · Lựa chọn Cutoff",
    chapterId: "ch10",
    topic: "Khóa Cutoff trên Validation & Risk Grade vs Cutoff",
    scenario: "Bạn muốn chọn ngưỡng điểm duyệt tối đa hóa Expected Profit với EAD=$10,000, LGD=45%, Margin=12%.",
    options: [
      "Tìm cutoff tối ưu trên Test Set để con số báo cáo đẹp nhất",
      "Tìm cutoff tối ưu trên Validation (Score ≥ 640), khóa cố định rồi mới đánh giá trên Test",
      "Dùng thẳng mốc bắt đầu Grade B (610) và coi như trùng với cutoff kinh tế",
    ],
    ans: 1,
    feedback: "Chọn ngưỡng trên Validation để giữ Test độc lập. Grade B (610–639) được duyệt theo hạng, nhưng chưa đạt ngưỡng kinh tế 640 điểm.",
  },
  {
    step: "09 · Giải thích quyết định (XAI)",
    chapterId: "ch11",
    topic: "Linear SHAP, Reason Codes & Giới hạn Nhân quả",
    scenario: "Khách bị từ chối ở 588 điểm với SHAP của ExternalRiskEstimate = +0.42 (log-odds). Bạn giải thích thế nào?",
    options: [
      "SHAP chứng minh điểm bureau thấp là nguyên nhân trực tiếp gây ra vỡ nợ",
      "Biến ExternalRiskEstimate đóng góp +0.42 vào log-odds dự đoán vỡ nợ (hụt nhiều điểm so với giỏ tối ưu), là Reason Code hàng đầu",
      "Khách bị từ chối vì nhãn y_true = 1",
    ],
    ans: 1,
    feedback: "Chính xác! SHAP đo đóng góp vào dự đoán trên thang log-odds và không tự chứng minh quan hệ nhân quả; không bao giờ dùng y_true để chấm điểm.",
  },
  {
    step: "10 · Giám sát Danh mục",
    chapterId: "ch12",
    topic: "Giám sát PSI & Feature Sensitivity",
    scenario: "Sau 6 tháng vận hành, Score PSI so với tập chuẩn tăng từ 0.01 lên 0.28.",
    options: [
      "Bỏ qua vì PSI < 0.5 vẫn ổn",
      "Kích hoạt cảnh báo Drift (PSI ≥ 0.25), kiểm tra Feature PSI, tỷ lệ thin-file và xem xét hiệu chuẩn / tái huấn luyện",
      "Đổi thang điểm PDO để ép PSI giảm xuống",
    ],
    ans: 1,
    feedback: "Đúng chuẩn monitoring.py! PSI ≥ 0.25 là ngưỡng Drift nghiêm trọng cần điều tra nguồn gốc dịch chuyển quần thể.",
  },
  {
    step: "11 · Bảo vệ trước Hội đồng Rủi ro",
    chapterId: "ch12",
    topic: "Quản trị Rủi ro Mô hình & Giới hạn Non-Basel/IFRS 9",
    scenario: "Hội đồng hỏi: 'Dự án FICO HELOC này đã sẵn sàng nộp xin phê duyệt chuẩn Basel II/III IRB và IFRS 9 chưa?'",
    options: [
      "Đã sẵn sàng 100% vì vượt qua cả 5 Quality Gates",
      "Chưa — phải báo cáo trung thực thiếu OOT timestamp, thiếu EAD/LGD thực quan sát và thiếu chuỗi kinh tế vĩ mô nên chỉ là research benchmark",
      "Chỉ cần thêm 1 cột ngày giả lập là đạt chuẩn Basel",
    ],
    ans: 1,
    feedback: "Hoàn hảo! Tính trung thực về giới hạn dữ liệu là tiêu chuẩn quan trọng nhất của Model Risk Management.",
  },
];

const FIND_MISTAKE_CASES = [
  {
    id: "m1",
    chapterId: "ch03",
    topic: "Chống rò rỉ dữ liệu (Data Leakage)",
    title: "Lỗi 1 · Data Leakage từ WOEEncoder",
    flawedProcess: "Đoạn code chạy `WOEEncoder().fit_transform(X_all, y_all)` trên cả 10,000 hồ sơ rồi mới gọi `train_test_split` 60/20/20.",
    question: "Lỗi cốt lõi nằm ở đâu và hậu quả gì xảy ra?",
    options: [
      "Không có lỗi vì WOEEncoder chỉ tính trung bình",
      "Rò rỉ nhãn y của tập Test vào đặc trưng WoE → Test AUC lạc quan giả tạo và sụt mạnh ngoài thực tế",
      "Chỉ làm chậm tốc độ chạy",
    ],
    ans: 1,
    explanation: "WOEEncoder dùng trực tiếp nhãn vỡ nợ y để tính tỷ trọng Bad/Good. Phải chia Train/Val/Test trước rồi chỉ .fit() trên Train.",
  },
  {
    id: "m2",
    chapterId: "ch06",
    topic: "Mẫu số p_Bad / p_Good trong WoE",
    title: "Lỗi 2 · Nhầm mẫu số Bad Rate với p_Bad",
    flawedProcess: "Một thực tập sinh tính WoE cho giỏ có 40 Bad, 20 Good (tổng Train: 50 Bad, 50 Good) bằng cách lấy `p_bad = 40/60 = 0.667` và `p_good = 20/60 = 0.333`.",
    question: "Bạn chỉ ra lỗi sai nào?",
    options: [
      "Đó là Bad Rate P(Bad|Giỏ) và Good Rate P(Good|Giỏ), không phải tỷ trọng phân phối P(Giỏ|Bad)=40/50 và P(Giỏ|Good)=20/50",
      "Phải dùng log cơ số 10 thay vì ln",
      "Kết quả WoE vẫn y hệt chỉ trừ IV sai",
    ],
    ans: 0,
    explanation: "Dùng mẫu số của giỏ (60) thay vì mẫu số toàn lớp Bad (50) và Good (50) làm sai hoàn toàn cả WoE (khi prior ≠ 50%) lẫn IV!",
  },
  {
    id: "m3",
    chapterId: "ch06",
    topic: "Quy ước dấu WoE và tính bất biến IV",
    title: "Lỗi 3 · Đảo dấu WoE nhưng quên đảo hiệu IV",
    flawedProcess: "Đổi công thức sang `WoE = ln(p_good / p_bad)` (quy ước skorecard) nhưng vẫn giữ `IV_i = (p_bad - p_good) × WoE` → nhận được IV = -0.957!",
    question: "Cách sửa chính xác là gì?",
    options: [
      "Lấy trị tuyệt đối từng giỏ và giữ nguyên dấu âm ở tổng",
      "Đảo thứ tự hiệu tương ứng thành (p_good - p_bad) × ln(p_good / p_bad) để hai thừa số luôn cùng dấu và IV ≥ 0",
      "Loại bỏ biến đó vì IV âm",
    ],
    ans: 1,
    explanation: "Information Value là khoảng cách Jeffreys đối xứng giữa 2 phân phối nên luôn ≥ 0; hiệu (p_g - p_b) phải khớp với tử/mẫu của ln(p_g / p_b).",
  },
  {
    id: "m4",
    chapterId: "ch10",
    topic: "Khóa Cutoff trên Validation thay vì Test",
    title: "Lỗi 4 · Tối ưu Cutoff trực tiếp trên Test Set",
    flawedProcess: "Quét 40 ngưỡng điểm từ 540 đến 700 trên Test Set (n=2,000), chọn ngưỡng đạt lợi nhuận cao nhất rồi báo cáo đó là hiệu quả triển khai.",
    question: "Sai phạm phương pháp luận ở đây là gì?",
    options: [
      "Tối ưu tham số quyết định trên Test làm biến tập Test thành tập Validation (selection bias / overfitting ngưỡng)",
      "Không có vấn đề gì vì cutoff chỉ là 1 con số",
      "Chỉ sai khi dùng LightGBM",
    ],
    ans: 0,
    explanation: "Cutoff là một siêu tham số chính sách: phải tìm trên Validation (Score ≥ 640), khóa cứng rồi mới đánh giá một lần trên Test.",
  },
  {
    id: "m5",
    chapterId: "ch11",
    topic: "Diễn giải DeLong p-value và SHAP không nhân quả",
    title: "Lỗi 5 · Diễn giải sai DeLong p-value và SHAP",
    flawedProcess: "Báo cáo viết: 'DeLong p = 0.80 chứng minh Champion và Raw LR tương đương tuyệt đối; biểu đồ SHAP chứng minh giảm tỷ lệ sử dụng thẻ sẽ giảm vỡ nợ 15%.'",
    question: "Có bao nhiêu lỗi diễn giải khoa học trong câu trên?",
    options: [
      "0 lỗi — cả hai kết luận đều đúng chuẩn",
      "2 lỗi: p > 0.05 chỉ là chưa đủ bằng chứng bác bỏ H₀ (không chứng minh bằng nhau), và SHAP chỉ là đóng góp dự đoán (không tự chứng minh nhân quả)",
      "Chỉ sai vế SHAP, vế DeLong đúng",
    ],
    ans: 1,
    explanation: "Cả hai đều là ngụy biện thống kê kinh điển trong phỏng vấn Data Scientist ngân hàng!",
  },
];

const ASSESSMENT_STORAGE_KEY = "cr_learning_lab_ch13_assessment_v1";

interface PersistedAssessment {
  attempts: number;
  calcAnswers: Record<string, string>;
  calcChecked: Record<string, boolean>;
  quizAnswers: Record<number, number>;
  capstoneAnswers: Record<number, number>;
  mistakeAnswers: Record<string, number>;
}

function loadAssessment(): PersistedAssessment {
  try {
    const raw = localStorage.getItem(ASSESSMENT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        attempts: Number(parsed.attempts ?? 0),
        calcAnswers: parsed.calcAnswers ?? {},
        calcChecked: parsed.calcChecked ?? {},
        quizAnswers: parsed.quizAnswers ?? {},
        capstoneAnswers: parsed.capstoneAnswers ?? {},
        mistakeAnswers: parsed.mistakeAnswers ?? {},
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    attempts: 0,
    calcAnswers: {},
    calcChecked: {},
    quizAnswers: {},
    capstoneAnswers: {},
    mistakeAnswers: {},
  };
}

export default function Ch13InterviewPrep({ onNavigate }: { onNavigate?: (chapterId: string) => void }) {
  const initial = useMemo(() => loadAssessment(), []);
  const [activeTab, setActiveTab] = useState<"capstone" | "mistakes" | "handcalc" | "teachback" | "interview">("capstone");
  const [activeCapstoneIdx, setActiveCapstoneIdx] = useState(0);
  const [attempts, setAttempts] = useState<number>(initial.attempts);
  const [calcAnswers, setCalcAnswers] = useState<Record<string, string>>(initial.calcAnswers);
  const [calcChecked, setCalcChecked] = useState<Record<string, boolean>>(initial.calcChecked);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>(initial.quizAnswers);
  const [capstoneAnswers, setCapstoneAnswers] = useState<Record<number, number>>(initial.capstoneAnswers);
  const [mistakeAnswers, setMistakeAnswers] = useState<Record<string, number>>(initial.mistakeAnswers);
  const [levelFilter, setLevelFilter] = useState("ALL");
  const [teachIdx, setTeachIdx] = useState(0);

  useEffect(() => {
    try {
      const payload: PersistedAssessment = {
        attempts,
        calcAnswers,
        calcChecked,
        quizAnswers,
        capstoneAnswers,
        mistakeAnswers,
      };
      localStorage.setItem(ASSESSMENT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [attempts, calcAnswers, calcChecked, quizAnswers, capstoneAnswers, mistakeAnswers]);

  const filteredQa = levelFilter === "ALL" ? INTERVIEW_QA : INTERVIEW_QA.filter((item) => item.level === levelFilter);
  const quizScore = QUIZ_BANK.reduce((acc, q, idx) => acc + (quizAnswers[idx] === q.ans ? 1 : 0), 0);
  const capstoneScore = CAPSTONE_STEPS.reduce((acc, s, idx) => acc + (capstoneAnswers[idx] === s.ans ? 1 : 0), 0);
  const mistakeScore = FIND_MISTAKE_CASES.reduce((acc, m) => acc + (mistakeAnswers[m.id] === m.ans ? 1 : 0), 0);
  const calcScore = HAND_CALC_PROBLEMS.reduce((acc, p) => {
    const val = Number(calcAnswers[p.id]);
    const ok = calcChecked[p.id] && Number.isFinite(val) && Math.abs(val - p.expected) <= p.tolerance;
    return acc + (ok ? 1 : 0);
  }, 0);

  const totalItems = CAPSTONE_STEPS.length + FIND_MISTAKE_CASES.length + HAND_CALC_PROBLEMS.length + QUIZ_BANK.length;
  const totalCorrect = capstoneScore + mistakeScore + calcScore + quizScore;
  const totalAnswered =
    Object.keys(capstoneAnswers).length +
    Object.keys(mistakeAnswers).length +
    Object.values(calcChecked).filter(Boolean).length +
    Object.keys(quizAnswers).length;
  const completionPct = Math.round((totalAnswered / totalItems) * 100);
  const compositePct = Math.round((totalCorrect / totalItems) * 100);

  const masteryLevel =
    totalAnswered === 0
      ? "Chưa bắt đầu"
      : compositePct >= 85 && completionPct >= 80
        ? "Sẵn sàng Phỏng vấn DS Ngân hàng"
        : compositePct >= 60
          ? "Nắm vững nền tảng — Cần ôn thêm điểm yếu"
          : "Đang luyện tập";

  const wrongTopics = useMemo(() => {
    const list: { label: string; topic: string; chapterId: string }[] = [];
    CAPSTONE_STEPS.forEach((s, idx) => {
      if (capstoneAnswers[idx] !== undefined && capstoneAnswers[idx] !== s.ans) {
        list.push({ label: `Capstone ${s.step}`, topic: s.topic, chapterId: s.chapterId });
      }
    });
    FIND_MISTAKE_CASES.forEach((m) => {
      if (mistakeAnswers[m.id] !== undefined && mistakeAnswers[m.id] !== m.ans) {
        list.push({ label: m.title, topic: m.topic, chapterId: m.chapterId });
      }
    });
    const calcChapters: Record<string, { ch: string; topic: string }> = {
      breakeven: { ch: "ch10", topic: "Tính Break-even PD* & Kinh tế học" },
      woe: { ch: "ch06", topic: "Tính tay WoE & IV" },
      pdo: { ch: "ch09", topic: "Quy đổi PDO Credit Score" },
      prior: { ch: "ch10", topic: "King-Zeng Prior Shift" },
    };
    HAND_CALC_PROBLEMS.forEach((p) => {
      if (calcChecked[p.id]) {
        const val = Number(calcAnswers[p.id]);
        if (!Number.isFinite(val) || Math.abs(val - p.expected) > p.tolerance) {
          const meta = calcChapters[p.id] ?? { ch: "ch04", topic: p.title };
          list.push({ label: p.title, topic: meta.topic, chapterId: meta.ch });
        }
      }
    });
    const quizChapters = ["ch02", "ch05", "ch08", "ch09"];
    QUIZ_BANK.forEach((q, idx) => {
      if (quizAnswers[idx] !== undefined && quizAnswers[idx] !== q.ans) {
        list.push({ label: `Quiz #${idx + 1}`, topic: q.q.slice(0, 65), chapterId: quizChapters[idx] ?? "ch01" });
      }
    });
    return list;
  }, [capstoneAnswers, mistakeAnswers, calcChecked, calcAnswers, quizAnswers]);

  const resetAssessment = () => {
    setAttempts(0);
    setCalcAnswers({});
    setCalcChecked({});
    setQuizAnswers({});
    setCapstoneAnswers({});
    setMistakeAnswers({});
    try {
      localStorage.removeItem(ASSESSMENT_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const activeTeach = TEACH_BACK_PARTS[teachIdx] ?? TEACH_BACK_PARTS[0];

  return (
    <div className="space-y-8">
      <ChapterLearningHeader
        chapterId="ch13"
        objective="Kiểm tra toàn diện kiến thức qua lộ trình 5 chặng có lưu tiến độ: (1) Capstone 11 bước theo từng bước, (2) Phát hiện 5 lỗi kinh điển, (3) Tính tay công thức ngân hàng, (4) Bản đồ Teach-Back 7 phần, và (5) Quiz & Phỏng vấn DS Ngân hàng."
        dataContext="Tự động lưu số lần thử, đáp án, chủ đề sai, gợi ý quay lại chương gốc và điểm tổng hợp vào trình duyệt"
        source="real_experiment"
        firstSectionId="ch13-assessment-nav"
        sections={[
          { id: "ch13-assessment-nav", label: "Bảng tổng hợp & 5 chặng" },
          { id: "ch13-capstone", label: "1. Capstone 11 bước" },
          { id: "ch13-mistakes", label: "2. Find the Mistake" },
          { id: "ch13-handcalc", label: "3. Tính tay" },
          { id: "ch13-teachback", label: "4. Teach-Back & 5. Phỏng vấn" },
        ]}
      />

      {/* Persistent Assessment Dashboard + 5-Stage Progressive Tabs */}
      <SectionCard
        id="ch13-assessment-nav"
        title="Lộ trình Kiểm tra Cuối khóa (5 Chặng · Tự động Lưu Kết quả)"
        subtitle="Hoàn thành từng chặng để mở phản hồi chi tiết và gợi ý ôn lại đúng chương nếu trả lời sai"
        source="real_experiment"
        actions={
          <button
            type="button"
            onClick={resetAssessment}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Làm lại từ đầu
          </button>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiTile label="Điểm tổng hợp" value={`${totalCorrect} / ${totalItems} (${compositePct}%)`} tone={compositePct >= 80 ? "good" : "accent"} />
            <KpiTile label="Mức độ hoàn thành" value={`${completionPct}%`} hint={`${totalAnswered}/${totalItems} câu đã làm`} />
            <KpiTile label="Số lần thử" value={attempts} hint="Lưu tự động trong localStorage" />
            <KpiTile label="Xếp loại" value={masteryLevel} tone={wrongTopics.length === 0 && totalAnswered > 0 ? "good" : "warn"} />
          </div>

          {wrongTopics.length > 0 && (
            <div className="rounded-xl border border-rose-200/80 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/25 p-3.5 text-xs space-y-2">
              <div className="font-semibold text-rose-800 dark:text-rose-300">
                Chủ đề cần ôn lại ({wrongTopics.length} mục trả lời chưa chính xác):
              </div>
              <div className="flex flex-wrap gap-2">
                {wrongTopics.map((wt, i) => (
                  <div
                    key={`${wt.label}-${i}`}
                    className="inline-flex items-center gap-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-950 px-2.5 py-1"
                  >
                    <span className="font-medium text-slate-700 dark:text-slate-200">{wt.label}: {wt.topic}</span>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate(wt.chapterId)}
                        className="font-semibold text-[#0f4c81] dark:text-sky-300 underline"
                      >
                        Ôn lại {wt.chapterId.toUpperCase()} →
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1" role="tablist" aria-label="5 chặng kiểm tra cuối khóa">
            {[
              { id: "capstone", label: `1. Capstone (${capstoneScore}/${CAPSTONE_STEPS.length})` },
              { id: "mistakes", label: `2. Find the Mistake (${mistakeScore}/${FIND_MISTAKE_CASES.length})` },
              { id: "handcalc", label: `3. Tính tay (${calcScore}/${HAND_CALC_PROBLEMS.length})` },
              { id: "teachback", label: "4. Teach-Back (7 phần)" },
              { id: "interview", label: `5. Phỏng vấn & Quiz (${quizScore}/${QUIZ_BANK.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => setActiveTab(t.id as typeof activeTab)}
                className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                  activeTab === t.id
                    ? "border-[#0f4c81] dark:border-sky-400 bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </SectionCard>

      {/* 1. Interactive 11-Step Credit Risk Capstone (Progressive Stepper + Accordion) */}
      {activeTab === "capstone" && (
      <SectionCard
        id="ch13-capstone"
        title={`Chặng 1 · Thử thách Capstone 11 Bước (${capstoneScore}/${CAPSTONE_STEPS.length} đúng)`}
        subtitle="Đi từng bước theo thanh Stepper (mở gọn 1 bước đang làm để tránh quá tải; vẫn có thể nhấp bất kỳ bước nào để nhảy nhanh)"
        source="real_experiment"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {CAPSTONE_STEPS.map((item, idx) => {
                const picked = capstoneAnswers[idx];
                const isActive = idx === activeCapstoneIdx;
                const badgeCls =
                  picked === undefined
                    ? isActive
                      ? "bg-[#0f4c81] text-white border-[#0f4c81]"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    : picked === item.ans
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-rose-600 text-white border-rose-600";
                return (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => setActiveCapstoneIdx(idx)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-mono font-semibold transition ${badgeCls}`}
                  >
                    {String(idx + 1).padStart(2, "0")}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-1.5 text-xs">
              <button
                type="button"
                disabled={activeCapstoneIdx === 0}
                onClick={() => setActiveCapstoneIdx((v) => Math.max(0, v - 1))}
                className="rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1 disabled:opacity-35"
              >
                ← Bước trước
              </button>
              <button
                type="button"
                disabled={activeCapstoneIdx === CAPSTONE_STEPS.length - 1}
                onClick={() => setActiveCapstoneIdx((v) => Math.min(CAPSTONE_STEPS.length - 1, v + 1))}
                className="rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1 disabled:opacity-35"
              >
                Bước tiếp →
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
          {CAPSTONE_STEPS.map((item, idx) => {
            const picked = capstoneAnswers[idx];
            const isOpen = idx === activeCapstoneIdx;
            return (
              <details
                key={item.step}
                open={isOpen}
                className={`rounded-xl border p-4 transition ${
                  isOpen
                    ? "border-[#0f4c81]/60 dark:border-sky-500/60 bg-slate-50/70 dark:bg-slate-900/55"
                    : "border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950/50"
                }`}
              >
                <summary
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveCapstoneIdx(idx);
                  }}
                  className="cursor-pointer list-none flex items-center justify-between gap-2"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0f4c81] dark:text-sky-400">
                    <Award className="h-3.5 w-3.5" />
                    {item.step}
                  </span>
                  <span className="text-[11px] font-semibold">
                    {picked !== undefined ? (
                      <span className={picked === item.ans ? "text-emerald-600" : "text-rose-600"}>
                        {picked === item.ans ? "✓ Chính xác" : "✕ Xem lại"}
                      </span>
                    ) : (
                      <span className="text-slate-400">{isOpen ? "Đang mở" : "Nhấp để mở"}</span>
                    )}
                  </span>
                </summary>
                <div className="mt-3 space-y-2.5">
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{item.scenario}</p>
                  <div className="space-y-1.5">
                    {item.options.map((opt, oi) => {
                      let cls = "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-[#0f4c81]";
                      if (picked !== undefined) {
                        if (oi === item.ans) cls = "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 font-medium";
                        else if (picked === oi) cls = "border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200";
                      }
                      return (
                        <button
                          key={oi}
                          type="button"
                          onClick={() => {
                            setActiveCapstoneIdx(idx);
                            setAttempts((a) => a + 1);
                            setCapstoneAnswers((prev) => ({ ...prev, [idx]: oi }));
                          }}
                          className={`w-full text-left rounded-lg border px-3 py-2 text-xs transition ${cls}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {picked !== undefined && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 text-[11.5px] text-slate-600 dark:text-slate-300">
                      <span>{item.feedback}</span>
                      {picked !== item.ans && onNavigate && (
                        <button
                          type="button"
                          onClick={() => onNavigate(item.chapterId)}
                          className="shrink-0 font-semibold text-[#0f4c81] dark:text-sky-300 underline"
                        >
                          Ôn lại {item.chapterId.toUpperCase()} →
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </details>
            );
          })}
          </div>
        </div>
      </SectionCard>
      )}

      {/* 2. Find the Mistake Interactive Challenge */}
      {activeTab === "mistakes" && (
      <SectionCard
        id="ch13-mistakes"
        title={`Chặng 2 · Phát hiện Lỗi Kinh điển — Find the Mistake (${mistakeScore}/${FIND_MISTAKE_CASES.length} phát hiện đúng)`}
        subtitle="Đọc quy trình có lỗi ẩn (Data Leakage, nhầm mẫu số, đảo dấu WoE, tối ưu trên Test, diễn giải sai p-value/SHAP) và chỉ ra hậu quả thực sự"
        source="toy_demo"
      >
        <div className="space-y-3">
          {FIND_MISTAKE_CASES.map((m) => {
            const picked = mistakeAnswers[m.id];
            return (
              <div key={m.id} className="rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/20 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{m.title}</span>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 text-xs text-slate-700 dark:text-slate-200">
                  <strong>Quy trình đang gặp lỗi:</strong> {m.flawedProcess}
                </div>
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">{m.question}</div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {m.options.map((opt, oi) => {
                    let cls = "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-[#0f4c81]";
                    if (picked !== undefined) {
                      if (oi === m.ans) cls = "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 font-medium";
                      else if (picked === oi) cls = "border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200";
                    }
                    return (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => {
                          setAttempts((a) => a + 1);
                          setMistakeAnswers((prev) => ({ ...prev, [m.id]: oi }));
                        }}
                        className={`text-left rounded-lg border px-3 py-2 text-xs transition ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {picked !== undefined && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-950 border border-emerald-200 dark:border-emerald-900 p-2.5 text-xs text-slate-700 dark:text-slate-200">
                    <span><strong>Giải thích:</strong> {m.explanation}</span>
                    {picked !== m.ans && onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate(m.chapterId)}
                        className="shrink-0 font-semibold text-[#0f4c81] dark:text-sky-300 underline"
                      >
                        Ôn lại {m.chapterId.toUpperCase()} →
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </SectionCard>
      )}
      {activeTab === "teachback" && (
      <SectionCard
        id="ch13-teachback"
        title="Chặng 4 · Bản đồ Giảng dạy Toàn bộ Repository (Teach-Back Blueprint 7 Phần)"
        subtitle="Chuẩn hóa cách giải thích mạch lạc từ bài toán cho vay, cách cắt cây/gộp CP-SAT đến bảo vệ mô hình để bạn có thể tự giảng lại toàn bộ dự án cho người khác"
        source="real_experiment"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {TEACH_BACK_PARTS.map((part, idx) => {
              const active = idx === teachIdx;
              return (
                <button
                  key={part.num}
                  type="button"
                  onClick={() => setTeachIdx(idx)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border-[#0f4c81] dark:border-sky-400 bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950 font-semibold"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-300"
                  }`}
                >
                  <span className="font-mono mr-1.5">{part.num}</span>
                  {part.shortTitle}
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{activeTeach.title}</h3>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={teachIdx === 0}
                  onClick={() => setTeachIdx((v) => Math.max(0, v - 1))}
                  className="rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs disabled:opacity-35 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  ← Phần trước
                </button>
                <button
                  type="button"
                  disabled={teachIdx === TEACH_BACK_PARTS.length - 1}
                  onClick={() => setTeachIdx((v) => Math.min(TEACH_BACK_PARTS.length - 1, v + 1))}
                  className="rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs disabled:opacity-35 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Phần tiếp →
                </button>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2 text-xs leading-relaxed">
              <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 p-3.5 space-y-1.5">
                <div className="font-semibold text-[#0f4c81] dark:text-sky-300">1. Giải thích đời thường (30 giây)</div>
                <p className="text-slate-700 dark:text-slate-200 text-[13px]">{activeTeach.plain30s}</p>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 p-3.5 space-y-1.5">
                <div className="font-semibold text-[#0f4c81] dark:text-sky-300">2. Cách tính &amp; Công thức cốt lõi</div>
                <KaTeXFormula latex={activeTeach.formulaLatex} block />
              </div>

              <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 p-3.5 space-y-1.5">
                <div className="font-semibold text-[#0f4c81] dark:text-sky-300">3. File code &amp; Bằng chứng thực tế trong repo</div>
                <p className="font-mono text-[11.5px] text-slate-700 dark:text-slate-300 break-words">{activeTeach.codeEvidence}</p>
              </div>

              <div className="rounded-lg border border-emerald-200/80 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/30 p-3.5 space-y-1.5">
                <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                  4. Câu hỏi hay bị hỏi ngược: &ldquo;{activeTeach.counterQuestion}&rdquo;
                </div>
                <p className="text-slate-700 dark:text-slate-200">{activeTeach.counterAnswer}</p>
              </div>
            </div>
          </div>
        </div>
      </SectionCard>
      )}

      {activeTab === "handcalc" && (
      <SectionCard
        id="ch13-handcalc"
        title={`Chặng 3 · Luyện Tính tay Bước-theo-Bước (${calcScore}/${HAND_CALC_PROBLEMS.length} bài đúng)`}
        subtitle="Tự tính ra nháp, nhập kết quả và bấm Kiểm tra để đối chiếu từng bước giải"
        source="toy_demo"
      >
        <div className="grid gap-4 lg:grid-cols-2">
          {HAND_CALC_PROBLEMS.map((p) => {
            const val = Number(calcAnswers[p.id]);
            const checked = calcChecked[p.id];
            const ok = checked && Number.isFinite(val) && Math.abs(val - p.expected) <= p.tolerance;

            return (
              <div key={p.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 bg-slate-50/50 dark:bg-slate-900/50">
                <div className="text-xs font-bold text-blue-700 dark:text-blue-400">{p.title}</div>
                <p className="text-xs text-slate-700 dark:text-slate-300">{p.prompt}</p>
                <div className="rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-2.5 py-1">
                  <KaTeXFormula latex={p.formula} block />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="any"
                    placeholder={`Nhập số ${p.unit}`}
                    value={calcAnswers[p.id] ?? ""}
                    onChange={(e) => setCalcAnswers((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    className="w-36 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setAttempts((a) => a + 1);
                      setCalcChecked((prev) => ({ ...prev, [p.id]: true }));
                    }}
                    className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 text-xs font-semibold"
                  >
                    Kiểm tra
                  </button>
                  {checked && (
                    <span className={`inline-flex items-center gap-1 text-xs font-mono font-semibold ${ok ? "text-emerald-600" : "text-rose-600"}`}>
                      {ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                      {ok ? "Chính xác!" : `Đáp án: ${p.expected}${p.unit}`}
                    </span>
                  )}
                </div>
                {checked && (
                  <ol className="list-decimal pl-5 text-[11px] font-mono text-slate-600 dark:text-slate-400 space-y-0.5 pt-1">
                    {p.steps.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                )}
              </div>
            );
          })}
        </div>
      </SectionCard>
      )}

      {activeTab === "interview" && (
      <>
      <SectionCard
        id="ch13-quiz"
        title={`Chặng 5A · Quiz Tương tác Tổng hợp (${quizScore} / ${QUIZ_BANK.length} câu đúng)`}
        source="real_experiment"
      >
        <div className="space-y-4">
          {QUIZ_BANK.map((q, qi) => {
            const picked = quizAnswers[qi];
            return (
              <div key={qi} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                <div className="text-xs font-semibold flex items-start gap-2">
                  <HelpCircle className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                  <span>{q.q}</span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {q.opts.map((opt, oi) => {
                    let cls = "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800";
                    if (picked !== undefined) {
                      if (oi === q.ans) cls = "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200";
                      else if (picked === oi) cls = "border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200";
                    }
                    return (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => {
                          setAttempts((a) => a + 1);
                          setQuizAnswers((prev) => ({ ...prev, [qi]: oi }));
                        }}
                        className={`text-left rounded-lg border px-3 py-2 text-xs transition ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {picked !== undefined && (
                  <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded p-2.5">
                    <strong>Giải thích:</strong> {q.exp}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard
        id="ch13-qa"
        title="Chặng 5B · Ngân hàng Phỏng vấn Data Scientist / AI Engineer Ngân hàng & Bảo vệ Project"
        source="real_experiment"
        actions={
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs"
          >
            <option value="ALL">Tất cả cấp độ</option>
            <option value="Cơ bản">Cơ bản</option>
            <option value="Trung bình">Trung bình</option>
            <option value="Nâng cao / MRM">Nâng cao / MRM</option>
            <option value="Tình huống Ngân hàng">Tình huống Ngân hàng</option>
            <option value="Bảo vệ Project">Bảo vệ Project</option>
          </select>
        }
      >
        <div className="space-y-3">
          {filteredQa.map((item, idx) => (
            <details key={idx} open className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
              <summary className="cursor-pointer text-xs font-semibold flex items-center justify-between gap-2">
                <span>{item.q}</span>
                <span className="shrink-0 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 px-2 py-0.5 text-[10px] font-mono">
                  {item.level}
                </span>
              </summary>
              <p className="mt-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{item.a}</p>
            </details>
          ))}
        </div>
      </SectionCard>
      </>
      )}

      <ChapterSummaryCard
        takeaways={[
          "Phân biệt rạch ròi 567 hồ sơ ExternalRiskEstimate = -9 và 557 hồ sơ toàn bộ 22 biến = -9 trên tập FICO HELOC (10,000 hồ sơ).",
          "Thống nhất toàn diện con số kinh tế trên điểm nguyên production: Score ≥ 640 duyệt 353/2,000 (17.65%), Expected Profit +$85.70/app, Realized Profit +$72.15/app, EL/Approved $564.04 (so với +$85.91 / +$75.75 / $569.50 trên PDO liên tục).",
          "Luôn bảo vệ dự án trung thực trước Hội đồng Rủi ro: vượt 5 Quality Gates nhưng không tuyên bố Basel IRB / IFRS 9 do thiếu OOT timestamp, EAD/LGD thực và chuỗi vĩ mô.",
        ]}
        provenanceNote="Kết quả 5 chặng được lưu bền vững trong trình duyệt và liên kết ngược trực tiếp về từng chương tương ứng khi phát hiện chủ đề trả lời sai."
        tryYourself="Hoàn thành đủ 24 câu hỏi xuyên suốt 4 chặng chấm điểm (11 Capstone + 5 Find the Mistake + 4 Tính tay + 4 Quiz) để đạt mốc 'Sẵn sàng Phỏng vấn DS Ngân hàng'."
        teachBack="Nếu chỉ có 2 phút trình bày dự án trước hội đồng phỏng vấn: Tôi xây dựng trọn bộ Credit Risk Scorecard trên 10,000 hồ sơ FICO HELOC (chia phân tầng 60/20/20, không rò rỉ dữ liệu), cô lập riêng mã -9/-8/-7, áp dụng Binning 2 giai đoạn (CART ≤ 25 pre-buckets → CP-SAT ≤ 6 giỏ đơn điệu), lọc 22 xuống 13 biến Champion sạch (IV ≥ 0.02, |r| ≤ 0.75, cắt 3 suppressor, max VIF = 4.30), benchmark 6 mô hình (Champion Test AUC 0.7950, KS 0.4570, không kém có ý nghĩa so với GBDT theo Paired DeLong p > 0.36 nhưng Overfit Gap thấp nhất 0.0147), quy đổi thang điểm nguyên PDO 20/600/1, khóa cutoff ≥ 640 trên Validation (Test duyệt 17.65%, +$85.70 kỳ vọng / +$72.15 thực tế mỗi đơn), kiểm chứng SHAP additivity 2.22e-16, PSI 0.0048 và công bố trung thực giới hạn Non-Basel / Non-IFRS 9."
        codeRefs={[
          { path: "tests/test_learning_lab_consistency.py", role: "Bộ test tự động kiểm tra đồng nhất số học giữa Backend, Cache, Frontend và README" },
          { path: "tests/test_learning_lab_api.py & test_learning_lab_traces.py", role: "Kiểm thử toàn bộ API endpoint, trace toán học và an toàn đường dẫn" },
          { path: "learning_lab/README.md", role: "Hướng dẫn kiến trúc, cài đặt và lộ trình học chi tiết của toàn hệ thống" },
        ]}
      />
    </div>
  );
}
