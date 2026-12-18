import { calculatePsiBands } from "./Ch12PsiBands";
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { fetchOverviewBundle, postPsiShock } from "../api/client";
import { DataTable, KpiTile, SectionCard } from "../components/Common/Card";
import { PlotlyChart } from "../components/Charts/PlotlyChart";
import { ChapterLearningHeader, ChapterSummaryCard } from "../components/Pedagogy/ChapterLearningBar";
import { LessonFlow, type LessonFlowSpec } from "../components/Pedagogy/LessonFlow";
import {
  ValueProvenanceDrawer,
  type ProvenanceLevel,
} from "../components/Visualizer/DataTransformationEngine";
import type { OverviewBundle } from "../types/lab";

const LESSON_SPEC: LessonFlowSpec = {
  intuition:
    "Một mô hình hôm nay chạy tốt không có nghĩa là 6 tháng sau vẫn đúng. Nếu tệp khách hàng nộp đơn đột ngột xấu đi (trôi dạt phân phối), ngân hàng phải phát hiện sớm bằng PSI và kiểm tra độ nhạy tổn thất trước khi danh mục thủng quỹ dự phòng.",
  realExample:
    "Nhóm có ExternalRiskEstimate = -9 (Thin-File, n=113 trên Test) chỉ đạt AUC = 0.5159 và KS = 0.0317 — nghĩa là Scorecard dựa trên bureau phân tách yếu trên mẫu này và từ chối 100% ở cutoff 640.",
  definition:
    "PSI đo độ dịch chuyển phân phối giữa tập kỳ vọng (Train) và tập thực tế (<0.10 Stable, 0.10–0.25 Monitor, >=0.25 Drift). Feature Sensitivity Testing dịch chuyển đầu vào có kiểm soát (khác với Macro Stress Testing ICAAP/CCAR).",
  formulaLatex: String.raw`\mathrm{PSI} = \sum_{i} (q_i - p_i)\cdot \ln\!\left(\frac{q_i}{p_i}\right)`,
  symbols: [
    { sym: "p_i", desc: "Tỷ trọng hồ sơ trong giỏ i ở tập chuẩn (Expected / Train)." },
    { sym: "q_i", desc: "Tỷ trọng hồ sơ trong giỏ i ở tập mới (Actual / Test / Shocked)." },
  ],
  manualCalc: [
    "Lấy trường hợp biên hằng số (Constant PSI regression test): tất cả điểm Train = 600, tất cả điểm mới = 700.",
    "Nhờ nhánh xử lý phân phối hằng trong psi_reference, nó chia thành 2 giỏ {x==600, x!=600}: p=[1, ε] / (1+ε), q=[ε, 1] / (1+ε).",
    "PSI tăng vọt > 1.0 → cảnh báo 'Drift' thay vì trả về 0.0 như cài đặt ngây thơ dùng quantile edges.",
  ],
  simulationRef: "Thử kéo các thanh sốc suy thoái (ERE, Revolving Burden, NeverDelq, LGD) hoặc bấm nút kiểm thử phân phối hằng số ở mục bên dưới.",
  codePath: "src/credit_scorecard/math_reference.py",
  codeStart: 243,
  codeEnd: 290,
  helocResult:
    "Train vs Test Score PSI nằm trong vùng Stable (< 0.10, giá trị chính xác đọc trực tiếp từ bundle). Dưới cú sốc Severe (ERE -10, Rev +20 điểm %, NeverDelq −7 điểm %, LGD 55%), Score PSI vượt ngưỡng Drift ≥ 0.25 và EL/khoản vay tăng vọt.",
  businessMeaning:
    "Phát hiện Thin-File (-9) đạt AUC 0.5159 chứng minh định lượng vì sao ngân hàng cần luồng thẩm định dữ liệu thay thế (dòng tiền tài khoản, bảng lương, lịch sử ví/tiện ích) thay vì ép dùng chung Bureau Scorecard.",
  commonPitfalls: [
    "Gọi Feature Sensitivity Testing là 'Macroeconomic Stress Testing' dù bộ dữ liệu không có chuỗi GDP/thất nghiệp/lãi suất.",
    "Tuyên bố đạt chuẩn Basel IRB hay IFRS 9 khi không có OOT validation, LGD/EAD thực và dữ liệu nhân khẩu học.",
  ],
  quiz: {
    question: "Với kết quả thực nghiệm nhóm Thin-File (-9) có AUC = 0.5159 (Test) và Approval Rate = 0%, giải pháp đúng đắn nhất trong ngân hàng là gì?",
    options: [
      "Hạ cutoff riêng cho nhóm -9 xuống 500 để duyệt cho đủ chỉ tiêu",
      "Xây dựng luồng thẩm định riêng dựa trên dữ liệu thay thế (Alternative Data / Cash-flow / Payroll underwriting)",
      "Thay -9 bằng trung bình cộng toàn bảng",
      "Loại bỏ biến ExternalRiskEstimate khỏi toàn bộ mô hình",
    ],
    correctIndex: 1,
    explanation: "Trong 113 hồ sơ này, AUC gần 0.5 và tỷ lệ Bad là 55.75%. Hạ ngưỡng đơn thuần chưa giải quyết được khả năng phân biệt yếu trên mẫu này.",
  },
};

