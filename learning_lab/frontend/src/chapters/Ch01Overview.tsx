import { useEffect, useState } from "react";
import { fetchOverviewBundle } from "../api/client";
import { KpiTile, SectionCard } from "../components/Common/Card";
import { LessonFlow, type LessonFlowSpec } from "../components/Pedagogy/LessonFlow";
import {
  ChapterLearningHeader,
  ChapterSummaryCard,
  FourLayerDisclosure,
} from "../components/Pedagogy/ChapterLearningBar";
import { PipelineFlowVisualizer } from "../components/Visualizer/PipelineFlowVisualizer";
import type { OverviewBundle } from "../types/lab";

const PIPELINE_12_NODES = [
  { id: "raw", step: "01", label: "Raw Data", ch: "ch02", input: "fico_heloc.csv.gz", output: "10,000 × 22 + RiskPerformance", shape: "10,000 × 23", sample: "Test #147: ERE=87, RevBurden=4, NeverDelq=100, y=0 (Good)" },
  { id: "audit", step: "02", label: "Data Audit", ch: "ch03", input: "Bảng thô 10,000 dòng", output: "invert_target=True (1=Bad), 0% NaN, 567 ERE=-9 (557 toàn -9)", shape: "10,000 × 22", sample: "Xác nhận không có mã âm lạ ngoài {-9, -8, -7}" },
  { id: "split", step: "03", label: "Split 60/20/20", ch: "ch03", input: "10,000 hồ sơ (50% Bad)", output: "Train 6,000 / Val 2,000 / Test 2,000 (Stratified seed=42)", shape: "6k / 2k / 2k", sample: "Test #147 nằm trong tập Test 2,000 — không tham gia fit" },
  { id: "specials", step: "04", label: "Special Codes", ch: "ch02", input: "Các ô mang giá trị -9, -8, -7", output: "Tách riêng NoBureauRecord (-9), NoUsableTrades (-8), ConditionNotMet (-7)", shape: "3 nhóm mã riêng", sample: "Hồ sơ toàn -9 không làm méo ngưỡng chia của nhóm số dương" },
  { id: "binning", step: "05", label: "2-Stage Binning", ch: "ch05", input: "6,000 Train (22 biến liên tục)", output: "DT Prebucket (≤25) → CP-SAT Optimal Monotonic (≤6 giỏ)", shape: "6,000 × 22 bucket IDs", sample: "ERE=87 → Bucket #5 [84.5, inf) (Bad Rate 14.56%)" },
  { id: "woe", step: "06", label: "WoE Encoding", ch: "ch06", input: "Good/Bad counts trên Train", output: "WoE = ln(p_bad / p_good) (WOEEncoder reg=1.0)", shape: "6,000 × 22 WoE", sample: "ERE Bucket #5 → WoE = -1.7618 (rất an toàn)" },
  { id: "iv", step: "07", label: "IV Ranking", ch: "ch06", input: "Phân phối p_bad, p_good từng giỏ", output: "Xếp hạng sức mạnh đơn biến (ERE đứng #1: IV = 0.9575)", shape: "22 chỉ số IV", sample: "Loại 2 biến IV < 0.02 (NumInstallTradesWBalance, NumTradesOpeninLast12M)" },
  { id: "select", step: "08", label: "Feature Selection", ch: "ch06", input: "22 biến đã mã hóa WoE", output: "Lọc IV ≥ 0.02, |corr| ≤ 0.75, tỉa 3 Suppressors → 13 biến", shape: "6,000 × 13 Champion", sample: "Giữ 13 biến sạch với max VIF = 4.297, 0 hệ số âm" },
  { id: "lr", step: "09", label: "Logistic Regression", ch: "ch07", input: "Ma trận X_woe (6,000 × 13)", output: "Hệ số β_0=-0.0213, β_1..β_13 > 0 → logit z & PD = σ(z)", shape: "14 tham số", sample: "Test #147: z = -2.289 → PD = 9.20%" },
  { id: "scorecard", step: "10", label: "PDO Scorecard", ch: "ch09", input: "β_j × WoE_j,b + PDO(20/600/1)", output: "Bảng điểm nguyên 13 biến (Factor=28.8539, Offset=600)", shape: "Tổng điểm nguyên", sample: "Test #147: ERE=+62 điểm ... Tổng = 665 điểm (Grade A)" },
  { id: "cal", step: "11", label: "Calibration & Prior", ch: "ch10", input: "PD thô trên Val/Test", output: "Raw WoE ECE=0.0182 tốt hơn Platt/Isotonic; King-Zeng 50%→5%", shape: "PD hiệu chuẩn", sample: "Ở prior 5%, PD 9.20% dịch xuống ~0.53% (rất thấp)" },
  { id: "decision", step: "12", label: "Cutoff Decision", ch: "ch10", input: "Score nguyên ≥ 640 (khóa trên Val)", output: "Approve 353/2,000 (17.65%), Exp +$85.70 / Real +$72.15/app", shape: "Approve / Reject + SHAP", sample: "Test #147: 665 ≥ 640 → APPROVE + Reason Codes minh bạch" },
];

