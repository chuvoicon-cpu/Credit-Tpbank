import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { fetchScorecardXaiBundle } from "../api/client";
import { DataTable, KpiTile, SectionCard } from "../components/Common/Card";
import { PlotlyChart } from "../components/Charts/PlotlyChart";
import { ChapterLearningHeader, ChapterSummaryCard } from "../components/Pedagogy/ChapterLearningBar";
import { LessonFlow, type LessonFlowSpec } from "../components/Pedagogy/LessonFlow";
import {
  ValueProvenanceDrawer,
  type ProvenanceLevel,
} from "../components/Visualizer/DataTransformationEngine";
import type { ScorecardXaiBundle } from "../types/lab";

const LESSON_SPEC: LessonFlowSpec = {
  intuition:
    "Khi từ chối vay, ngân hàng phải trả lời câu hỏi: 'Cụ thể yếu tố nào đã đẩy rủi ro của tôi lên cao và bao nhiêu phần?'. SHAP mượn lý thuyết trò chơi hợp tác (Shapley Value) để chia công bằng tổng dự đoán log-odds về cho từng biến.",
  realExample:
    "Trên tập Test, LinearExplainer tái tạo lại đúng xác suất PD của Champion Scorecard với sai số tuyệt đối tối đa 2.22e-16 (chính xác tới độ chính xác số thực IEEE-754!).",
  definition:
    "SHAP phân rã log-odds thành giá trị nền φ0 cộng tổng đóng góp φj của từng biến; PDP biểu diễn ảnh hưởng biên trung bình của 1 biến; ICE vẽ đường phản ứng riêng cho từng khách hàng; Reason Codes lấy top biến bị hụt điểm nhiều nhất so với bin tốt nhất.",
  formulaLatex: String.raw`\mathrm{PD}(x) = \sigma\!\left(\phi_0 + \sum_{j=1}^{M} \phi_j(x)\right), \qquad \mathrm{Deficit}_j(x) = \max_b \mathrm{Points}_{j,b} - \mathrm{Points}_j(x)`,
  symbols: [
    { sym: String.raw`\phi_0`, desc: "Base log-odds kỳ vọng trên tập nền X_train." },
    { sym: String.raw`\phi_j(x)`, desc: "Đóng góp SHAP trên thang log-odds của biến j." },
    { sym: String.raw`\sigma(\cdot)`, desc: "Hàm Sigmoid chuyển tổng log-odds thành xác suất PD." },
  ],
  manualCalc: [
    "Lấy hồ sơ Prime Approval (95th pct): base log-odds φ0 = +0.142031.",
    "Cộng tổng 13 giá trị φj (đa số mang dấu âm mạnh do hồ sơ sạch) → tổng log-odds ≈ -2.289.",
    "Tính σ(-2.289) = 0.0920 — trùng khớp PD = 0.0920 của mô hình tới 2.22e-16.",
  ],
  simulationRef: "Chọn từng biến ở biểu đồ PDP/ICE và từng hồ sơ mẫu (Prime / Borderline / High-Risk / Thin-File) ở phần dưới để xem SHAP Waterfall & Reason Codes khớp Cutoff 640.",
  codePath: "src/credit_scorecard/explainability.py",
  codeStart: 87,
  codeEnd: 134,
  helocResult:
    "Top 3 biến theo Mean |SHAP| của Champion Scorecard (đọc trực tiếp từ bundle hiện tại) luôn dẫn đầu bởi MSinceMostRecentInqexcl7days, ExternalRiskEstimate và NetFractionRevolvingBurden, với sai số tái dựng xác suất tối đa 2.22e-16.",
  businessMeaning:
    "Đồ thị PDP/ICE tách biệt chứng minh Champion Scorecard tạo đường phản ứng bậc thang đơn điệu sạch sẽ, còn LightGBM có những điểm gãy phi đơn điệu ở vùng dữ liệu thưa.",
  commonPitfalls: [
    "Diễn giải SHAP là quan hệ NHÂN QUẢ (causality) — thực chất SHAP, IV và hệ số hồi quy chỉ đo liên kết dự báo (predictive association).",
    "Vẽ PDP của mô hình Challenger rồi lại dùng nó minh họa cho Champion Scorecard.",
  ],
  quiz: {
    question: "Nếu một khách hàng có điểm Credit Score = 603 (Risk Grade C, Manual Review theo bảng Grade), nhưng Active Economic Cutoff là >= 640, thì nhãn quyết định kinh tế (Cutoff Decision) phải là gì?",
    options: [
      "Approve",
      "Reject (vì 603 < 640)",
      "Luôn bằng Manual Review",
      "Không xác định",
    ],
    correctIndex: 1,
    explanation: "Ở mức cắt kinh tế Val-locked >= 640, mọi hồ sơ dưới 640 đều bị từ chối dưới quy tắc cutoff (còn 'Manual Review' là nhãn khung Risk Grade C 580–609).",
  },
};

