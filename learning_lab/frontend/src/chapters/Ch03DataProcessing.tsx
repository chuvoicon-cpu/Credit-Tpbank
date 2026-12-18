import { WeightedRate } from "./Ch03WeightedRate";
import { useEffect, useState } from "react";
import { fetchOverviewBundle } from "../api/client";
import { CodeViewer } from "../components/Code/CodeViewer";
import { DataTable, KpiTile, SectionCard } from "../components/Common/Card";
import { SentinelLegendStrip } from "../components/Common/SentinelCodeInfo";
import { PlotlyChart } from "../components/Charts/PlotlyChart";
import { LessonFlow, type LessonFlowSpec } from "../components/Pedagogy/LessonFlow";
import { ChapterLearningHeader, ChapterSummaryCard } from "../components/Pedagogy/ChapterLearningBar";
import type { OverviewBundle } from "../types/lab";

const LESSON_SPEC: LessonFlowSpec = {
  intuition:
    "Nếu bạn đưa đề thi cho học sinh ôn trước (fit scaler/binning/chọn biến trên cả tập Test), điểm thi sẽ cao giả tạo. Xử lý dữ liệu đúng là học mọi quy tắc biến đổi chỉ trên Train, rồi áp dụng lạnh lùng lên Val và Test.",
  realExample:
    "Trong repo, SpecialCodeIndicatorTransformer ghi nhớ xem cột nào trên Train thực sự xuất hiện -9, -8, -7 để tạo cột cờ nhị phân; ở phía Scorecard, BucketingProcess học ngưỡng chia chỉ từ 6,000 hồ sơ Train.",
  definition:
    "Stratified Split giữ nguyên tỷ lệ vỡ nợ 50% ở cả 3 tập (6,000 / 2,000 / 2,000). Data Leakage xảy ra khi thông tin của Val/Test lọt vào bước tiền xử lý hoặc chọn biến.",
  formulaLatex: String.raw`\text{Weighted Tier DR} = \frac{\sum_{c \in \text{Tier}} \text{Defaults}_c}{\sum_{c \in \text{Tier}} \text{Applicants}_c} \neq \frac{1}{|C|}\sum_{c \in \text{Tier}} \mathrm{DR}_c`,
  symbols: [
    { sym: String.raw`X_{\text{train}}`, desc: "6,000 dòng — nơi duy nhất được phép fit EDA, SQL, Binning, WoE, IV và CV." },
    { sym: String.raw`X_{\text{val}}`, desc: "2,000 dòng — chọn Platt/Isotonic và khóa cutoff Score >= 640." },
    { sym: String.raw`X_{\text{test}}`, desc: "2,000 dòng — regression evaluation benchmark (không fit/tune trên tập này)." },
  ],
  manualCalc: [
    "Trong SQL Query 3 (utilization_x_delinquency_matrix): nhóm High (>=60%) có 3 ô con với tổng 302+467+430 = 1,199 hồ sơ và 259+355+310 = 924 ca vỡ nợ.",
    "Tỷ lệ vỡ nợ có trọng số (đúng) = 924 / 1,199 = 0.7706 (77.06%).",
    "Nếu lấy trung bình cộng 3 ô (sai): (0.8576 + 0.7602 + 0.7209) / 3 = 0.7796 — bị sai lệch vì gán trọng số ngang nhau cho ô nhỏ và ô lớn.",
  ],
  simulationRef: "So sánh hai nhánh xử lý từ cùng dữ liệu gốc. Raw LR dùng cờ mã đặc biệt. Scorecard chia giỏ rồi chuyển sang WoE.",
  codePath: "sql/credit_risk_analytics.sql",
  codeStart: 80,
  codeEnd: 135,
  helocResult:
    "Cả 5 truy vấn DuckDB SQL đều được kiểm chứng khớp 100% với Pandas (atol = 1e-4) trong test_sql_exact_equivalence_with_pandas.",
  businessMeaning:
    "SQL Window Functions (SUM OVER, LAG, DENSE_RANK) kết hợp tie-safe banding giúp risk analyst tạo báo cáo danh mục chính xác trước khi huấn luyện mô hình ML.",
  commonPitfalls: [
    "Dùng NTILE(8) trên biến nguyên như ExternalRiskEstimate làm các điểm bằng nhau bị xẻ sang 2 tầng khác nhau.",
    "Dùng AVG(cell_default_rate) thay vì SUM(defaults) OVER / SUM(applicants) OVER.",
  ],
  quiz: {
    question: "Tại sao truy vấn bureau_tier_monotonicity_analysis dùng CASE WHEN cố định thay vì NTILE(8)?",
    options: [
      "Vì DuckDB không hỗ trợ NTILE",
      "Vì NTILE chia đều số dòng nên có thể xẻ đôi những hồ sơ có cùng điểm ExternalRiskEstimate vào 2 tầng khác nhau",
      "Vì CASE WHEN chạy nhanh hơn",
      "Vì NTILE chỉ chạy cho chuỗi văn bản",
    ],
    correctIndex: 1,
    explanation: "Chia tầng theo ngưỡng cố định đảm bảo max_ere[i] < min_ere[i+1] (tie-safe, không chồng lấn).",
  },
};