const LESSON_SPEC: LessonFlowSpec = {
  intuition:
    "Ngân hàng cho vay chịu rủi ro bất đối xứng: khách trả đúng hạn chỉ mang lại khoản lãi nhỏ (12%), nhưng một khách vỡ nợ khiến ngân hàng mất tới 45% vốn gốc (LGD). Do đó phải dùng điểm tín dụng để lọc hồ sơ trước khi giải ngân.",
  realExample:
    "Trên 2,000 hồ sơ Test (tỷ lệ vỡ nợ 50%), nếu duyệt tất cả (Approve-All) với EAD = $10,000, ngân hàng lỗ -$1,650/hồ sơ. Dùng Champion Scorecard điểm nguyên ở Val-locked cutoff ≥ 640 (duyệt 353/2,000 = 17.65%) đảo chiều thành lãi kỳ vọng +$85.70/hồ sơ và lãi thực tế +$72.15/hồ sơ (trên thang PDO liên tục so sánh 6 mô hình: +$85.91 / +$75.75).",
  definition:
    "Credit Risk là rủi ro người vay không thực hiện nghĩa vụ trả nợ; Default (Y=1) là sự kiện vỡ nợ; PD là xác suất xảy ra vỡ nợ; Credit Score là thang điểm nguyên cộng tính biến đổi từ PD theo chuẩn PDO.",
  formulaLatex: String.raw`\mathrm{EL} = \mathrm{PD} \cdot \mathrm{LGD} \cdot \mathrm{EAD}, \qquad \mathrm{EP} = (1-\mathrm{PD})\cdot m \cdot \mathrm{EAD} - \mathrm{EL}, \qquad \mathrm{PD}^* = \frac{m}{m + \mathrm{LGD}}`,
  symbols: [
    { sym: String.raw`\mathrm{PD}`, desc: "Probability of Default — xác suất khách hàng vỡ nợ (0 đến 1)." },
    { sym: String.raw`\mathrm{EAD}`, desc: "Exposure at Default — dư nợ tại thời điểm vỡ nợ (giả định $10,000)." },
    { sym: String.raw`\mathrm{LGD}`, desc: "Loss Given Default — tỷ lệ mất mát thực tế sau thu hồi (45%)." },
    { sym: String.raw`m`, desc: "Biên lợi nhuận ròng trên khách hàng trả tốt (12%)." },
    { sym: String.raw`\mathrm{PD}^*`, desc: "Ngưỡng hòa vốn: trên ngưỡng này khoản vay có lợi nhuận kỳ vọng âm." },
  ],
  manualCalc: [
    "Lãi 1 khách tốt = $10,000 × 12% = +$1,200.",
    "Lỗ 1 khách xấu = $10,000 × 45% = -$4,500 (cần 4,500 / 1,200 = 3.75 khách tốt để bù 1 khách xấu).",
    "Ngưỡng hòa vốn PD* = 0.12 / (0.12 + 0.45) = 0.12 / 0.57 = 21.05%.",
    "Với mẫu cân bằng 50% Bad: Approve-All = 0.5 × 1,200 - 0.5 × 4,500 = -$1,650 / hồ sơ.",
  ],
  simulationRef:
    "Chọn một hồ sơ Test hoặc kéo các thanh trượt Raw Input bên dưới để quan sát dữ liệu đi qua 7 bước biến đổi từ Raw → Bucket → WoE → Log-Odds → Sigmoid → Điểm PDO → Quyết định.",
  codePath: "src/credit_scorecard/math_reference.py",
  codeStart: 426,
  codeEnd: 451,
  helocResult:
    "Trong repo, invert_target=True biến RiskPerformance=1 (Good gốc) thành y=1 (Default). Điểm tối ưu Val-locked đạt Score nguyên ≥ 640 với lợi nhuận kỳ vọng Test +$85.70/app, thực tế +$72.15/app và EL/Approved $564.04 (353/2,000 hồ sơ duyệt).",
  businessMeaning:
    "Mục tiêu tối thượng của mô hình ngân hàng không phải 'Accuracy cao nhất' mà là phân tách thứ hạng rủi ro chuẩn xác (AUC/KS), dự báo xác suất thật (Calibration) và tối ưu hóa lợi nhuận điều chỉnh rủi ro.",
  commonPitfalls: [
    "Quên invert_target khiến PD bị hiểu ngược thành xác suất trả tốt.",
    "Tuyên bố tuân thủ Basel II/III IRB hoặc IFRS 9 khi dataset thiếu OOT timestamp, EAD/LGD thực và macro series.",
  ],
  quiz: {
    question: "Với EAD = $10,000, LGD = 45%, profit_margin_good = 12%, nếu tăng EAD lên $20,000 thì ngưỡng hòa vốn PD* thay đổi thế nào?",
    options: [
      "Tăng gấp đôi lên 42.1%",
      "Giảm một nửa xuống 10.5%",
      "Không đổi (vẫn là 21.05%) vì EAD triệt tiêu ở hai vế",
      "Không tính được nếu thiếu điểm FICO",
    ],
    correctIndex: 2,
    explanation: "Trong (1 - PD*)·m·EAD = PD*·LGD·EAD, EAD > 0 triệt tiêu hoàn toàn nên PD* = m / (m + LGD) = 21.05%.",
  },
};