export default function Ch11ExplainableAi({ dark }: { dark: boolean }) {
  const [bundle, setBundle] = useState<ScorecardXaiBundle | null>(null);
  const [pdpFeat, setPdpFeat] = useState("ExternalRiskEstimate");
  const [caseIdx, setCaseIdx] = useState(0);
  const [shapProvOpen, setShapProvOpen] = useState(false);

  useEffect(() => {
    fetchScorecardXaiBundle().then(setBundle);
  }, []);

  const dynamicLessonSpec = useMemo<LessonFlowSpec>(() => {
    const top3 = bundle?.explainability?.scorecard_shap_summary?.slice(0, 3) ?? [];
    if (top3.length === 0) return LESSON_SPEC;
    const summaryText = top3
      .map((r) => `${r.feature} (${Number(r.mean_abs_shap).toFixed(5)})`)
      .join(", ");
    return {
      ...LESSON_SPEC,
      helocResult: `Top 3 biến theo Mean |SHAP| của Champion Scorecard (từ bundle hiện tại trên Test): ${summaryText}. Sai số cộng tuyến tính tối đa = ${Number(bundle?.explainability?.shap_audit?.champion_max_prob_abs_error ?? 0).toExponential(2)}.`,
    };
  }, [bundle]);

  if (!bundle) {
    return <div className="p-6 text-xs font-mono text-slate-500">Đang tải SHAP & PDP/ICE...</div>;
  }

  const xai = bundle.explainability;
  const audit = xai.shap_audit;
  const pdpPair = xai.pdp_ice[pdpFeat];
  const localCase = xai.local_case_details[caseIdx];

  const grade = localCase?.risk_grade;
  const gradeDecision = localCase?.risk_grade_decision;

  // Build Beeswarm scatter traces for Scorecard
  const beeFeats = [...xai.beeswarm_scorecard.features].slice(0, 10).reverse();
  const beeX: number[] = [];
  const beeY: number[] = [];
  const beeColor: number[] = [];
  beeFeats.forEach((f, idx) => {
    const shaps = xai.beeswarm_scorecard.shap_values[f] ?? [];
    const woes = xai.beeswarm_scorecard.woe_values[f] ?? [];
    shaps.forEach((sv, j) => {
      beeX.push(sv);
      beeY.push(idx + (((j % 9) - 4) * 0.05));
      beeColor.push(woes[j] ?? 0);
    });
  });

  const sortedContribs = [...(localCase?.shap_contributions ?? [])].sort(
    (a, b) => Math.abs(b.shap_log_odds) - Math.abs(a.shap_log_odds)
  );
  const sumShap = sortedContribs.reduce((s, r) => s + Number(r.shap_log_odds ?? 0), 0);
  const reconstructedLogit = Number(localCase?.base_log_odds ?? 0) + sumShap;
  const reconstructedPd = 1 / (1 + Math.exp(-reconstructedLogit));

  const shapProvenanceLevels: ProvenanceLevel[] = localCase
    ? [
        {
          stage: "Cấp 4 · Quyết định Cutoff & Adverse Reason Codes",
          label: `Score = ${localCase.credit_score ?? "—"} · Cutoff Decision = ${localCase.cutoff_decision}`,
          value: localCase.cutoff_decision,
          detail: `Reason Codes (biến hụt điểm lớn nhất so với giỏ tối ưu): ${localCase.top_reason_codes ?? "—"}. Risk Grade: ${grade ?? "—"} (${gradeDecision ?? "—"}).`,
          sourceFile: "src/credit_scorecard/explainability.py",
          functionName: "generate_reason_codes",
          lineRange: "L135-L185",
          datasetSplit: `Test #${localCase.test_row_index}`,
        },
        {
          stage: "Cấp 3 · Tái dựng Xác suất PD từ Tổng SHAP",
          label: "Sigmoid(Base + Σ SHAP_j) = PD",
          value: `${(reconstructedPd * 100).toFixed(2)}%`,
          formulaLatex: String.raw`\mathrm{PD} = \sigma\!\left(${Number(localCase.base_log_odds ?? 0).toFixed(4)} + (${sumShap.toFixed(4)})\right) = \sigma(${reconstructedLogit.toFixed(4)}) = ${reconstructedPd.toFixed(6)}`,
          detail: `So với PD trực tiếp từ mô hình (${localCase.pd != null ? Number(localCase.pd).toFixed(6) : "—"}), sai số cộng toàn tập Test tối đa là ${Number(audit.champion_max_prob_abs_error).toExponential(2)}.`,
          inputs: {
            base_log_odds: Number(localCase.base_log_odds ?? 0),
            sum_shap_log_odds: Number(sumShap.toFixed(6)),
            reconstructed_logit: Number(reconstructedLogit.toFixed(6)),
          },
          sourceFile: "src/credit_scorecard/explainability.py",
          functionName: "compute_shap_explanations",
          lineRange: "L87-L134",
          datasetSplit: "Test (n=2,000)",
        },
        {
          stage: "Cấp 2 · Đóng góp từng biến trên thang Log-Odds",
          label: `Biến tác động mạnh nhất: ${sortedContribs[0]?.feature ?? "—"}`,
          value: sortedContribs[0]
            ? `${Number(sortedContribs[0].shap_log_odds) >= 0 ? "+" : ""}${Number(sortedContribs[0].shap_log_odds).toFixed(4)}`
            : "—",
          formulaLatex: String.raw`\phi_j(x) = \beta_j \cdot \left(\mathrm{WoE}_j(x) - \mathbb{E}[\mathrm{WoE}_j]\right)`,
          detail: "Với mô hình tuyến tính LinearExplainer (independent features), đóng góp SHAP của mỗi biến chính bằng độ dốc β_j nhân độ lệch WoE của khách hàng so với trung bình tập nền Train.",
          sourceFile: "src/credit_scorecard/explainability.py",
          functionName: "shap.LinearExplainer",
          lineRange: "L92-L118",
          datasetSplit: "Background: Train (n=6,000)",
        },
        {
          stage: "Cấp 1 · Giới hạn Nhân quả (Causal Limitation)",
          label: "Liên kết dự báo ≠ Quan hệ nhân quả",
          value: "Association only",
          detail: "SHAP đo đóng góp của biến vào log-odds dự đoán của mô hình trên phân phối dữ liệu quan sát, KHÔNG tự chứng minh can thiệp ngoài đời thực sẽ thay đổi tỷ lệ vỡ nợ đúng bằng con số đó.",
          sourceFile: "learning_lab/backend/cache_builder.py",
          functionName: "build_lab_bundle",
          lineRange: "L660-L710",
          datasetSplit: "Governance Disclosure",
        },
      ]
    : [];

  return (
    <div className="space-y-12">
      <ChapterLearningHeader
        chapterId="ch11"
        objective="Phân tách rõ 5 góc nhìn của Explainable AI trong ngân hàng: (1) Global Explanation, (2) Model Behavior (PDP/ICE), (3) Local Explanation (SHAP Waterfall), (4) Policy Reason Codes, và (5) Giới hạn Nhân quả."
        dataContext="Champion Linear SHAP & LightGBM Tree SHAP trên FICO HELOC Test (n=2,000) · Số liệu đọc trực tiếp từ bundle hiện tại"
        source="real_experiment"
        firstSectionId="ch11-global"
        sections={[
          { id: "ch11-pedagogy", label: "Chuỗi giảng & Kiểm tra" },
          { id: "ch11-global", label: "1. Global SHAP & Additivity" },
          { id: "ch11-pdp", label: "2. Model Behavior (PDP & ICE)" },
          { id: "ch11-local", label: "3. Local Waterfall & Reason Codes" },
        ]}
      />

      {/* 5-Pillar XAI Separation Strip */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5 text-[11.5px]">
        {[
          { t: "1. Global Explanation", d: "Beeswarm & Mean |SHAP| cho biết biến nào chi phối mạnh nhất toàn danh mục." },
          { t: "2. Model Behavior", d: "PDP/ICE chứng minh Scorecard đơn điệu bậc thang còn LightGBM có điểm gãy." },
          { t: "3. Local Explanation", d: "Waterfall phân rã đúng 1 khách hàng từ Base Log-Odds đến Logit & PD." },
          { t: "4. Policy Reason Codes", d: "Top biến hụt điểm lớn nhất so với giỏ tối ưu theo bảng điểm PDO." },
          { t: "5. Causal Limitation", d: "SHAP giải thích dự đoán mô hình, không tự chứng minh quan hệ nhân quả." },
        ].map((item) => (
          <div key={item.t} className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3">
            <div className="font-bold text-[#0f4c81] dark:text-sky-300">{item.t}</div>
            <p className="mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">{item.d}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-sky-200/80 dark:border-sky-900/60 bg-sky-50/50 dark:bg-sky-950/30 p-4 text-xs text-slate-700 dark:text-slate-200 space-y-1.5">
        <div className="font-semibold text-[#0f4c81] dark:text-sky-300">
          Thang đo SHAP &amp; Lưu ý về Quan hệ Nhân quả
        </div>
        <p>
          • <strong>Thang đo rõ ràng:</strong> Biểu đồ SHAP Beeswarm &amp; Waterfall bên dưới đo đóng góp ở thang <strong>Log-Odds</strong> (cộng từ <code>base_log_odds</code> ra <code>logit</code>, rồi qua hàm Sigmoid thành <code>PD</code> với sai số cộng tối đa <code>2.22e-16</code>). Điểm số bảng Credit Score ở Chương 09 là phép biến đổi tuyến tính từ chính thang Log-Odds này.
        </p>
        <p>
          • <strong>Không suy diễn nhân quả:</strong> SHAP giải thích <em>mức độ đóng góp vào dự đoán của mô hình</em>, không tự chứng minh thay đổi đặc trưng đó ngoài đời thực sẽ trực tiếp gây ra hay ngăn chặn vỡ nợ.
        </p>
      </div>

      <SectionCard id="ch11-global" title="Kiểm chứng SHAP Additivity & Global SHAP Beeswarm / Importance" source="real_experiment" allowFullscreen>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-4">
          <KpiTile label="Champion Max Prob Err" value={Number(audit.champion_max_prob_abs_error).toExponential(2)} hint="LinearExplainer" tone="good" />
          <KpiTile label="Champion Additive Exact" value={String(audit.champion_additive_exact)} tone="good" />
          <KpiTile label="LightGBM Max Prob Err" value={Number(audit.challenger_max_prob_abs_error).toExponential(2)} hint="TreeExplainer" tone="good" />
          <KpiTile label="Base Log-Odds (Scorecard)" value={String(audit.champion_base_log_odds)} />
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <PlotlyChart
            dark={dark}
            height={360}
            data={[
              {
                type: "scatter",
                mode: "markers",
                x: beeX,
                y: beeY,
                marker: {
                  color: beeColor,
                  colorscale: "RdBu",
                  reversescale: true,
                  size: 5,
                  opacity: 0.75,
                  colorbar: { title: "WoE Value" },
                },
                text: beeY.map((yv) => beeFeats[Math.round(yv)] ?? ""),
              },
            ]}
            layout={{
              title: "Champion Scorecard SHAP Beeswarm (250 Test Samples, Log-Odds)",
              xaxis: { title: "SHAP value (đóng góp tăng/giảm log-odds vỡ nợ)" },
              yaxis: {
                tickvals: beeFeats.map((_, i) => i),
                ticktext: beeFeats,
              },
              margin: { l: 210, r: 20, t: 45, b: 45 },
            }}
            guide={{
              howToRead: `Mỗi hàng là một biến trong Scorecard, mỗi chấm tròn là một khách hàng (250 hồ sơ Test). Vị trí ngang là giá trị SHAP (> 0 đẩy rủi ro tăng, < 0 đẩy rủi ro giảm); màu sắc chấm biểu diễn độ lớn WoE của biến đó (đỏ = WoE cao/rủi ro cao, xanh = WoE thấp/an toàn).`,
              whatToLookFor: `Nhìn sự tách màu trái–phải trên từng hàng: chấm đỏ luôn nằm bên phải (> 0) và chấm xanh nằm bên trái (< 0) một cách ngăn nắp, xác nhận mọi biến Champion đều tác động đúng chiều đơn điệu.`,
              takeaway: `Biến ở phía trên cùng có dải chấm trải rộng nhất — nghĩa là tác động mạnh nhất lên quyết định dự đoán vỡ nợ trên toàn danh mục.`,
            }}
          />

          <PlotlyChart
            dark={dark}
            height={360}
            data={[
              {
                type: "bar",
                orientation: "h",
                name: "Scorecard Mean |SHAP|",
                x: [...xai.scorecard_shap_summary].reverse().map((r) => r.mean_abs_shap),
                y: [...xai.scorecard_shap_summary].reverse().map((r) => r.feature),
                marker: { color: "#2563eb" },
              },
            ]}
            layout={{
              title: "Global Feature Importance (Champion Linear SHAP)",
              margin: { l: 210, r: 20, t: 45, b: 45 },
            }}
            guide={{
              howToRead: `Mỗi thanh ngang là trung bình trị tuyệt đối |SHAP| của một biến trên tập Test (thang log-odds). Thanh càng dài thì biến đó ảnh hưởng càng mạnh tới kết quả dự đoán trung bình.`,
              whatToLookFor: `3 biến đứng đầu bảng (ExternalRiskEstimate, NetFractionRevolvingBurden, NumSatisfactoryTrades) chiếm phần lớn sức nặng giải thích của cả thẻ điểm.`,
              takeaway: `Đây là bức tranh toàn cục (Global Importance) — chỉ cho biết biến nào quan trọng chung, còn muốn biết một khách hàng cụ thể bị từ chối vì sao thì xem biểu đồ Waterfall ở phía dưới.`,
            }}
          />
        </div>
      </SectionCard>

      <SectionCard
        id="ch11-pdp"
        title="PDP & ICE Tách biệt: Champion Scorecard (Bậc thang Đơn điệu) vs LightGBM"
        source="real_experiment"
        allowFullscreen
        actions={
          <select
            value={pdpFeat}
            onChange={(e) => setPdpFeat(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-mono"
          >
            {Object.keys(xai.pdp_ice).map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        }
      >
        {pdpPair && (
          <div className="grid gap-4 lg:grid-cols-2">
            <PlotlyChart
              dark={dark}
              height={340}
              data={[
                ...pdpPair.champion.ice.map((curve, idx) => ({
                  type: "scatter",
                  mode: "lines",
                  x: pdpPair.champion.grid,
                  y: curve,
                  line: { color: "rgba(37,99,235,0.16)", width: 1 },
                  showlegend: idx === 0,
                  name: "ICE Curves",
                })),
                {
                  type: "scatter",
                  mode: "lines+markers",
                  name: "Champion PDP (Mean PD)",
                  x: pdpPair.champion.grid,
                  y: pdpPair.champion.pdp,
                  line: { color: "#1d4ed8", width: 3 },
                },
              ]}
              layout={{ title: `Champion WoE Scorecard — ${pdpFeat}`, xaxis: { title: pdpFeat }, yaxis: { title: "Predicted PD" } }}
              guide={{
                howToRead: `Trục ngang là giá trị của ${pdpFeat} được thay đổi giả định; trục dọc là xác suất vỡ nợ dự đoán (PD). Các sợi mảnh mờ là đường ICE của từng khách hàng riêng lẻ; đường xanh đậm là đường PDP trung bình toàn tập.`,
                whatToLookFor: `Nhìn hình dáng bậc thang đi đúng một chiều và các đường ICE song song nhau đều tăm tắp — không có đoạn nào ngoặt ngược chiều bất ngờ.`,
                takeaway: `Vì Scorecard dùng WoE đơn điệu + mô hình tuyến tính, cải thiện hồ sơ (tăng điểm tín dụng / giảm dư nợ quay vòng) luôn chắc chắn làm giảm PD dự đoán — dễ giải thích cho khách hàng.`,
              }}
            />

            <PlotlyChart
              dark={dark}
              height={340}
              data={[
                ...pdpPair.challenger.ice.map((curve, idx) => ({
                  type: "scatter",
                  mode: "lines",
                  x: pdpPair.challenger.grid,
                  y: curve,
                  line: { color: "rgba(245,158,11,0.18)", width: 1 },
                  showlegend: idx === 0,
                  name: "ICE Curves",
                })),
                {
                  type: "scatter",
                  mode: "lines+markers",
                  name: "LightGBM PDP (Mean PD)",
                  x: pdpPair.challenger.grid,
                  y: pdpPair.challenger.pdp,
                  line: { color: "#d97706", width: 3 },
                },
              ]}
              layout={{ title: `Challenger LightGBM — ${pdpFeat}`, xaxis: { title: pdpFeat }, yaxis: { title: "Predicted PD" } }}
              guide={{
                howToRead: `Cấu trúc trục giống hệt biểu đồ bên trái nhưng áp dụng cho mô hình Challenger LightGBM (cây tăng cường). Đường cam đậm là PDP trung bình, các sợi cam nhạt là từng khách hàng (ICE).`,
                whatToLookFor: `So sánh độ mượt với Champion bên trái: đường LightGBM có thể nhấp nhô lên xuống cục bộ hoặc các sợi ICE đan chéo nhau (do tương tác phi tuyến giữa các biến).`,
                takeaway: `Nhờ đồ thị PDP/ICE này ta thấy rõ đánh đổi: LightGBM linh hoạt hơn nhưng khó cam kết phản ứng một chiều tuyệt đối như Champion Scorecard.`,
              }}
            />
          </div>
        )}
      </SectionCard>

      <SectionCard
        id="ch11-local"
        title="Giải thích dự đoán cho từng hồ sơ mẫu"
        subtitle="Chọn một hồ sơ Test cố định. Các ví dụ này độc lập với hồ sơ bạn đang chỉnh trên thanh công cụ."
        source="real_experiment"
        actions={
          <div className="flex flex-wrap gap-1.5">
            {xai.local_case_details.map((c, idx) => (
              <button
                key={c.test_row_index}
                type="button"
                aria-pressed={caseIdx === idx}
                onClick={() => setCaseIdx(idx)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  caseIdx === idx
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                }`}
              >
                {c.case_archetype.split(" (")[0]}
              </button>
            ))}
          </div>
        }
      >
        {!localCase || localCase.credit_score == null || !Number.isFinite(localCase.credit_score) ? (
          <p role="status">Chưa có điểm để giải trình hồ sơ này.</p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <KpiTile label="Credit Score" value={localCase.credit_score} hint={`Test #${localCase.test_row_index}`} tone="accent" />
              <KpiTile label="Predicted PD" value={localCase.pd == null ? "—" : (localCase.pd * 100).toFixed(2) + "%"} />
              <KpiTile
                label={`Cutoff Decision (>=${localCase.active_cutoff})`}
                value={localCase.cutoff_decision}
                tone={localCase.cutoff_decision === "Approve" ? "good" : "bad"}
              />
              <KpiTile label="Risk Grade Policy" value={grade && gradeDecision ? `${grade} (${gradeDecision})` : grade || "—"} />
              <KpiTile label="Actual Outcome" value={localCase.actual_default === 1 ? "Default (Bad)" : "Non-Default (Good)"} tone={localCase.actual_default === 1 ? "bad" : "good"} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono">
              <div>
                <strong>Top Adverse Reason Codes:</strong> {localCase.top_reason_codes}
              </div>
              <button
                type="button"
                onClick={() => setShapProvOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#0f4c81] dark:border-sky-400 px-2.5 py-1 font-sans text-[11px] font-semibold text-[#0f4c81] dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50"
              >
                <Search className="h-3.5 w-3.5" />
                Truy ngược SHAP &amp; Reason Code
              </button>
            </div>

            <div className="rounded-lg border border-sky-200/80 dark:border-sky-900 bg-sky-50/40 dark:bg-sky-950/20 px-3.5 py-2 text-xs font-mono flex flex-wrap gap-x-5 gap-y-1">
              <span>Base log-odds: <strong>{Number(localCase.base_log_odds).toFixed(4)}</strong></span>
              <span>Σ SHAP: <strong>{sumShap >= 0 ? "+" : ""}{sumShap.toFixed(4)}</strong></span>
              <span>Reconstructed Logit: <strong>{reconstructedLogit.toFixed(4)}</strong></span>
              <span>Reconstructed PD: <strong>{(reconstructedPd * 100).toFixed(2)}%</strong></span>
            </div>

            <p className="text-sm">
              Bắt đầu từ log-odds nền {localCase.base_log_odds}. Thanh đỏ cộng thêm rủi ro, thanh xanh làm giảm rủi ro.
              Điểm cuối là tổng log-odds, sau đó hàm sigmoid đổi tổng này thành PD. Các giá trị hiển thị đã được làm tròn.
            </p>
            <div className="space-y-5">
              <PlotlyChart
                dark={dark}
                height={470}
                data={[{
                  type: "waterfall",
                  orientation: "h",
                  measure: ["absolute", ...sortedContribs.map(() => "relative"), "total"],
                  x: [localCase.base_log_odds, ...sortedContribs.map(r => r.shap_log_odds), 0],
                  y: ["Nền", ...sortedContribs.map(r => r.feature), "Tổng"],
                  increasing: { marker: { color: "#dc2626" } },
                  decreasing: { marker: { color: "#059669" } },
                  totals: { marker: { color: "#0284c7" } },
                }]}
                layout={{
                  title: "Đóng góp SHAP theo từng biến",
                  xaxis: { title: "Log-odds" },
                  yaxis: { autorange: "reversed", automargin: true },
                  margin: { l: 220, r: 24, t: 48, b: 45 },
                }}
                guide={{
                  howToRead: `Biểu đồ thác nước (Waterfall) đọc từ trên xuống dưới: bắt đầu từ cột xanh dương "Nền" (Base log-odds), lần lượt cộng dồn từng thanh đỏ (tăng rủi ro, kéo sang phải) và thanh xanh lá (giảm rủi ro, kéo sang trái) để ra cột "Tổng" cuối cùng.`,
                  whatToLookFor: `Các thanh dài nhất ở phía trên là những lý do chi phối mạnh nhất quyết định của hồ sơ này — nếu thanh đỏ dài vượt trội, tổng log-odds dương cao dẫn tới PD cao và bị từ chối.`,
                  takeaway: `Tính cộng khít (SHAP Additivity): Base + ∑SHAP = Log-odds thực tế sai số ≈ 0 (2.22e-16). Lưu ý SHAP chỉ giải thích cách mô hình tính điểm, không chứng minh quan hệ nhân quả ngoài đời.`,
                }}
              />
              <DataTable rows={sortedContribs} />
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard id="ch11-pedagogy" title="Chuỗi giảng 12 bước: Explainable AI (SHAP, PDP/ICE & Reason Codes)" source="real_experiment">
        <LessonFlow spec={dynamicLessonSpec} dark={dark} />
      </SectionCard>

      <ChapterSummaryCard
        takeaways={[
          "Linear SHAP trên Champion Scorecard tái dựng chính xác PD tới sai số 2.22e-16 (chính xác mức IEEE-754), với Top 3 biến quan trọng nhất lấy trực tiếp từ bundle hiện tại.",
          "Đồ thị PDP/ICE đối chiếu trực tiếp chứng minh Champion Scorecard đơn điệu sạch theo bậc thang, trong khi LightGBM có các đoạn gãy phi đơn điệu ở vùng dữ liệu thưa.",
          "Phải tách rõ nhãn Cutoff Decision (so với Score ≥ 640), Risk Grade Policy (A–E) và luôn nhấn mạnh SHAP là liên kết dự báo chứ không phải chứng minh nhân quả.",
        ]}
        provenanceNote="Tất cả chỉ số Mean |SHAP|, Beeswarm, PDP/ICE và Local Waterfall được nạp động từ lab_bundle.json và src/credit_scorecard/explainability.py."
        tryYourself="Chuyển qua lại giữa 4 hồ sơ mẫu (Prime / Borderline / High-Risk / Thin-File) và nhấn 'Truy ngược SHAP & Reason Code' để kiểm chứng đẳng thức σ(φ₀ + Σ φ_j) = PD."
        teachBack="Khi ngân hàng từ chối khoản vay, luật yêu cầu phải giải thích rõ lý do cụ thể cho khách hàng. Với Champion Scorecard, Linear SHAP phân rã chính xác từng đóng góp log-odds của cả 13 biến với sai số tái dựng chỉ 2.22e-16, còn bảng điểm PDO chỉ rõ từng biến đang hụt bao nhiêu điểm so với mức tối đa để xuất Adverse Reason Codes. Đồ thị PDP/ICE cũng chứng minh Scorecard phản ứng đơn điệu sạch theo bậc thang, trong khi LightGBM có thể nhấp nhô bất thường. Quan trọng: SHAP giải thích cách mô hình tính điểm, không chứng minh quan hệ nhân quả."
        codeRefs={[
          { path: "src/credit_scorecard/explainability.py:L16-L134", role: "compute_scorecard_shap_summary(), compute_tree_shap_summary() & verify_shap_additivity()" },
          { path: "src/credit_scorecard/explainability.py:L136-L216", role: "compute_champion_vs_challenger_pdp_ice() & build_local_case_studies()" },
        ]}
        nextStep="Chương 12: Giám sát trôi dạt phân phối (PSI), Feature Sensitivity Testing, Thin-File Audit và 5 Quality Gates."
      />

      <ValueProvenanceDrawer
        open={shapProvOpen}
        title={localCase ? `Truy ngược SHAP & Reason Code · Test #${localCase.test_row_index}` : "Truy ngược SHAP"}
        subtitle={localCase ? `${localCase.case_archetype} · Score ${localCase.credit_score} · ${localCase.cutoff_decision}` : undefined}
        levels={shapProvenanceLevels}
        onClose={() => setShapProvOpen(false)}
      />
    </div>
  );
}
