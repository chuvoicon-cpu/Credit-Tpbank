import { lazy, Suspense, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { fetchScorecardXaiBundle, postSimulatePolicy } from "../api/client";
import { DataTable, KpiTile, SectionCard } from "../components/Common/Card";
import { KaTeXFormula } from "../components/Math/KaTeXFormula";
import { PlotlyChart } from "../components/Charts/PlotlyChart";
import { ChapterLearningHeader, ChapterSummaryCard } from "../components/Pedagogy/ChapterLearningBar";
import { LessonFlow, type LessonFlowSpec } from "../components/Pedagogy/LessonFlow";
import {
  ValueProvenanceDrawer,
  type ProvenanceLevel,
} from "../components/Visualizer/DataTransformationEngine";
import type { ScorecardXaiBundle } from "../types/lab";

const Surface3D = lazy(() =>
  import("../components/Charts/Surface3D").then((m) => ({ default: m.Surface3D }))
);

const LESSON_SPEC: LessonFlowSpec = {
  intuition:
    "Xếp hạng khách nào xấu hơn khách nào (AUC) thôi chưa đủ: ngân hàng còn cần xác suất PD khớp với tỷ lệ vỡ nợ thực tế để tính đúng quỹ dự phòng (EL) và biên lãi. Ngoài ra, dữ liệu FICO HELOC cân bằng 50% Bad, còn danh mục ngân hàng ngoài đời chỉ 5% Bad — nên ta phải dịch chuyển xác suất theo Định lý Bayes.",
  realExample:
    "Raw Champion WoE Logit tự hiệu chuẩn tốt hơn cả Platt và Isotonic trên Test (ECE=0.0182, HL p=0.4415). Khi dịch chuyển Prior từ 50% xuống 5%, tỷ lệ duyệt tối ưu theo điểm hòa vốn PD*=21.05% mở rộng từ 18.75% lên 87.80%.",
  definition:
    "Platt Scaling khớp logistic 1 chiều lên logit; Isotonic Regression khớp hàm bậc thang đơn điệu phi tham số trên Val; King-Zeng / Bayes Prior Correction cộng độ dịch chuyển log-odds khi giữ nguyên P(X|Y).",
  formulaLatex: String.raw`\mathrm{logit}(\mathrm{PD}_{\text{prod}}) = \mathrm{logit}(\mathrm{PD}_{\text{sample}}) + \ln\frac{\pi_{\text{prod}}}{1-\pi_{\text{prod}}} - \ln\frac{\pi_{\text{sample}}}{1-\pi_{\text{sample}}}`,
  symbols: [
    { sym: String.raw`\pi_{\text{sample}}`, desc: "Tỷ lệ vỡ nợ trong tập huấn luyện (0.50)." },
    { sym: String.raw`\pi_{\text{prod}}`, desc: "Tỷ lệ vỡ nợ thực tế ngoài danh mục (vd: 0.05 hoặc 0.15)." },
    { sym: String.raw`\mathrm{ECE}`, desc: "Expected Calibration Error — sai lệch trung bình có trọng số giữa mean PD và observed DR." },
  ],
  manualCalc: [
    "Khách hàng có PD mẫu (sample 50%) = 0.50 → logit = ln(0.5/0.5) = 0.",
    "Đổi sang danh mục thực tế 5% (π_prod = 0.05): shift = ln(0.05/0.95) - ln(0.5/0.5) = -2.9444.",
    "logit_prod = 0 - 2.9444 = -2.9444 → PD_prod = σ(-2.9444) = 5.0% (khớp hoàn hảo!).",
  ],
  simulationRef: "Điều chỉnh Cutoff, Portfolio Prior (5%–50%), LGD, Margin và EAD ở bộ mô phỏng bên dưới để xem lợi nhuận và bề mặt lợi nhuận 3D.",
  codePath: "src/credit_scorecard/decisioning.py",
  codeStart: 72,
  codeEnd: 252,
  helocResult:
    "Val-locked cutoff Score ≥ 640 trên điểm nguyên production (Integer Scorecard) duyệt 353/2,000 (17.65%), đạt Test Exp Profit +$85.70/app và Realized Profit +$72.15/app (EL/Approved = $564.04). Nếu dùng điểm PDO liên tục trước làm tròn, 6 hồ sơ sát biên (639.5–640.0) làm tăng lượt duyệt lên 359/2,000 (+$85.91 / +$75.75 / $569.50). Phân hạng A–E đạt Wilson 95% CI không chồng lấn: A (13.88%) → B (27.63%) → C (56.66%) → D (76.53%) → E (86.45%).",
  businessMeaning:
    "Phân biệt cực kỳ quan trọng hai mẫu số: EL/Approved ($564.04 trên điểm nguyên) chia cho số người ĐƯỢC DUYỆT (N_approved = 353), còn Expected Profit/App ($85.70) và Realized Profit/App ($72.15) chia cho TỔNG HỒ SƠ NỘP VÀO (N_total = 2,000) để so sánh công bằng giữa các mức cutoff khác nhau.",
  commonPitfalls: [
    "Kết luận HL p=0.44 là 'chứng minh mô hình hiệu chuẩn hoàn hảo' (sai: fail-to-reject không phải chứng minh H0).",
    "Nhầm lẫn Grade B (610–639, nhãn config 'Approve') với Active Economic Cutoff (Score >= 640) ở mẫu 50%.",
  ],
  quiz: {
    question: "Khi dùng Bayes / King-Zeng Prior Correction từ 50% xuống 5%, ROC-AUC của mô hình thay đổi thế nào?",
    options: [
      "ROC-AUC tăng mạnh vì PD giảm",
      "ROC-AUC giữ nguyên hoàn toàn vì phép cộng hằng số lên logit là phép biến đổi đơn điệu bảo toàn thứ tự xếp hạng",
      "ROC-AUC giảm xuống 0.5",
      "Cần train lại cây quyết định",
    ],
    correctIndex: 1,
    explanation: "test_pdo_scaling_prior_correction_and_expected_loss kiểm chứng argsort(p_sample) == argsort(p_prod), nên AUC bất biến.",
  },
};

export default function Ch10CalibrationDecision({ dark }: { dark: boolean }) {
  const [bundle, setBundle] = useState<ScorecardXaiBundle | null>(null);
  const [cutoff, setCutoff] = useState(640);
  const [prior, setPrior] = useState(0.5);
  const [lgd, setLgd] = useState(0.45);
  const [margin, setMargin] = useState(0.12);
  const [ead, setEad] = useState(10000);
  const [sim, setSim] = useState<Record<string, any> | null>(null);
  const [profitProvOpen, setProfitProvOpen] = useState(false);

  useEffect(() => {
    fetchScorecardXaiBundle().then(setBundle);
  }, []);

  useEffect(() => {
    let active = true;
    setSim(null);
    postSimulatePolicy({ cutoff, target_prior: prior, lgd, margin, ead })
      .then(result => { if (active) setSim(result); })
      .catch(() => { if (active) setSim({ error: true }); });
    return () => { active = false; };
  }, [cutoff, prior, lgd, margin, ead]);

  if (!bundle) {
    return <div className="p-6 text-xs font-mono text-slate-500">Đang tải dữ liệu Calibration & Decisioning...</div>;
  }

  const cd = bundle.calibration_decisioning;
  const contRef = cd.champion_continuous_pdo_reference;
  const isRepoDefaultSim = cutoff === 640 && prior === 0.5 && lgd === 0.45 && margin === 0.12 && ead === 10000;

  const profitProvenanceLevels: ProvenanceLevel[] = sim?.metrics
    ? [
        {
          stage: "Bước 4 · Expected & Realized Profit / Applicant (Mẫu số N_total)",
          label: `Expected Profit = $${sim.metrics.expected_profit_per_app_usd} · Realized = $${sim.metrics.realized_profit_per_app_usd}`,
          value: `$${sim.metrics.expected_profit_per_app_usd} / app`,
          formulaLatex: String.raw`\mathrm{ExpProfit/App} = \frac{\sum_{i \in \text{Approved}} \mathrm{EAD}\cdot\left[(1 - \mathrm{PD}_i)\cdot m - \mathrm{PD}_i\cdot \mathrm{LGD}\right]}{N_{\text{total}} = ${sim.metrics.n_total}} = \$${sim.metrics.expected_profit_per_app_usd}`,
          detail: `Chia cho toàn bộ ${sim.metrics.n_total} hồ sơ nộp vào để so sánh công bằng giữa cutoff duyệt nhiều và cutoff duyệt ít. (Realized Profit thay PD_i bằng nhãn vỡ nợ thực y_i trên mẫu 50%).`,
          inputs: {
            n_approved: sim.metrics.approved_cnt,
            n_total: sim.metrics.n_total,
            ead,
            lgd,
            margin,
          },
          sourceFile: "learning_lab/backend/visualizers.py",
          functionName: "simulate_policy",
          lineRange: "L675-L742",
          datasetSplit: "Test (n=2,000, Integer Scorecard)",
          sourceWarning: isRepoDefaultSim
            ? undefined
            : "Kết quả live_simulation với tham số giả định bạn vừa điều chỉnh (FICO HELOC không có EAD/LGD thực quan sát).",
        },
        {
          stage: "Bước 3 · Expected Loss / Approved (Mẫu số N_approved)",
          label: `EL / Approved = $${sim.metrics.el_per_approved_usd}`,
          value: `$${sim.metrics.el_per_approved_usd}`,
          formulaLatex: String.raw`\mathrm{EL/Approved} = \overline{\mathrm{PD}}_{\text{approved}} \times \mathrm{LGD} \times \mathrm{EAD} = ${(sim.metrics.approved_mean_pd_adjusted * 100).toFixed(2)}\% \times ${(lgd * 100).toFixed(0)}\% \times \$${ead.toLocaleString()} = \$${sim.metrics.el_per_approved_usd}`,
          detail: `Chỉ tính trên ${sim.metrics.approved_cnt} khách hàng ĐƯỢC DUYỆT (Score ≥ ${cutoff}) sau khi đã điều chỉnh Prior = ${(prior * 100).toFixed(0)}%.`,
          sourceFile: "src/credit_scorecard/decisioning.py",
          functionName: "evaluate_cost_sensitive_cutoffs",
          lineRange: "L145-L215",
          datasetSplit: "Test (n=2,000)",
        },
        {
          stage: "Bước 2 · Ngưỡng hòa vốn Break-even PD*",
          label: `PD* = ${(sim.metrics.breakeven_pd * 100).toFixed(2)}%`,
          value: `${(sim.metrics.breakeven_pd * 100).toFixed(2)}%`,
          formulaLatex: String.raw`\mathrm{PD}^* = \frac{m}{m + \mathrm{LGD}} = \frac{${margin.toFixed(2)}}{${margin.toFixed(2)} + ${lgd.toFixed(2)}} = ${(sim.metrics.breakeven_pd * 100).toFixed(2)}\%`,
          detail: "Hồ sơ chỉ sinh lãi kỳ vọng dương khi PD sau hiệu chỉnh Prior nhỏ hơn PD*.",
          sourceFile: "src/credit_scorecard/math_reference.py",
          functionName: "expected_loss_and_profit",
          lineRange: "L295-L330",
          datasetSplit: "Economic Formula",
        },
        {
          stage: "Bước 1 · Quy ước Điểm Nguyên Production vs PDO Liên tục",
          label: "Đồng nhất tuyệt đối giữa bảng Cache và Live Simulator",
          value: `Integer Score ≥ ${cutoff} (${sim.metrics.approved_cnt} duyệt)`,
          detail:
            "Production Scorecard dùng điểm nguyên đã làm tròn (ScoreCardPoints.transform). Tại cutoff 640 (50% prior): Integer duyệt 353 ($85.70 / $72.15 / $564.04), còn Continuous PDO trước làm tròn duyệt 359 ($85.91 / $75.75 / $569.50) do 6 hồ sơ nằm trong [639.5, 640.0).",
          sourceFile: "learning_lab/backend/cache_builder.py",
          functionName: "build_lab_bundle",
          lineRange: "L590-L650",
          datasetSplit: "Val-locked Cutoff → Test Eval",
        },
      ]
    : [];

  return (
    <div className="space-y-12">
      <ChapterLearningHeader
        chapterId="ch10"
        objective="Tách bạch 3 khái niệm cốt lõi thường bị trộn lẫn trong ngân hàng: (1) Hiệu chuẩn xác suất PD (Calibration & Prior Shift), (2) Phân hạng rủi ro Risk Grade A–E, và (3) Chính sách Ngưỡng Kinh tế (Economic Cutoff) với hai mẫu số N_approved vs N_total rõ ràng."
        dataContext="Champion Integer Scorecard trên Test (n=2,000, Val-locked Cutoff ≥ 640) · Đồng nhất 100% giữa bảng Cache và Live Simulator"
        source={isRepoDefaultSim ? "real_experiment" : "live_simulation"}
        firstSectionId="ch10-cal"
        sections={[
          { id: "ch10-pedagogy", label: "Chuỗi giảng & 3 khái niệm" },
          { id: "ch10-cal", label: "1. PD Calibration & Brier" },
          { id: "ch10-sim", label: "2. Economic Cutoff & 3D Profit" },
          { id: "ch10-grades", label: "3. Risk Grades A–E & Policy" },
        ]}
      />

      {/* 3-Concept Clear Separation Banner */}
      <div className="grid gap-3 md:grid-cols-3 text-xs">
        <div className="rounded-xl border border-sky-200/80 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/25 p-3.5 space-y-1">
          <div className="font-bold text-[#0f4c81] dark:text-sky-300">1. PD Calibration &amp; Prior Shift</div>
          <p className="text-slate-700 dark:text-slate-300">
            Đảm bảo xác suất PD khớp tỷ lệ vỡ nợ thực tế (ECE = 0.0182) và dịch chuyển từ mẫu 50% sang danh mục thật (vd: 5%) theo Bayes mà không làm thay đổi AUC.
          </p>
        </div>
        <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/25 p-3.5 space-y-1">
          <div className="font-bold text-indigo-800 dark:text-indigo-300">2. Risk Grade Policy (A–E)</div>
          <p className="text-slate-700 dark:text-slate-300">
            Phân nhóm hành chính theo <code>scorecard_config.yaml</code> (Grade A ≥640, B 610–639, C 580–609, D 550–579, E &lt;550) giúp theo dõi danh mục theo bậc rủi ro.
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/25 p-3.5 space-y-1">
          <div className="font-bold text-emerald-800 dark:text-emerald-300">3. Economic Cutoff Policy</div>
          <p className="text-slate-700 dark:text-slate-300">
            Chọn ngưỡng tối đa hóa lợi nhuận kỳ vọng trên Validation (<code>Score ≥ 640</code>) theo giả định EAD/LGD/Margin, khóa cứng rồi đánh giá 1 lần trên Test.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/25 p-4 text-xs text-slate-700 dark:text-slate-200 space-y-1.5">
        <div className="font-semibold text-amber-900 dark:text-amber-300">
          Phân biệt Quy trình Khóa Ngưỡng (Val → Test), Chính sách Phân hạng A–E và Giả định Mô phỏng
        </div>
        <p>
          • <strong>Khóa ngưỡng chống rò rỉ:</strong> Ngưỡng kinh tế tối ưu (<code>Score ≥ 640</code>) được tìm trên tập <strong>Validation (n=2,000)</strong>, sau đó khóa cố định và mới đánh giá trên tập <strong>Test (n=2,000)</strong>.
        </p>
        <p>
          • <strong>Phân biệt 2 chính sách khác nhau:</strong> Hạng rủi ro A–E trong <code>scorecard_config.yaml</code> xếp <strong>Grade B (610–639)</strong> vào nhóm Approve. Ví dụ, hồ sơ 620 điểm thuộc hạng B nhưng nhận Reject theo ngưỡng kinh tế <strong>Score ≥ 640</strong>. Các tham số <code>EAD, LGD, Margin, Prior</code> trong bộ kéo mô phỏng là <em>giả định minh họa</em> vì FICO HELOC không có EAD/LGD thực quan sát.
        </p>
      </div>

      <SectionCard id="ch10-cal" title="Hiệu chuẩn Xác suất (Raw vs Platt vs Isotonic) & Phân rã Murphy Brier" source="real_experiment">
        <div className="space-y-5">
          <div className="space-y-4">
            <DataTable rows={cd.calibrators} />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <KpiTile label="Brier Score" value={cd.murphy_brier.brier_score.toFixed(4)} />
              <KpiTile label="Reliability (↓tốt)" value={cd.murphy_brier.brier_reliability.toFixed(4)} tone="good" />
              <KpiTile label="Resolution (↑tốt)" value={cd.murphy_brier.brier_resolution.toFixed(4)} tone="accent" />
              <KpiTile label="Uncertainty" value={cd.murphy_brier.brier_uncertainty.toFixed(4)} />
            </div>
          </div>
          <PlotlyChart
            dark={dark}
            height={300}
            data={[
              {
                type: "scatter",
                mode: "lines+markers",
                name: "Predicted Mean PD",
                x: cd.decile_calibration.map((r) => r.decile),
                y: cd.decile_calibration.map((r) => r.mean_pd),
                line: { color: "#2563eb" },
              },
              {
                type: "scatter",
                mode: "lines+markers",
                name: "Observed Default Rate",
                x: cd.decile_calibration.map((r) => r.decile),
                y: cd.decile_calibration.map((r) => r.observed_dr),
                line: { color: "#10b981" },
              },
            ]}
            layout={{ title: "Decile Calibration Curve (Test Set)", xaxis: { title: "Decile (1=Rủi ro cao nhất, 10=An toàn nhất)" }, yaxis: { title: "Default Rate" } }}
            guide={{
              howToRead: `Trục ngang chia 2,000 hồ sơ Test thành 10 nhóm (Decile) theo điểm rủi ro: Decile 1 là nhóm rủi ro cao nhất, Decile 10 là nhóm an toàn nhất. Đường xanh dương là PD trung bình mô hình dự đoán; đường xanh lá là tỷ lệ vỡ nợ thực tế quan sát được.`,
              whatToLookFor: `Hai đường xanh dương và xanh lá càng ôm sát trùng khít vào nhau trên cả 10 nhóm thì mô hình càng hiệu chuẩn (calibrated) tốt — tức là nói "PD = 30%" thì thực tế cũng xấp xỉ 30% vỡ nợ.`,
              takeaway: `Trong định giá khoản vay và tính tổn thất kỳ vọng EL = PD × LGD × EAD, xếp hạng đúng (AUC cao) là chưa đủ — PD dự báo phải khớp với tỷ lệ vỡ nợ thực tế như đường cong này.`,
            }}
          />
        </div>
      </SectionCard>

      <SectionCard
        id="ch10-sim"
        title="Mô phỏng Chính sách Tín dụng & Bề mặt Lợi nhuận 3D (LGD × Margin)"
        source="live_simulation"
        allowFullscreen
      >
        <div className="mb-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-3.5 space-y-2">
          <div className="text-xs font-bold text-[#0f4c81] dark:text-sky-300">
            Công thức Kinh tế Học &amp; Hiệu chỉnh Tỷ lệ Vỡ nợ Nền (Prior Shift) áp dụng cho các thanh trượt bên dưới
          </div>
          <div className="grid gap-2.5 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-2.5 py-2 space-y-1">
              <KaTeXFormula
                block
                latex={String.raw`\mathrm{PD}^* = \frac{M}{M + \mathrm{LGD}} = \frac{${margin.toFixed(2)}}{${margin.toFixed(2)} + ${lgd.toFixed(2)}} = ${((margin / (margin + lgd)) * 100).toFixed(2)}\%`}
              />
              <KaTeXFormula
                block
                latex={String.raw`\mathrm{EL}_i = \mathrm{PD}_i \cdot \mathrm{LGD} \cdot \mathrm{EAD}`}
              />
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-2.5 py-1.5">
              <KaTeXFormula
                block
                latex={String.raw`\operatorname{logit}(\mathrm{PD}_{\text{new}}) = \operatorname{logit}(\mathrm{PD}_{\text{sample}}) + \ln\!\left(\frac{\pi_1}{1-\pi_1}\cdot\frac{1-\pi_0}{\pi_0}\right)`}
              />
            </div>
          </div>
          <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
            <strong>Phân biệt 2 mẫu số quan trọng:</strong> <span className="font-mono">EL / Khách duyệt</span> chia trên số hồ sơ được duyệt (<code>N_approved</code>), còn{" "}
            <span className="font-mono">Expected / Realized Profit / Đơn</span> chia trên toàn bộ hồ sơ nộp vào (<code>N_total = 2,000</code>) để phản ánh đúng chi phí cơ hội khi siết ngưỡng quá chặt.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 mb-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 text-xs">
          <label className="block">
            <span className="font-mono font-semibold">Score Cutoff: {cutoff}</span>
            <input type="range" min={520} max={680} step={5} value={cutoff} onChange={(e) => setCutoff(Number(e.target.value))} className="w-full mt-1" />
          </label>
          <label className="block">
            <span className="font-mono font-semibold">Portfolio Prior: {(prior * 100).toFixed(0)}%</span>
            <input type="range" min={0.02} max={0.5} step={0.01} value={prior} onChange={(e) => setPrior(Number(e.target.value))} className="w-full mt-1" />
          </label>
          <label className="block">
            <span className="font-mono font-semibold">LGD: {(lgd * 100).toFixed(0)}%</span>
            <input type="range" min={0.2} max={0.75} step={0.05} value={lgd} onChange={(e) => setLgd(Number(e.target.value))} className="w-full mt-1" />
          </label>
          <label className="block">
            <span className="font-mono font-semibold">Good Margin: {(margin * 100).toFixed(0)}%</span>
            <input type="range" min={0.04} max={0.24} step={0.01} value={margin} onChange={(e) => setMargin(Number(e.target.value))} className="w-full mt-1" />
          </label>
          <label className="block">
            <span className="font-mono font-semibold">EAD ($): {ead.toLocaleString()}</span>
            <input type="range" min={2000} max={25000} step={1000} value={ead} onChange={(e) => setEad(Number(e.target.value))} className="w-full mt-1" />
          </label>
        </div>

        {sim?.error ? <p role="alert">Không thể mô phỏng. Hãy điều chỉnh tham số để thử lại.</p>
          : !sim ? <p role="status">Đang tính kết quả…</p> : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              <KpiTile label="Approval Rate" value={(sim.metrics.approval_rate * 100).toFixed(2) + "%"} hint={`${sim.metrics.approved_cnt} / ${sim.metrics.n_total}`} tone="accent" />
              <KpiTile label="Approved Mean PD" value={(sim.metrics.approved_mean_pd_adjusted * 100).toFixed(2) + "%"} hint="Sau Prior Shift" />
              <KpiTile label="Break-even PD*" value={(sim.metrics.breakeven_pd * 100).toFixed(2) + "%"} tone="warn" />
              <KpiTile label="EL / Approved" value={`$${Number(sim.metrics.el_per_approved_usd).toFixed(2)}`} hint="Mẫu số: N_approved" />
              <KpiTile
                label="Expected Profit / App"
                value={`$${Number(sim.metrics.expected_profit_per_app_usd).toFixed(2)}`}
                hint="Mẫu số: N_total (2,000)"
                tone={sim.metrics.expected_profit_per_app_usd >= 0 ? "good" : "bad"}
              />
              <KpiTile
                label="Realized Profit / App"
                value={`$${Number(sim.metrics.realized_profit_per_app_usd).toFixed(2)}`}
                hint="Mẫu số: N_total (mẫu 50%)"
                tone={sim.metrics.realized_profit_per_app_usd >= 0 ? "good" : "bad"}
              />
              <KpiTile label="Prior Opt Approval" value={(sim.metrics.prior_breakeven_approval_rate * 100).toFixed(1) + "%"} hint="Tại adj_PD ≤ PD*" tone="good" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3.5 py-2 text-xs">
              <span>
                <strong>Quy ước điểm:</strong> Integer Scorecard (Production) — khớp 100% với bảng Kinh tế Học bên dưới tại cấu hình gốc (640 / 50% / 45% / 12% / $10,000).
              </span>
              <button
                type="button"
                onClick={() => setProfitProvOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#0f4c81] dark:border-sky-400 px-2.5 py-1 text-[11px] font-semibold text-[#0f4c81] dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50"
              >
                <Search className="h-3.5 w-3.5" />
                Truy ngược Expected Profit &amp; Mẫu số
              </button>
            </div>

            <div className="space-y-5">
              <div className="space-y-3">
                <h4 className="text-xs font-semibold uppercase text-slate-500">So sánh Kinh tế Học trên Test (Val-locked Cutoff — Champion dùng Điểm Nguyên)</h4>
                <DataTable rows={cd.economic_comparison ?? []} />
                {contRef && (
                  <div className="rounded-lg border border-sky-200/80 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/20 p-3 text-[11.5px] leading-relaxed">
                    <strong>Đối chiếu Điểm Nguyên (Production) vs Điểm PDO Liên tục:</strong>{" "}
                    Điểm nguyên duyệt <code>353/2,000 (17.65%)</code> → Exp <code>+$85.70</code> / Realized <code>+$72.15</code> / EL <code>$564.04</code>.{" "}
                    Điểm PDO liên tục trước làm tròn duyệt <code>{String(contRef.test_approved_cnt)}/2,000 ({(Number(contRef.test_approval_rate) * 100).toFixed(2)}%)</code> → Exp <code>+${String(contRef.test_expected_profit_per_app_usd)}</code> / Realized <code>+${String(contRef.test_realized_profit_per_app_usd)}</code> / EL <code>${String(contRef.test_el_per_approved_usd)}</code>{" "}
                    (chênh 6 hồ sơ nằm sát biên <code>[639.5, 640.0)</code>).
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase text-slate-500">Kịch bản Prior Shift Thực nghiệm (50% → 15% → 5%)</h4>
                <DataTable rows={cd.prior_correction ?? []} />
              </div>

              <Suspense fallback={<div className="h-[340px] flex items-center justify-center text-xs font-mono">Đang nạp 3D Profit Surface...</div>}>
                <Surface3D
                  x={sim.surface_3d.x}
                  y={sim.surface_3d.y}
                  z={sim.surface_3d.z}
                  xLabel={sim.surface_3d.x_label}
                  yLabel={sim.surface_3d.y_label}
                  zLabel={sim.surface_3d.z_label}
                  dark={dark}
                  height={360}
                  guide={{
                    howToRead: `Bề mặt 3D thể hiện Lợi nhuận kỳ vọng trên mỗi hồ sơ (${sim.surface_3d.z_label}, trục đứng Z) khi đồng thời thay đổi LGD (${sim.surface_3d.x_label}) và Biên lãi Margin (${sim.surface_3d.y_label}) tại ngưỡng cắt Score ≥ ${cutoff} hiện tại.`,
                    whatToLookFor: `Góc có Margin cao và LGD thấp vươn cao nhất (lãi lớn); ngược lại khi LGD tăng hoặc Margin co hẹp, mặt phẳng nghiêng dốc xuống vùng hòa vốn hoặc thua lỗ (âm).`,
                    takeaway: `Cùng một mô hình Scorecard nhưng chính sách phê duyệt tối ưu phụ thuộc mạnh vào giả định tài chính (LGD, Margin, Prior) — đó là lý do ngưỡng duyệt vay phải gắn chặt với bài toán lợi nhuận của từng sản phẩm tín dụng.`,
                  }}
                />
              </Suspense>
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard id="ch10-pedagogy" title="Chuỗi giảng 12 bước: Calibration, Prior Shift & Cutoff Policy" source="real_experiment">
        <LessonFlow spec={LESSON_SPEC} dark={dark} />
      </SectionCard>

      <SectionCard
        id="ch10-grades"
        title="Phân hạng Rủi ro A–E (Wilson 95% CI) & Phân biệt Policy Rules"
        source="real_experiment"
      >
        <div className="space-y-4">
          <DataTable rows={cd.risk_grades_ci} />
          <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 p-3 text-xs leading-relaxed">
            <strong>Lưu ý phân biệt Policy Rule:</strong> Trong <code className="font-mono">configs/scorecard_config.yaml</code>, khung Risk Grades quy ước hạng A (≥640) & B (610–639) là <em>Approve</em> ở bối cảnh danh mục thông thường. Tuy nhiên khi tối ưu hóa chi phí trên tập FICO HELOC cân bằng 50% Bad (<code className="font-mono">PD* = 21.05%</code>), Grade B có tỷ lệ vỡ nợ thực tế <code className="font-mono">27.63% &gt; 21.05%</code> trên Test. Tập Validation đã xác định ngưỡng <strong>Score ≥ 640 (chỉ Grade A)</strong> để tối đa hóa lợi nhuận.
          </div>
        </div>
      </SectionCard>

      <ChapterSummaryCard
        takeaways={[
          "Raw Champion WoE Logit tự hiệu chuẩn tốt (Test ECE = 0.0182, Brier = 0.1846) — không cần Platt hay Isotonic vì không cải thiện trên Test.",
          "Champion dùng điểm nguyên production (Score ≥ 640 khóa từ Validation) duyệt 353/2,000 (17.65%), cho Expected Profit +$85.70/app, Realized Profit +$72.15/app (mẫu số 2,000) và EL/Approved $564.04 (mẫu số 353) — khớp 100% giữa bảng cache và bộ mô phỏng live.",
          "Không trộn lẫn Risk Grade Policy (Grade B 610–639 ghi 'Approve' trong config) với Economic Cutoff Policy (Score ≥ 640 tối ưu trên mẫu 50% Bad).",
        ]}
        provenanceNote="Nhấn 'Truy ngược Expected Profit & Mẫu số' để mở Provenance Drawer kiểm tra công thức EAD/LGD/Margin và đối chiếu điểm nguyên vs PDO liên tục."
        tryYourself="Giảm thanh Portfolio Prior từ 50% xuống 5% và xem Prior Opt Approval nhảy từ ~18% lên ~88% nhờ hiệu chỉnh Bayes."
        teachBack="Xếp hạng đúng là chưa đủ: muốn tính lãi/lỗ bằng tiền, xác suất vỡ nợ dự báo phải trùng khớp với thực tế (Calibration — Champion đạt ECE 0.0182 rất thấp). Với giả định biên lãi 12% và LGD 45%, ngưỡng hòa vốn là PD* = 21.05%. Ta khóa ngưỡng tối ưu Score ≥ 640 trên tập Validation rồi kiểm chứng lạnh lùng trên Test: duyệt 353/2,000 hồ sơ (17.65%), lãi kỳ vọng +$85.70/đơn (thực tế +$72.15/đơn). Còn khi mang ra ngân hàng thật có tỷ lệ vỡ nợ nền chỉ 5% thay vì 50%, ta dùng công thức Bayes Prior Shift để dịch lại PD trước khi đặt cutoff mới."
        codeRefs={[
          { path: "src/credit_scorecard/decisioning.py:L25-L70", role: "compare_pd_calibrators(): so sánh Raw Logit vs Platt Scaling vs Isotonic Regression" },
          { path: "src/credit_scorecard/decisioning.py:L72-L220", role: "cost_sensitive_cutoff_analysis(), select_optimal_cutoff_on_val() & compare_models_economic_value()" },
          { path: "src/credit_scorecard/decisioning.py:L222-L340", role: "evaluate_pd_prior_correction_scenarios() & validate_risk_grades_with_ci() (Wilson 95% CI)" },
          { path: "src/credit_scorecard/math_reference.py:L323-L451", role: "calibration_metrics_reference(), pd_prior_correction_reference() & expected_loss_profit_reference()" },
        ]}
        nextStep="Chương 11: Giải thích mô hình bằng Linear SHAP, PDP/ICE tách biệt và Adverse Reason Codes."
      />

      <ValueProvenanceDrawer
        open={profitProvOpen}
        title="Truy ngược Expected Profit, Realized Profit & EL/Approved"
        subtitle={`Cutoff ≥ ${cutoff} · Prior ${(prior * 100).toFixed(0)}% · LGD ${(lgd * 100).toFixed(0)}% · Margin ${(margin * 100).toFixed(0)}% · EAD $${ead.toLocaleString()}`}
        levels={profitProvenanceLevels}
        onClose={() => setProfitProvOpen(false)}
      />
    </div>
  );
}