export default function Ch12Governance({ dark }: { dark: boolean }) {
  const [bundle, setBundle] = useState<OverviewBundle | null>(null);
  const [ereShift, setEreShift] = useState(-5);
  const [revShift, setRevShift] = useState(10);
  const [delqShift, setDelqShift] = useState(-3);
  const [shockLgd, setShockLgd] = useState(0.5);
  const [shockRes, setShockRes] = useState<Record<string, any> | null>(null);
  const [constRes, setConstRes] = useState<Record<string, any> | null>(null);
  const [shockError, setShockError] = useState(false);
  const [selectedPsiBand, setSelectedPsiBand] = useState<number>(2);
  const [psiProvOpen, setPsiProvOpen] = useState(false);

  const psiBands = useMemo(() => {
    const baseScores: number[] = shockRes?.baseline?.scores ?? [];
    const curScores: number[] = shockRes?.shocked?.scores ?? [];
    if (baseScores.length === 0 || curScores.length === 0) return null;
    return calculatePsiBands(baseScores, curScores);
  }, [shockRes]);

  useEffect(() => {
    fetchOverviewBundle().then(setBundle);
  }, []);

  useEffect(() => {
    if (!bundle) return;
    let current = true;
    setShockRes(null);
    setShockError(false);
    const timer = window.setTimeout(() => postPsiShock({
      ere_shift: ereShift,
      rev_shift: revShift,
      delq_shift: delqShift,
      lgd: shockLgd,
      cutoff: bundle.meta.active_cutoff,
      constant_demo: false,
    }).then(
      (result) => { if (current) setShockRes(result); },
      () => { if (current) setShockError(true); },
    ), 120);
    return () => { current = false; window.clearTimeout(timer); };
  }, [ereShift, revShift, delqShift, shockLgd, bundle]);

  const runConstDemo = () => {
    postPsiShock({
      ere_shift: 0,
      rev_shift: 0,
      delq_shift: 0,
      lgd: 0.45,
      cutoff: 640,
      constant_demo: true,
    }).then(setConstRes);
  };

  const dynamicLessonSpec = useMemo<LessonFlowSpec>(() => {
    const scorePsi = bundle?.governance?.score_psi;
    const sevRow = bundle?.governance?.feature_sensitivity?.find((r) =>
      String(r.scenario ?? "").toLowerCase().includes("severe")
    );
    if (!scorePsi) return LESSON_SPEC;
    const sevText = sevRow
      ? ` Dưới cú sốc Severe (${sevRow.scenario}), Score PSI lên ${sevRow.score_psi} (${sevRow.psi_status}) và EL/khoản vay tăng ${sevRow.el_increase_pct}%.`
      : "";
    return {
      ...LESSON_SPEC,
      helocResult: `Train vs Test Score PSI = ${Number(scorePsi.psi).toFixed(4)} (${scorePsi.status}).${sevText}`,
    };
  }, [bundle]);

  if (!bundle) {
    return <div className="p-6 text-xs font-mono text-slate-500">Đang tải dữ liệu Governance & PSI...</div>;
  }

  const gov = bundle.governance;
  const activeBand = psiBands?.rows?.[selectedPsiBand];
  const baseMeanScore = shockRes?.baseline?.scores?.length
    ? shockRes.baseline.scores.reduce((a: number, b: number) => a + b, 0) / shockRes.baseline.scores.length
    : null;
  const shockedMeanScore = shockRes?.shocked?.scores?.length
    ? shockRes.shocked.scores.reduce((a: number, b: number) => a + b, 0) / shockRes.shocked.scores.length
    : null;

  const psiProvenanceLevels: ProvenanceLevel[] =
    psiBands && activeBand && shockRes
      ? [
          {
            stage: "Bước 4 · Tổng PSI & Ngưỡng Cảnh báo",
            label: `Total PSI = ${psiBands.total.toFixed(4)} · API = ${shockRes.shocked.score_psi} (${shockRes.shocked.psi_status})`,
            value: String(shockRes.shocked.score_psi),
            formulaLatex: String.raw`\mathrm{PSI} = \sum_{i=1}^{${psiBands.rows.length}} (q_i - p_i)\ln\!\left(\frac{q_i}{p_i}\right) = ${psiBands.total.toFixed(4)}`,
            detail: "Ngưỡng chuẩn trong configs/scorecard_config.yaml: < 0.10 Stable, 0.10–0.25 Monitor, ≥ 0.25 Drift.",
            sourceFile: "src/credit_scorecard/math_reference.py",
            functionName: "psi_reference",
            lineRange: "L243-L290",
            datasetSplit: "Test Baseline vs Live Feature Shock",
            sourceWarning: "Đây là Feature Sensitivity Simulation có kiểm soát — KHÔNG phải Macro Stress Test (ICAAP/CCAR).",
          },
          {
            stage: "Bước 3 · Đóng góp PSI của dải điểm đang chọn",
            label: `Dải ${activeBand.label}`,
            value: activeBand.psiComp.toFixed(6),
            formulaLatex: String.raw`\mathrm{PSI}_i = (${activeBand.q.toFixed(6)} - ${activeBand.p.toFixed(6)})\cdot\ln\!\left(\frac{${activeBand.q.toFixed(6)}}{${activeBand.p.toFixed(6)}}\right) = ${activeBand.psiComp.toFixed(6)}`,
            detail: "Vì (q_i − p_i) và ln(q_i / p_i) luôn cùng dấu nên mọi thành phần PSI_i ≥ 0.",
            inputs: { p_i: Number(activeBand.p.toFixed(6)), q_i: Number(activeBand.q.toFixed(6)) },
            sourceFile: "learning_lab/frontend/src/chapters/Ch12PsiBands.ts",
            functionName: "calculatePsiBands",
            lineRange: "L1-L45",
            datasetSplit: "10 Quantile Bands from Baseline",
          },
          {
            stage: "Bước 2 · Tỷ trọng Bin Share (Reference vs Actual)",
            label: `Base: ${activeBand.bCnt}/${shockRes.baseline.scores.length} vs Shock: ${activeBand.cCnt}/${shockRes.shocked.scores.length}`,
            value: `${(activeBand.p * 100).toFixed(2)}% → ${(activeBand.q * 100).toFixed(2)}%`,
            detail: "Tỷ trọng dưới 1e-6 được nâng lên 1e-6 rồi chuẩn hóa về tổng 1 để tránh chia 0 hoặc ln(0).",
            sourceFile: "src/credit_scorecard/monitoring.py",
            functionName: "calculate_psi",
            lineRange: "L15-L65",
            datasetSplit: "Test (n=2,000)",
          },
          {
            stage: "Bước 1 · Các cú sốc biến Bureau đầu vào",
            label: `ERE ${ereShift >= 0 ? "+" : ""}${ereShift} · Rev ${revShift >= 0 ? "+" : ""}${revShift}pp · NeverDelq ${delqShift >= 0 ? "+" : ""}${delqShift}pp · LGD ${(shockLgd * 100).toFixed(0)}%`,
            value: shockedMeanScore !== null && baseMeanScore !== null ? `Score Δ ${(shockedMeanScore - baseMeanScore).toFixed(2)} pts` : "Live Shock",
            detail: "Lưu ý: thay đổi riêng LGD làm tăng Expected Loss nhưng KHÔNG làm thay đổi Credit Score hay Score PSI.",
            sourceFile: "learning_lab/backend/visualizers.py",
            functionName: "simulate_psi_shock",
            lineRange: "L745-L830",
            datasetSplit: "Live Sensitivity API",
          },
        ]
      : [];

  const QUALITY_GATE_SCOPE_ROWS = [
    { gate: "Test AUC ≥ 0.75", verifies: "Khả năng phân biệt Good/Bad tối thiểu trên regression benchmark Test (n=2,000)", does_not_verify: "Không thay thế Out-of-Time (OOT) validation qua chu kỳ kinh tế" },
    { gate: "Test KS ≥ 0.35", verifies: "Khoảng cách phân tách cực đại giữa CDF(Bad) và CDF(Good) trên Test", does_not_verify: "Không đảm bảo khả năng phân tách đồng đều trên nhóm Thin-File -9 (KS chỉ 0.0317)" },
    { gate: "Score PSI < 0.10", verifies: "Độ ổn định phân phối điểm giữa Train (6,000) và Test (2,000) cùng thời điểm", does_not_verify: "Không kiểm tra được trôi dạt theo thời gian thực vì thiếu Application Date" },
    { gate: "No Negative Coefs", verifies: "100% 13 hệ số β > 0 đồng chiều WoE (không còn Suppressor đảo dấu)", does_not_verify: "Không chứng minh quan hệ nhân quả giữa biến bureau và hành vi trả nợ" },
    { gate: "SHAP Additivity < 1e-6", verifies: "LinearExplainer tái dựng đúng PD của mô hình (sai số thực tế 2.22e-16)", does_not_verify: "Không thay thế kiểm toán công bằng nhân khẩu học (thiếu tuổi/giới tính/chủng tộc)" },
  ];

  return (
    <div className="space-y-12">
      <ChapterLearningHeader
        chapterId="ch12"
        objective="Hiểu từng bước tính PSI từ Reference vs Actual distribution, theo dõi đồng thời tác động của Feature Shock lên Score/PD/Approval/EL/PSI, kiểm toán phân khúc Thin-File (-9) và phạm vi kiểm chứng trung thực của 5 Quality Gates."
        dataContext={`FICO HELOC Train→Test Score PSI = ${Number(gov.score_psi.psi).toFixed(4)} (${gov.score_psi.status}) · Mô phỏng Feature Sensitivity trên Test (n=2,000)`}
        source="real_experiment"
        firstSectionId="ch12-psi"
        sections={[
          { id: "ch12-pedagogy", label: "Chuỗi giảng PSI & MRM" },
          { id: "ch12-psi", label: "Feature Shock & PSI Walkthrough" },
          { id: "ch12-thin", label: "Thin-File (-9) & Feature PSI" },
          { id: "ch12-audit", label: "5 Quality Gates & Phạm vi Kiểm chứng" },
        ]}
      />

      <SectionCard
        id="ch12-psi"
        title="Mô phỏng PSI & Feature-Level Adverse Sensitivity Testing (Không phải Macro Stress Testing)"
        source="live_simulation"
        allowFullscreen
      >
        <div className="flex flex-wrap gap-2 mb-3">
          <button
            type="button"
            onClick={() => {
              setEreShift(-5);
              setRevShift(10);
              setDelqShift(-3);
              setShockLgd(0.5);
            }}
            className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Preset: Moderate Deterioration
          </button>
          <button
            type="button"
            onClick={() => {
              setEreShift(-10);
              setRevShift(20);
              setDelqShift(-7);
              setShockLgd(0.55);
            }}
            className="rounded-md border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-2.5 py-1 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/40"
          >
            Preset: Severe Deterioration
          </button>
          <button
            type="button"
            onClick={runConstDemo}
            className="rounded-md border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 px-2.5 py-1 text-xs font-medium hover:bg-blue-50 dark:hover:bg-blue-950/40"
          >
            Kiểm thử Constant Shift (600 → 700)
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 text-xs">
          <label className="block">
            <span className="font-mono">ExternalRiskEstimate shift: {ereShift}</span>
            <input type="range" min={-20} max={10} step={1} value={ereShift} onChange={(e) => setEreShift(Number(e.target.value))} className="w-full mt-1" />
          </label>
          <label className="block">
            <span className="font-mono">RevBurden · {revShift} điểm %</span>
            <input type="range" min={-10} max={35} step={1} value={revShift} onChange={(e) => setRevShift(Number(e.target.value))} className="w-full mt-1" />
          </label>
          <label className="block">
            <span className="font-mono">NeverDelq · {delqShift} điểm %</span>
            <input type="range" min={-15} max={5} step={1} value={delqShift} onChange={(e) => setDelqShift(Number(e.target.value))} className="w-full mt-1" />
          </label>
          <label className="block">
            <span className="font-mono">Shocked LGD: {(shockLgd * 100).toFixed(0)}%</span>
            <input type="range" min={0.35} max={0.75} step={0.05} value={shockLgd} onChange={(e) => setShockLgd(Number(e.target.value))} className="w-full mt-1" />
          </label>
        </div>

        {constRes && (
          <div className="mb-4 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30 p-3 text-xs font-mono">
            <strong>Constant Distribution PSI Regression Check:</strong> 600 vs 600 → PSI = {constRes.constant_demo.unshifted.psi} ({constRes.constant_demo.unshifted.status}) | 600 vs 700 → PSI = {constRes.constant_demo.shifted_600_to_700.psi} ({constRes.constant_demo.shifted_600_to_700.status})
          </div>
        )}

        <p className="mb-4 text-sm">Thử chỉ thay LGD (tỷ lệ tổn thất khi vỡ nợ). Tổn thất kỳ vọng thay đổi, còn phân phối điểm và PSI giữ nguyên. Hai thanh tỷ lệ bên trái cộng theo điểm phần trăm, ví dụ 40% cộng 10 điểm thành 50%.</p>
        {shockError && <p role="alert">Không tải được mô phỏng. Hãy thử thay đổi tham số.</p>}
        {!shockRes && !shockError && <p role="status">Đang tính lại phân phối điểm…</p>}
        {shockRes && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <KpiTile label="Shocked Mean PD" value={(shockRes.shocked.mean_pd * 100).toFixed(2) + "%"} hint={`${shockRes.shocked.pd_uplift_bps} bps`} tone="warn" />
              <KpiTile label="Score PSI vs Base" value={shockRes.shocked.score_psi} hint={shockRes.shocked.psi_status} tone={shockRes.shocked.psi_status === "Drift" ? "bad" : shockRes.shocked.psi_status === "Monitor" ? "warn" : "good"} />
              <KpiTile label="EL / Loan (USD)" value={`$${shockRes.shocked.el_per_loan_usd}`} hint={`${shockRes.shocked.el_increase_pct}% vs Base`} tone="bad" />
              <KpiTile label="Shocked Approval" value={(shockRes.shocked.approval_rate * 100).toFixed(2) + "%"} hint={`Base ${(shockRes.baseline.approval_rate * 100).toFixed(2)}%`} />
              <KpiTile label="Train→Test Score PSI" value={gov.score_psi.psi} hint={gov.score_psi.status} tone="good" />
            </div>

            {/* Simultaneous 6-Dimension Feature Shock Impact Strip */}
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 text-xs font-mono">
              <div>
                <div className="text-[10px] font-sans uppercase text-slate-500">1. Feature Shift</div>
                <div className="font-semibold">ERE {ereShift} · Rev {revShift >= 0 ? "+" : ""}{revShift}pp</div>
              </div>
              <div>
                <div className="text-[10px] font-sans uppercase text-slate-500">2. Score Shift</div>
                <div className="font-semibold">
                  {baseMeanScore !== null && shockedMeanScore !== null
                    ? `${(shockedMeanScore - baseMeanScore) >= 0 ? "+" : ""}${(shockedMeanScore - baseMeanScore).toFixed(2)} pts`
                    : "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-sans uppercase text-slate-500">3. PD Shift</div>
                <div className="font-semibold text-amber-700 dark:text-amber-300">
                  {shockRes.shocked.pd_uplift_bps >= 0 ? "+" : ""}{shockRes.shocked.pd_uplift_bps} bps
                </div>
              </div>
              <div>
                <div className="text-[10px] font-sans uppercase text-slate-500">4. Approval Shift</div>
                <div className="font-semibold">
                  {((shockRes.shocked.approval_rate - shockRes.baseline.approval_rate) * 100).toFixed(2)} pp
                </div>
              </div>
              <div>
                <div className="text-[10px] font-sans uppercase text-slate-500">5. EL Shift</div>
                <div className="font-semibold text-rose-700 dark:text-rose-300">
                  {shockRes.shocked.el_increase_pct >= 0 ? "+" : ""}{shockRes.shocked.el_increase_pct}%
                </div>
              </div>
              <div>
                <div className="text-[10px] font-sans uppercase text-slate-500">6. PSI Shift</div>
                <div className="font-semibold text-[#0f4c81] dark:text-sky-300">
                  {shockRes.shocked.score_psi} ({shockRes.shocked.psi_status})
                </div>
              </div>
            </div>

            <PlotlyChart
              dark={dark}
              height={310}
              data={[
                { type: "histogram", name: "Baseline Score (Test)", x: shockRes.baseline.scores, opacity: 0.55, histnorm: "probability", marker: { color: "#2563eb" } },
                { type: "histogram", name: "Shocked Score", x: shockRes.shocked.scores, opacity: 0.55, histnorm: "probability", marker: { color: "#ef4444" } },
              ]}
              layout={{ barmode: "overlay", title: "Dịch chuyển Phân phối Điểm khi Biến Bureau Suy thoái", xaxis: { title: "Credit Score" }, yaxis: { title: "Tỷ trọng hồ sơ" } }}
              guide={{
                howToRead: `Trục ngang là điểm tín dụng (Credit Score); trục dọc là tỷ trọng hồ sơ trong từng dải điểm. Phân phối xanh dương là tập gốc trước cú sốc (Baseline Test); phân phối đỏ là tập sau khi bạn kéo thanh trượt gây sốc biến đầu vào.`,
                whatToLookFor: `Khi kéo thanh trượt cú sốc (ví dụ giảm ExternalRiskEstimate −10 điểm), toàn bộ khối hình chuông màu đỏ sẽ trượt lệch sang trái (vùng điểm thấp hơn), khiến hai vùng xanh–đỏ tách xa nhau và PSI tăng vọt.`,
                takeaway: `PSI đo trực tiếp mức độ "lệch pha" giữa 2 hình chuông này: < 0.10 là ổn định (Stable), 0.10–0.25 cần theo dõi (Watch), và ≥ 0.25 là dịch chuyển mạnh cần tái hiệu chuẩn hoặc huấn luyện lại mô hình.`,
              }}
            />

            {/* Interactive Input -> Formula -> Output PSI Calculator */}
            {psiBands && (
              <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#0f4c81] dark:text-sky-400">
                    Chọn dải điểm để xem đóng góp vào PSI
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold">
                      Tổng PSI ({psiBands.rows.length} dải) = {psiBands.total.toFixed(4)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPsiProvOpen(true)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#0f4c81] dark:border-sky-400 px-2 py-0.5 text-[11px] font-semibold text-[#0f4c81] dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50"
                    >
                      <Search className="h-3 w-3" />
                      Truy ngược PSI
                    </button>
                  </div>
                </div>
                <div className="grid gap-4 lg:grid-cols-2 items-start">
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                    <table className="w-full text-xs font-mono border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 font-sans">
                          <th className="px-2.5 py-1.5 text-left">Dải điểm</th>
                          <th className="px-2 py-1.5 text-right">Base p_i</th>
                          <th className="px-2 py-1.5 text-right">Shock q_i</th>
                          <th className="px-2.5 py-1.5 text-right">PSI_i</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {psiBands.rows.map((r, idx) => (
                          <tr
                            key={r.label}
                            onClick={() => setSelectedPsiBand(idx)}
                            className={`cursor-pointer ${
                              selectedPsiBand === idx
                                ? "bg-sky-50 dark:bg-sky-950/50 font-semibold"
                                : "hover:bg-slate-50 dark:hover:bg-slate-900"
                            }`}
                          >
                            <td className="px-2.5 py-1.5 font-sans text-[11px]"><button type="button" aria-pressed={idx === selectedPsiBand}>{r.label}</button></td>
                            <td className="px-2 py-1.5 text-right">{(r.p * 100).toFixed(2)}%</td>
                            <td className="px-2 py-1.5 text-right">{(r.q * 100).toFixed(2)}%</td>
                            <td className="px-2.5 py-1.5 text-right text-[#0f4c81] dark:text-sky-300">
                              {r.psiComp.toFixed(4)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {psiBands.rows[selectedPsiBand] && (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 space-y-2 text-xs">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Thay số cho dải: {psiBands.rows[selectedPsiBand].label}
                      </div>
                      <p>Trước · {psiBands.rows[selectedPsiBand].bCnt} / {shockRes.baseline.scores.length} hồ sơ → p ≈ {psiBands.rows[selectedPsiBand].p.toFixed(6)}</p>
                      <p>Sau · {psiBands.rows[selectedPsiBand].cCnt} / {shockRes.shocked.scores.length} hồ sơ → q ≈ {psiBands.rows[selectedPsiBand].q.toFixed(6)}</p>
                      <p className="rounded bg-sky-50 p-3 font-mono text-sm dark:bg-sky-950">
                        (q − p) × ln(q / p) ≈ ({psiBands.rows[selectedPsiBand].q.toFixed(6)} − {psiBands.rows[selectedPsiBand].p.toFixed(6)}) × ln({psiBands.rows[selectedPsiBand].q.toFixed(6)} / {psiBands.rows[selectedPsiBand].p.toFixed(6)}) ≈ <strong>{psiBands.rows[selectedPsiBand].psiComp.toFixed(6)}</strong>
                      </p>
                      <p className="leading-relaxed">
                        Chia điểm gốc của tập Test theo phân vị thành tối đa 10 dải rồi giữ nguyên mốc khi thay đổi dữ liệu.
                        Nếu tỷ trọng dưới 0.000001, nâng lên mức này để lấy log rồi chuẩn hóa mỗi cột về tổng 1.
                        Các mốc và kết quả hiển thị đã làm tròn. Tổng tính từ số gốc.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </SectionCard>

      <SectionCard id="ch12-pedagogy" title="Chuỗi giảng 12 bước: PSI, Feature Sensitivity & Model Risk Governance" source="real_experiment">
        <LessonFlow spec={dynamicLessonSpec} dark={dark} />
      </SectionCard>

      <SectionCard id="ch12-thin" title="Phân khúc Thin-File (-9), Fairness Scope & Feature PSI (Train vs Test)" source="real_experiment">
        <div className="space-y-4">
          <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20 p-3 text-xs">
            <strong>Fairness Scope Disclosure:</strong> {gov.fairness_audit.fairness_scope_note}
          </div>
          <DataTable rows={gov.fairness_audit.segment_parity_table} />
          <div className="space-y-5">
            <div>
              <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">PSI từng biến (Train vs Test)</h4>
              <DataTable rows={gov.feature_psi} />
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">Sensitivity Scenarios Cố định (Config)</h4>
              <DataTable rows={gov.feature_sensitivity} />
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        id="ch12-audit"
        title="5 Quality Gates, Giới hạn Dữ liệu & Kiểm toán Sai lệch Trung thực trong Repo"
        source="real_experiment"
      >
        <div className="space-y-5">
          <DataTable
            rows={gov.quality_gates}
            highlightPredicate={(r) => (r.passed ? "bg-emerald-50/40 dark:bg-emerald-950/20" : "bg-rose-50/50")}
          />

          <div>
            <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">
              Bảng Phạm vi Kiểm chứng của Từng Quality Gate (Xác minh gì &amp; Không xác minh gì)
            </h4>
            <DataTable rows={QUALITY_GATE_SCOPE_ROWS} />
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">
              Kiểm toán Minh bạch Các Sai lệch &amp; Vấn đề Kỹ thuật đã Xác minh (Không che giấu)
            </h4>
            <DataTable rows={gov.audit_discrepancies} />
          </div>

          <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20 p-3.5 text-xs space-y-1.5">
            <strong>Tuyên bố Giới hạn Quản trị (Non-Basel / Non-IFRS 9):</strong>
            <ul className="list-disc pl-5 space-y-1">
              <li>Không có Application Date → không thể thực hiện Out-of-Time (OOT) validation, Vintage, Roll-Rate hay DPD analysis.</li>
              <li>Không có cột EAD/LGD/Lãi suất thực tế và chuỗi kinh tế vĩ mô → không tuyên bố đạt chuẩn Basel II/III IRB hay IFRS 9 ECL.</li>
              <li>Tập Test (20%) đã được quan sát qua các vòng phát triển → báo cáo minh bạch là <em>regression evaluation benchmark</em>, không phải untouched blind holdout.</li>
            </ul>
          </div>
        </div>
      </SectionCard>

      <ChapterSummaryCard
        takeaways={[
          `Score PSI từ Train sang Test đạt ${Number(gov.score_psi.psi).toFixed(4)} (${gov.score_psi.status} < 0.10), nhưng cần nhớ đây là cùng khung thời gian nên không thay thế OOT.`,
          "Nhóm Thin-File (ExternalRiskEstimate = -9, n=113 trên Test) có AUC = 0.5159 và Approval Rate = 0% ở cutoff 640 → cần luồng thẩm định dữ liệu thay thế riêng.",
          "Feature Sensitivity Testing chỉ mô phỏng độ nhạy cục bộ (không phải Macro Stress Testing), và cả 5 Quality Gates đều có phạm vi giới hạn rõ ràng (Non-Basel / Non-IFRS 9).",
        ]}
        provenanceNote="Mọi số liệu Score PSI (0.0048), Feature PSI, Thin-File Parity và 5 Quality Gates đọc trực tiếp từ lab_bundle.json và src/credit_scorecard/math_reference.py."
        tryYourself="Bấm Preset 'Severe Deterioration' rồi kéo riêng thanh Shocked LGD để thấy LGD làm thay đổi EL nhưng giữ nguyên Score PSI."
        teachBack="Xây xong mô hình mới là một nửa câu chuyện; nửa còn lại là giám sát và quản trị rủi ro mô hình. Ta đo PSI để phát hiện phân phối điểm có trượt khỏi chuẩn không (Train→Test là 0.0048 — ổn định, <0.10), mô phỏng độ nhạy khi hồ sơ khách hàng xấu đi, và soi riêng nhóm Thin-File (-9, 113 khách trên Test) có AUC chỉ 0.5159 và tỷ lệ duyệt 0% ở cutoff 640 để thiết kế luồng thẩm định riêng. Cuối cùng, ta luôn trung thực về giới hạn dữ liệu: FICO HELOC thiếu ngày vay (OOT), thiếu EAD/LGD thực và biến vĩ mô nên không tuyên bố đạt chuẩn Basel IRB hay IFRS 9."
        codeRefs={[
          { path: "src/credit_scorecard/math_reference.py:L243-L293", role: "psi_reference(): tính Population Stability Index với clipping chống log(0)" },
          { path: "src/credit_scorecard/decisioning.py:L341-L408", role: "run_feature_sensitivity_testing(): mô phỏng các kịch bản suy thoái cục bộ biến đầu vào" },
          { path: "src/credit_scorecard/decisioning.py:L410-L479", role: "audit_fairness_and_segment_parity(): kiểm toán nhóm Thin-File (-9) & phạm vi công bằng" },
          { path: "configs/scorecard_config.yaml:L40-L56", role: "Định nghĩa 5 Quality Gates (AUC, KS, ECE, Score PSI, Max Feature PSI)" },
        ]}
        nextStep="Chương 13: Kiểm tra cuối khóa 5 phần (Capstone, Find the Mistake, Tính tay, Teach-Back & Phỏng vấn DS Ngân hàng)."
      />

      <ValueProvenanceDrawer
        open={psiProvOpen}
        title="Truy ngược Population Stability Index (PSI)"
        subtitle={activeBand ? `Dải điểm ${activeBand.label} · PSI_i = ${activeBand.psiComp.toFixed(6)}` : undefined}
        levels={psiProvenanceLevels}
        onClose={() => setPsiProvOpen(false)}
      />
    </div>
  );
}