export default function Ch03DataProcessing({ dark }: { dark: boolean }) {
  const [bundle, setBundle] = useState<OverviewBundle | null>(null);
  const [stage, setStage] = useState<"raw" | "special_indicators" | "bucketed" | "woe_encoded">("raw");
  const [activeQuery, setActiveQuery] = useState<string>("risk_band_segmentation");
  const [leakageMode, setLeakageMode] = useState<"clean" | "leaked">("clean");
  const [sqlStep, setSqlStep] = useState<number>(3);

  useEffect(() => {
    fetchOverviewBundle().then(setBundle);
  }, []);

  if (!bundle) {
    return <div className="p-6 text-xs font-mono text-slate-500">Đang tải pipeline tiền xử lý & DuckDB SQL...</div>;
  }

  const dqFull = bundle.data_quality.full;
  const dqTrain = bundle.data_quality.train;
  const queryNames = Object.keys(bundle.sql_analytics.results);
  const queryRows = bundle.sql_analytics.results[activeQuery] ?? [];
  const querySql = bundle.sql_analytics.queries_text[activeQuery] ?? "";

  const leak = bundle.leakage_comparison;

  return (
    <div className="space-y-12">
      <ChapterLearningHeader
        chapterId="ch03"
        objective="Nắm vững cách chia tầng 60/20/20, tận mắt thấy Data Leakage làm thay đổi ngưỡng chia, WoE, IV, AUC và lợi nhuận như thế nào trên FICO HELOC thật, và hiểu 5 truy vấn DuckDB SQL."
        dataSourceNote="Thí nghiệm song song Pipeline Chuẩn vs Pipeline Rò rỉ chạy trực tiếp trên FICO HELOC thật (Train 6,000 vs All 10,000); riêng thanh kéo tỷ trọng nhóm Weighted vs Unweighted là ví dụ 1,000 hồ sơ minh họa."
        source="real_experiment"
        firstSectionId="ch03-leakage-sim"
        sections={[
          { id: "ch03-leakage-sim", label: "Leakage song song & SQL" },
          { id: "ch03-audit", label: "Data Quality & Split" },
          { id: "ch03-before-after", label: "Trước & Sau 4 bước" },
          { id: "ch03-sql", label: "5 truy vấn DuckDB SQL" },
        ]}
      />

      <SectionCard
        id="ch03-leakage-sim"
        title="Thí nghiệm Data Leakage Song song (FICO HELOC Thật) & Tỷ lệ Có Trọng số SQL"
        subtitle="Hai pipeline chạy song song: Pipeline Chuẩn (Train fit 6,000 → Val/Test transform) vs Pipeline Rò rỉ (All 10,000 fit → Đánh giá Test)"
        source={leak ? "real_experiment" : "toy_demo"}
      >
        {leak && (
          <div className="mb-5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-4 space-y-3">
            <div className="text-xs font-bold text-[#0f4c81] dark:text-sky-400">
              Đối chiếu Trực tiếp 2 Pipeline trên Tập Test (n = 2,000) — Biến minh họa: {leak.feature}
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs font-mono border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-900 font-sans text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2 text-left">Tiêu chí bị ảnh hưởng</th>
                    <th className="px-3 py-2 text-left text-emerald-700 dark:text-emerald-400">✓ Pipeline Chuẩn (Train 6,000)</th>
                    <th className="px-3 py-2 text-left text-rose-700 dark:text-rose-400">✕ Pipeline Rò rỉ (All 10,000)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  <tr>
                    <td className="px-3 py-2 font-sans font-semibold">Ngưỡng &amp; Giỏ (Thresholds / Buckets)</td>
                    <td className="px-3 py-2">{leak.clean.ere_buckets.join(" | ")}</td>
                    <td className="px-3 py-2 text-rose-700 dark:text-rose-300">{leak.leaked.ere_buckets.join(" | ")}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-sans font-semibold">WoE các giỏ ({leak.feature})</td>
                    <td className="px-3 py-2">{leak.clean.ere_woes.join(", ")}</td>
                    <td className="px-3 py-2 text-rose-700 dark:text-rose-300">{leak.leaked.ere_woes.join(", ")}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-sans font-semibold">IV ({leak.feature}) &amp; Số biến chọn</td>
                    <td className="px-3 py-2">IV = {leak.clean.ere_iv.toFixed(4)} ({leak.clean.n_selected_features} biến)</td>
                    <td className="px-3 py-2 text-rose-700 dark:text-rose-300">IV = {leak.leaked.ere_iv.toFixed(4)} ({leak.leaked.n_selected_features} biến)</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-sans font-semibold">Test ROC-AUC / KS</td>
                    <td className="px-3 py-2 font-bold text-emerald-700 dark:text-emerald-400">AUC {leak.clean.test_auc.toFixed(4)} · KS {leak.clean.test_ks.toFixed(4)}</td>
                    <td className="px-3 py-2 font-bold text-rose-700 dark:text-rose-400">AUC {leak.leaked.test_auc.toFixed(4)} · KS {leak.leaked.test_ks.toFixed(4)} (lạc quan do lộ Test!)</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-sans font-semibold">Chính sách Cutoff ≥ {leak.cutoff_score}</td>
                    <td className="px-3 py-2">Duyệt {leak.clean.test_approved_cnt} ({(leak.clean.test_approval_rate * 100).toFixed(2)}%) · Exp ${leak.clean.test_expected_profit_per_app_usd} · Real ${leak.clean.test_realized_profit_per_app_usd}</td>
                    <td className="px-3 py-2 text-rose-700 dark:text-rose-300">Duyệt {leak.leaked.test_approved_cnt} ({(leak.leaked.test_approval_rate * 100).toFixed(2)}%) · Exp ${leak.leaked.test_expected_profit_per_app_usd} · Real ${leak.leaked.test_realized_profit_per_app_usd}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                1 · Hai Pipeline Song song (Chống Rò rỉ vs Bị Rò rỉ)
              </span>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setLeakageMode("clean")}
                  className={`rounded px-2.5 py-1 font-medium ${
                    leakageMode === "clean"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  ✓ Pipeline Chuẩn (Train Only)
                </button>
                <button
                  type="button"
                  onClick={() => setLeakageMode("leaked")}
                  className={`rounded px-2.5 py-1 font-medium ${
                    leakageMode === "leaked"
                      ? "bg-rose-600 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  ✕ Pipeline Lỗi (Fit cả Test)
                </button>
              </div>
            </div>

            {leakageMode === "clean" ? (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 p-3 space-y-2 text-xs">
                <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                  Quy trình chuẩn trong Repo (data.py + modeling.py):
                </div>
                <ol className="list-decimal pl-5 space-y-1 text-slate-700 dark:text-slate-200">
                  <li>Chia Stratified 60% Train (6,000) / 20% Val (2,000) / 20% Test (2,000) <strong>TRƯỚC KHI</strong> tính toán.</li>
                  <li><code>BucketingProcess</code>, <code>WOEEncoder</code>, <code>SimpleImputer(median)</code> và Chọn biến IV/Corr <strong>chỉ <code>.fit()</code> trên Train</strong>.</li>
                  <li>Val &amp; Test chỉ được gọi <code>.transform()</code> bằng quy tắc đã khóa từ Train → đánh giá trung thực.</li>
                </ol>
              </div>
            ) : (
              <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/35 p-3 space-y-2 text-xs">
                <div className="font-semibold text-rose-800 dark:text-rose-300">
                  Hậu quả nếu fit WoE / Binning trước khi chia Train/Test:
                </div>
                <ol className="list-decimal pl-5 space-y-1 text-slate-700 dark:text-slate-200">
                  <li><code>WOEEncoder</code> sử dụng trực tiếp nhãn <code>y</code> của tập Test để tính WoE → <strong>lộ đáp án thi thật vào đặc trưng đầu vào</strong>!</li>
                  <li>Các điểm cắt Decision Tree và thứ hạng IV bị méo theo nhiễu của Test, khiến Test AUC đẹp giả tạo trên giấy nhưng sụt mạnh ngoài thực tế.</li>
                  <li>Các bài test chống rò rỉ trong repo bắt buộc kiểm tra 0 dòng trùng giữa Train, Val và Test.</li>
                </ol>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-4 space-y-3">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              2 · Mô phỏng SQL: Weighted Average vs Unweighted Average
            </div>
            <div className="grid grid-cols-4 gap-1 text-[11px]">
              {["1. SELECT", "2. CASE -9", "3. GROUP BY", "4. Weighted vs AVG"].map((lbl, idx) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => setSqlStep(idx)}
                  className={`rounded-md border px-2 py-1.5 font-medium transition ${
                    sqlStep === idx
                      ? "border-[#0f4c81] bg-[#0f4c81] text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 text-xs space-y-2">
              {sqlStep === 0 && (
                <p><strong>SELECT:</strong> Lấy toàn bộ 6,000 hồ sơ Train kèm cột <code>ExternalRiskEstimate</code> và nhãn <code>target_default</code> (0=Good, 1=Bad).</p>
              )}
              {sqlStep === 1 && (
                <p><strong>CASE WHEN ExternalRiskEstimate = -9:</strong> Tách riêng 351 hồ sơ mã <code>-9</code> (NoBureauRecord) thành nhóm riêng. Truy vấn vẫn giữ đủ 6.000 hồ sơ, kể cả nhóm này.</p>
              )}
              {sqlStep === 2 && (
                <p><strong>GROUP BY risk_band:</strong> Gom hồ sơ theo từng tầng rủi ro, tính <code>COUNT(*)</code> và <code>SUM(target_default)</code> cho từng nhóm.</p>
              )}
              {sqlStep === 3 && <WeightedRate />}
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard id="ch03-pedagogy" title="Chuỗi giảng 12 bước: Chống Rò rỉ, Tiền xử lý & DuckDB SQL" source="real_experiment">
        <LessonFlow spec={LESSON_SPEC} dark={dark} />
      </SectionCard>

      <SectionCard id="ch03-audit" title="Data Quality Audit & Stratified 60 / 20 / 20 Split" source="real_experiment">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <KpiTile label="Tổng mẫu / Train" value={`${dqFull.n_rows} / ${dqTrain.n_rows}`} hint="Stratified random_state=42" />
          <KpiTile label="Default Rate" value="50.00%" hint="Giữ đều ở Train, Val, Test" tone="accent" />
          <KpiTile label="Ô trống" value={`${(Number(dqFull.missing_cell_rate) * 100).toFixed(2)}%`} hint="Không tính mã đặc biệt" tone="good" />
          <KpiTile label="Special Codes" value={`${(Number(dqTrain.special_code_cell_rate) * 100).toFixed(2)}%`} hint="-9, -8, -7 trên Train" tone="warn" />
          <KpiTile label="Unseen Negative" value="[]" hint="0 mã âm lạ ngoài danh sách" tone="good" />
        </div>
      </SectionCard>

      <SectionCard
        id="ch03-before-after"
        title="Bảng dữ liệu Trước & Sau từng bước xử lý (6 hồ sơ đại diện từ Train)"
        subtitle="Từ dữ liệu gốc có hai nhánh độc lập. Raw LR đánh dấu mã đặc biệt bằng cờ 0/1. Scorecard chuyển giá trị gốc thành mã giỏ rồi tra WoE."
        source="real_experiment"
        actions={
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["raw", "1. Raw Input"],
                ["special_indicators", "A · Cờ của Raw LR"],
                ["bucketed", "B1 · Giỏ Scorecard"],
                ["woe_encoded", "B2 · WoE Scorecard"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStage(k)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  stage === k
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        }
      >
        <div className="mb-3">
          <SentinelLegendStrip compact title="Nhắc nhanh: Các số âm (-9, -8, -7) trong bảng Raw Input là mã trạng thái" />
        </div>
        <DataTable rows={bundle.processing_preview[stage]} />
      </SectionCard>

      <SectionCard
        id="ch03-sql"
        title="Trình khám phá 5 Truy vấn DuckDB SQL (Chạy trên Train n = 6,000)"
        source="real_experiment"
        allowFullscreen
        actions={
          <select
            aria-label="Chọn truy vấn SQL"
            value={activeQuery}
            onChange={(e) => setActiveQuery(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-mono"
          >
            {queryNames.map((q) => (
              <option key={q} value={q}>
                {q}
              </option>
            ))}
          </select>
        }
      >
        <div className="space-y-4">
          <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 p-3.5 text-xs font-mono overflow-x-auto max-h-60">
            {querySql}
          </pre>

          <DataTable rows={queryRows} />

          {activeQuery === "risk_band_segmentation" && (
            <PlotlyChart
              dark={dark}
              height={310}
              data={[
                {
                  type: "bar",
                  name: "Default Rate",
                  x: queryRows.map((r) => r.risk_band),
                  y: queryRows.map((r) => r.default_rate),
                  marker: { color: "#ef4444" },
                },
                {
                  type: "scatter",
                  mode: "lines+markers",
                  name: "Cum Bad Capture (%)",
                  x: queryRows.map((r) => r.risk_band),
                  y: queryRows.map((r) => r.cum_bad_capture_pct),
                  yaxis: "y2",
                  line: { color: "#3b82f6", width: 2.5 },
                },
              ]}
              layout={{
                title: "Risk Band Default Rate & Cumulative Bad Capture",
                yaxis: { title: "Default Rate", range: [0, 1] },
                yaxis2: { title: "Cum Bad Capture (%)", overlaying: "y", side: "right", range: [0, 105] },
              }}
              guide={{
                howToRead: `Trục ngang là các phân hạng rủi ro từ cao xuống thấp. Cột đỏ (trục trái) là tỷ lệ vỡ nợ riêng của từng phân hạng; đường xanh (trục phải) là tỷ lệ % ca vỡ nợ tích lũy bắt được khi gom dần từ nhóm rủi ro nhất.`,
                whatToLookFor: `Cột đỏ phải giảm dần rõ rệt từ trái sang phải, còn đường xanh dốc mạnh ngay ở các phân hạng đầu tiên (chứng tỏ chỉ cần siết một phần nhỏ danh mục rủi ro nhất đã chặn được tỷ lệ lớn nợ xấu).`,
                takeaway: `Đây là cách nhìn kinh điển trong báo cáo rủi ro ngân hàng: phân tầng (Risk Band) càng tách bạch thì đường tích lũy Bad Capture càng vồng lên nhanh.`,
              }}
            />
          )}

          {activeQuery === "bureau_tier_monotonicity_analysis" && (
            <PlotlyChart
              dark={dark}
              height={300}
              data={[
                {
                  type: "scatter",
                  mode: "lines+markers",
                  name: "Bad Rate",
                  x: queryRows.map((r) => `T${r.bureau_tier} [${r.min_ere}-${r.max_ere}]`),
                  y: queryRows.map((r) => r.bad_rate),
                  line: { color: "#10b981", width: 3 },
                },
              ]}
              layout={{ title: "Tie-Safe Bureau Tier Monotonicity", yaxis: { title: "Bad Rate", range: [0, 1] } }}
              guide={{
                howToRead: `Trục ngang là các bậc điểm tín dụng ExternalRiskEstimate xếp tăng dần (T1 điểm thấp nhất → T5/T10 điểm cao nhất, chia an toàn khi có giá trị trùng). Trục dọc là tỷ lệ vỡ nợ Bad Rate.`,
                whatToLookFor: `Quan sát xem đường xanh có giảm đều một chiều (đơn điệu) từ trái sang phải hay bị "gãy răng cưa" nhảy ngược lên ở bậc nào không.`,
                takeaway: `Điểm tín dụng bên ngoài càng cao thì tỷ lệ vỡ nợ thực tế càng giảm đều — cơ sở nghiệp vụ để áp đặt ràng buộc đơn điệu (Monotonic Binning) ở Chương 05.`,
              }}
            />
          )}
        </div>
      </SectionCard>

      <ChapterSummaryCard
        takeaways={[
          "Chia phân tầng (Stratified 60/20/20 → Train 6,000 / Val 2,000 / Test 2,000) bảo toàn tỷ lệ vỡ nợ ~50% đều nhau giữa 3 tập; mọi bước học (EDA, Binning, WoE, chọn biến, huấn luyện) chỉ được fit trên Train.",
          "Data Leakage xảy ra khi fit bucketer/WoE trên toàn bộ dữ liệu trước khi chia — làm ngưỡng cắt, IV và Test AUC bị 'ảo' do đã nhìn trộm đáp án tập Test.",
          "Khi tổng hợp Bad Rate trên nhiều phân khúc trong SQL, phải dùng trung bình có trọng số (SUM(defaults)/SUM(applicants)) thay vì trung bình cộng giản đơn các tỷ lệ %.",
        ]}
        whereValuesComeFrom="Quy trình chia tập và 6 truy vấn SQL thực thi thật trên DuckDB từ sql/credit_risk_analytics.sql và src/credit_scorecard/data.py."
        selfCalcHint="Ở mục SQL Query 3 (Ma trận Sử dụng thẻ × Trễ hạn), tự cộng 3 ô nhóm High: (259 + 355 + 310) / (302 + 467 + 430) = 924 / 1,199 = 77.06%, khác hẳn trung bình cộng 3 tỷ lệ là 77.96%."
        teachBack="Chia dữ liệu 60/20/20 giống như ôn thi: Train (6,000 hồ sơ) là đề ôn, Validation (2,000) là đề thi thử để chọn ngưỡng điểm và siêu tham số, còn Test (2,000) là đề thi thật để đánh giá cuối cùng. Nếu lấy cả 10,000 hồ sơ để chia giỏ và tính WoE trước khi tách (Data Leakage), mô hình giống học sinh đã xem trước đáp án thi thật — điểm trên giấy đẹp nhưng ra ngoài thực tế sẽ sụp đổ."
        codeRefs={[
          { path: "src/credit_scorecard/data.py:L60-L87", role: "split_dataset(): chia phân tầng Stratified 60/20/20 với random_state=42" },
          { path: "src/credit_scorecard/modeling.py:L40-L69", role: "SpecialCodeIndicatorTransformer: tạo cờ nhị phân mã -9/-8/-7 cho nhánh Raw LR" },
          { path: "sql/credit_risk_analytics.sql:L1-L213", role: "6 truy vấn DuckDB SQL (Portfolio Overview, Risk Band, Utilization×Delq, Tie-Safe Tier, Cutoff)" },
        ]}
        nextStep="Chương 04: Nền tảng Toán học & Thống kê — Mann–Whitney U, Rank-Biserial, KS 2 mẫu, hiệu chỉnh BH-FDR, Bootstrap và VIF."
      />
    </div>
  );
}