export default function Ch01Overview({
  dark,
  onNavigate,
}: {
  dark: boolean;
  onNavigate: (chapterId: string) => void;
}) {
  const [bundle, setBundle] = useState<OverviewBundle | null>(null);
  const [activeNodeIdx, setActiveNodeIdx] = useState(0);

  useEffect(() => {
    fetchOverviewBundle().then(setBundle);
  }, []);

  const activeNode = PIPELINE_12_NODES[activeNodeIdx] ?? PIPELINE_12_NODES[0];

  return (
    <div className="space-y-12">
      <ChapterLearningHeader
        chapterId="ch01"
        objective="Hiểu vì sao ngân hàng cần Credit Risk Scorecard, nắm vững 12 bước từ dữ liệu thô FICO HELOC tới quyết định phê duyệt và tính được ngưỡng vỡ nợ hòa vốn PD* = 21.05%."
        dataSourceNote="Toàn bộ KPI và sơ đồ bên dưới dùng dữ liệu thực nghiệm FICO HELOC (10,000 hồ sơ, chia 6,000 Train / 2,000 Val / 2,000 Test); riêng bộ kéo thông số khách hàng trong Pipeline Studio là mô phỏng trực tiếp trên mô hình Champion đã huấn luyện."
        source="real_experiment"
        firstSectionId="ch01-pipeline-map"
        sections={[
          { id: "ch01-pipeline-map", label: "Bản đồ 12 bước" },
          { id: "ch01-arch", label: "Phòng biến đổi toàn trình" },
          { id: "ch01-pedagogy", label: "Chuỗi giảng 12 bước" },
          { id: "ch01-concepts", label: "KPI hệ thống" },
        ]}
      />

      <SectionCard
        id="ch01-pipeline-map"
        title="Bản đồ Pipeline Tương tác 12 Nút: Raw Data → Quyết định Tín dụng"
        subtitle="Nhấp vào từng nút từ 01 đến 12 để xem Input, Output, kích thước bảng dữ liệu và ví dụ thực tế trên hồ sơ Test #147"
        source="real_experiment"
      >
        <div className="space-y-4">
          <div className="grid gap-1.5 grid-cols-2 sm:grid-cols-4 lg:grid-cols-6">
            {PIPELINE_12_NODES.map((n, idx) => (
              <button
                key={n.id}
                type="button"
                aria-pressed={activeNodeIdx === idx}
                onClick={() => setActiveNodeIdx(idx)}
                className={`rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                  activeNodeIdx === idx
                    ? "border-[#0f4c81] bg-[#0f4c81] text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950 font-semibold"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-[#0f4c81]/60"
                }`}
              >
                <span className="block font-mono text-[10px] opacity-80">Bước {n.step}</span>
                <span className="block truncate">{n.label}</span>
              </button>
            ))}
          </div>

          <FourLayerDisclosure
            quickSummary={
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
                  <div className="text-[11px] text-slate-500">Đầu vào (Input)</div>
                  <div className="font-semibold mt-0.5">{activeNode.input}</div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
                  <div className="text-[11px] text-slate-500">Đầu ra (Output)</div>
                  <div className="font-semibold mt-0.5 text-[#0f4c81] dark:text-sky-300">{activeNode.output}</div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
                  <div className="text-[11px] text-slate-500">Kích thước (Dòng × Biến)</div>
                  <div className="font-mono font-bold mt-0.5">{activeNode.shape}</div>
                </div>
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 p-3">
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Ví dụ hồ sơ Test #147</div>
                  <div className="mt-0.5">{activeNode.sample}</div>
                </div>
              </div>
            }
            dataLayer={
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Nút <strong>{activeNode.step} · {activeNode.label}</strong> chuyển <code>{activeNode.input}</code> thành{" "}
                  <code>{activeNode.output}</code> ({activeNode.shape}).
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate(activeNode.ch)}
                  className="rounded-lg bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950 px-3 py-1.5 text-xs font-semibold"
                >
                  Đi tới {activeNode.ch.toUpperCase()} →
                </button>
              </div>
            }
            formulaLayer={
              <p className="font-mono">
                PD* = m / (m + LGD) = 0.12 / (0.12 + 0.45) = 21.05% · EL = PD × LGD × EAD · EP = (1 − PD) × m × EAD − EL.
              </p>
            }
            codeLayer={
              <p className="font-mono">
                Xem chuỗi nguồn: <code>src/credit_scorecard/data.py</code> → <code>modeling.py</code> →{" "}
                <code>decisioning.py</code> → <code>learning_lab/backend/cache_builder.py</code>.
              </p>
            }
          />
        </div>
      </SectionCard>

      <SectionCard
        id="ch01-pedagogy"
        title="Phương pháp tiếp cận 12 bước: Từ Nghiệp vụ Cho vay đến Credit Scorecard"
        source="real_experiment"
      >
        <LessonFlow spec={LESSON_SPEC} dark={dark} />
      </SectionCard>

      <SectionCard
        id="ch01-arch"
        title="Phòng Biến đổi Trực quan Toàn trình: Raw Data → Quyết định Tín dụng"
        subtitle="Chọn hồ sơ Test thực tế hoặc kéo thanh trượt thông số thô để xem Champion Scorecard biến đổi qua từng giai đoạn 01 → 07"
        source="real_experiment"
        allowFullscreen
      >
        <PipelineFlowVisualizer
          dark={dark}
          activeCutoff={bundle?.meta.active_cutoff ?? 640}
          onNavigate={onNavigate}
        />
      </SectionCard>

      <SectionCard
        id="ch01-concepts"
        title="Thông số Thực nghiệm Tổng hợp của Repository"
        source="real_experiment"
      >
        {bundle ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <KpiTile label="Dataset" value="10,000 × 22" hint={bundle.meta.dataset_name} />
            <KpiTile label="Train / Val / Test" value="6k / 2k / 2k" hint="Stratified 60/20/20" tone="accent" />
            <KpiTile label="Champion Features" value="13 / 22" hint="Sau IV/Corr & tỉa 3 Suppressors" tone="good" />
            <KpiTile label="Active Cutoff (Val)" value={`>= ${bundle.meta.active_cutoff}`} hint="Khóa trên Val trước Test" tone="accent" />
            <KpiTile
              label="5 Quality Gates"
              value={bundle.governance.quality_gates.every((g) => g.passed) ? "ALL PASS" : "FAIL"}
              hint="AUC, KS, PSI, No-Neg, SHAP"
              tone="good"
            />
          </div>
        ) : (
          <div className="text-xs font-mono text-slate-500">Đang tải metadata thực nghiệm...</div>
        )}
      </SectionCard>

      <ChapterSummaryCard
        takeaways={[
          "Cho vay có rủi ro bất đối xứng: cần ~3.75 khách trả tốt (lãi 12%) để bù 1 khách vỡ nợ (LGD 45%) → ngưỡng hòa vốn PD* = 21.05%.",
          "Champion Scorecard điểm nguyên PDO (20/600/1) ở Val-locked cutoff ≥ 640 duyệt 353/2,000 (17.65%), đạt +$85.70 kỳ vọng / +$72.15 thực tế mỗi hồ sơ (EL/Approved = $564.04).",
          "FICO HELOC thiếu OOT timestamp, EAD/LGD thực và biến vĩ mô → không tuyên bố đạt chuẩn Basel II/III IRB hay IFRS 9.",
        ]}
        whereValuesComeFrom="Toàn bộ KPI trích trực tiếp từ learning_lab/backend/.cache/lab_bundle.json (cache_builder.py trên FICO HELOC OpenML #45026)."
        selfCalcHint="Thử nhân tay: lãi 1 khách tốt = $10,000 × 12% = $1,200; lỗ 1 khách xấu = $10,000 × 45% = $4,500 → PD* = 1,200 / (1,200 + 4,500) = 21.05%."
        teachBack="Cho vay ngân hàng là bài toán bất đối xứng: 1 khách tốt mang về $1,200 lãi nhưng 1 khách vỡ nợ làm mất $4,500 gốc, nên chỉ cần rủi ro vượt 21.05% là lỗ. Vì vậy ta xây một Credit Risk Scorecard đi qua 12 bước từ 10,000 hồ sơ FICO HELOC để quy đổi lịch sử tín dụng thành điểm số minh bạch, khóa ngưỡng duyệt ≥ 640 trên tập Validation giúp tối đa lợi nhuận trên tập Test."
        codeRefs={[
          { path: "configs/scorecard_config.yaml:L1-L56", role: "Toàn bộ cấu hình chia tập 60/20/20, binning, PDO 20/600/1, hạng A–E và 5 Quality Gates" },
          { path: "src/credit_scorecard/math_reference.py:L428-L451", role: "Công thức kiểm chứng Expected Loss, Break-even PD* và Expected Profit" },
          { path: "src/credit_scorecard/modeling.py:L71-L180", role: "Lớp ChampionScorecard kết nối BucketingProcess → WoE → Logistic → ScoreCardPoints" },
          { path: "learning_lab/backend/cache_builder.py", role: "Tạo lab_bundle.json và đồng bộ số liệu giữa pipeline thực nghiệm với giao diện web" },
        ]}
        nextStep="Chương 02: Khám phá 10,000 hồ sơ FICO HELOC, ý nghĩa nghiệp vụ 22 biến và 3 mã đặc biệt -9 / -8 / -7."
      />
    </div>
  );
}
