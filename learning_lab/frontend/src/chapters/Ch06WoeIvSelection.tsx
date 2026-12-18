import { useEffect, useState } from "react";
import { fetchModelingBundle, fetchScorecardXaiBundle, postVisualizeWoe } from "../api/client";
import { DataTable, KpiTile, SectionCard } from "../components/Common/Card";
import { PlotlyChart } from "../components/Charts/PlotlyChart";
import { LessonFlow, type LessonFlowSpec } from "../components/Pedagogy/LessonFlow";
import { ChapterLearningHeader, ChapterSummaryCard } from "../components/Pedagogy/ChapterLearningBar";
import { AlgorithmPlayer } from "../components/Visualizer/AlgorithmPlayer";
import { ValueProvenanceDrawer, type ProvenanceLevel } from "../components/Visualizer/DataTransformationEngine";
import { WoeIvTransformationLab } from "../components/Visualizer/WoeIvTransformationLab";
import type {
  AlgorithmStep,
  AlgorithmTraceResponse,
  DatasetMode,
  ModelingBundle,
  ScorecardXaiBundle,
} from "../types/lab";

const LESSON_SPEC: LessonFlowSpec = {
  intuition:
    "Sau khi chia biến thành các giỏ, ta cần đổi mỗi giỏ thành một con số phản ánh 'giỏ này nghiêng về Bad nhiều hơn hay Good nhiều hơn so với mặt bằng chung'. Đó chính là Weight of Evidence (WoE).",
  realExample:
    "Trong 6.000 hồ sơ huấn luyện, giỏ ExternalRiskEstimate dưới 65.5 (trừ mã đặc biệt) có 1.242 Bad và 323 Good. Làm mượt với s = 0.5 cho WoE +1.3457. Bộ mã hóa Champion dùng s = 1 cho WoE +1.3445, tương ứng 34 điểm.",
  definition:
    "WoE là log tự nhiên của tỷ lệ giữa phân phối Bad và phân phối Good trong từng giỏ (hoặc ngược lại). Information Value (IV) là tổng chênh lệch phân phối nhân với WoE, đo tổng sức mạnh dự báo của biến.",
  formulaLatex: String.raw`\mathrm{WoE}_i = \ln\!\left(\frac{p_{b,i}}{p_{g,i}}\right), \qquad \mathrm{IV} = \sum_i (p_{b,i} - p_{g,i})\cdot \mathrm{WoE}_i \ge 0`,
  symbols: [
    { sym: String.raw`p_{b,i}`, desc: "Tỷ trọng giỏ i trong toàn bộ lớp Bad sau điều chỉnh." },
    { sym: String.raw`p_{g,i}`, desc: "Tỷ trọng giỏ i trong toàn bộ lớp Good sau điều chỉnh." },
    { sym: String.raw`s`, desc: "Tham số Laplace smoothing (mặc định 0.5) tránh chia 0 / ln(0)." },
  ],
  manualCalc: [
    "Ví dụ không làm mượt (s = 0). Tổng Bad = 50, Tổng Good = 50. Giỏ A có 40 Bad, 20 Good.",
    "p_b(A) = 40/50 = 0.80; p_g(A) = 20/50 = 0.40.",
    "WoE(A) = ln(0.80 / 0.40) = ln(2) = +0.6931; IV_A = (0.80 - 0.40) × 0.6931 = 0.2773.",
    "Giỏ B có 10 Bad, 30 Good → p_b=0.2, p_g=0.6 → WoE(B)=ln(1/3)=-1.0986; IV_B=(0.2-0.6)×(-1.0986)=0.4394 → Tổng IV = 0.7167.",
  ],
  simulationRef: "Giữ nguyên s rồi đổi quy ước dấu để kiểm tra IV. Thử đổi riêng s và so sánh kết quả.",
  codePath: "src/credit_scorecard/math_reference.py",
  codeStart: 22,
  codeEnd: 88,
  helocResult:
    "22 biến được xếp hạng theo IV, lọc IV >= 0.02 và |corr(WoE)| <= 0.75 (còn 16 biến), sau đó tỉa lặp 3 Suppressors (hệ số hồi quy âm) còn lại đúng 13 biến Champion.",
  businessMeaning:
    "Với quy ước Bad/Good, WoE cao cho thấy giỏ nghiêng về Bad. Dự án loại dần các biến có hệ số âm để giữ cách giải thích điểm nhất quán khi kết hợp nhiều biến.",
  commonPitfalls: [
    "Nhầm lẫn quy ước dấu giữa skorecard.metrics.woe_1d (ln(p_good/p_bad)) và category_encoders.WOEEncoder (ln(p_bad/p_good)).",
    "Giữ lại biến Suppressor làm bảng điểm thưởng điểm cho hành vi xấu.",
  ],
  quiz: {
    question: "Nếu đảo quy ước WoE từ ln(p_bad / p_good) sang ln(p_good / p_bad), điều gì xảy ra?",
    options: [
      "IV đổi dấu thành số âm",
      "IV giữ nguyên nếu cũng đảo thứ tự hiệu tỷ trọng và giữ nguyên cách làm mượt",
      "Cả IV và AUC đều giảm một nửa",
      "Laplace smoothing không còn tác dụng",
    ],
    correctIndex: 1,
    explanation: "Vì (p_g - p_b) × ln(p_g / p_b) = (p_b - p_g) × ln(p_b / p_g), hai lần đổi dấu triệt tiêu nhau.",
  },
};

export default function Ch06WoeIvSelection({ dark }: { dark: boolean }) {
  const [modeling, setModeling] = useState<ModelingBundle | null>(null);
  const [scorecard, setScorecard] = useState<ScorecardXaiBundle | null>(null);
  const [feature, setFeature] = useState("ExternalRiskEstimate");
  const [datasetMode, setDatasetMode] = useState<DatasetMode>("real");
  const [smoothing, setSmoothing] = useState(0.5);
  const [signConv, setSignConv] = useState<"bad_over_good" | "good_over_bad">("bad_over_good");
  const [trace, setTrace] = useState<AlgorithmTraceResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [fsProvRow, setFsProvRow] = useState<{ feature: string; iv: number; status: string; reason: string } | null>(null);

  const [modelError, setModelError] = useState(false);
  const [scoreError, setScoreError] = useState(false);
  const [traceError, setTraceError] = useState(false);
  useEffect(() => {
    fetchModelingBundle().then(setModeling).catch(() => setModelError(true));
    fetchScorecardXaiBundle().then(setScorecard).catch(() => setScoreError(true));
  }, []);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setTrace(null);
    setTraceError(false);
    postVisualizeWoe({
      feature: datasetMode === "toy" ? "ExternalRiskEstimate" : feature,
      dataset_mode: datasetMode,
      smoothing,
      sign_convention: signConv,
    })
      .then(result => {
        if (!current) return;
        const [first, second] = signConv === "bad_over_good" ? ["b", "g"] : ["g", "b"];
        setTrace({
          ...result,
          steps: result.steps.map(step => {
            if (step.step_index === 2) return {
              ...step,
              formula_latex: String.raw`\mathrm{WoE}_i=\ln\left(\frac{p_{${first},i}}{p_{${second},i}}\right)`,
              why: "Đảo tỷ số làm WoE đổi dấu. Hai cột trên đồ thị dùng cùng một mức làm mượt.",
            };
            if (step.step_index === 3) return {
              ...step,
              explanation: "Nhân hiệu tỷ trọng theo thứ tự của tỷ số với WoE từng giỏ rồi cộng các tích lại.",
              why: "Đổi thứ tự hiệu và đổi dấu WoE cùng lúc giữ nguyên tích. IV có thể bằng 0.",
              formula_latex: String.raw`\mathrm{IV}=\sum_i(p_{${first},i}-p_{${second},i}) \cdot \mathrm{WoE}_i \ge 0`,
            };
            return step;
          }),
        });
      })
      .catch(() => { if (current) setTraceError(true); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [feature, datasetMode, smoothing, signConv]);

  const renderVisual = (step: AlgorithmStep) => {
    const cd = step.chart_data as Record<string, any>;
    if (cd.woe) {
      return (
        <PlotlyChart
          dark={dark}
          height={300}
          data={[
            { type: "bar", name: `WoE (${signConv})`, x: cd.labels, y: cd.woe, marker: { color: "#2563eb" } },
            { type: "bar", name: "WoE (Quy ước ngược lại)", x: cd.labels, y: cd.woe_opp, marker: { color: "#94a3b8" } },
          ]}
          layout={{ barmode: "group", title: "So sánh hai quy ước dấu WoE trong Repo" }}
          guide={{
            howToRead: `Trục ngang là các giỏ (buckets); trục dọc là giá trị WoE. Cột xanh là quy ước đang chọn (${signConv}), cột xám là quy ước đảo dấu còn lại.`,
            whatToLookFor: `Hai cột ở mỗi giỏ luôn đối xứng gương qua trục 0 (cùng độ lớn nhưng ngược dấu): ví dụ +1.10 ở quy ước Bad/Good sẽ thành −1.10 ở quy ước Good/Bad.`,
            takeaway: `Đảo quy ước WoE chỉ làm đảo dấu hệ số β trong mô hình Logistic Regression; xác suất vỡ nợ (PD), điểm tín dụng và tổng IV hoàn toàn không đổi.`,
          }}
        />
      );
    }
    if (cd.iv_component) {
      return (
        <PlotlyChart
          dark={dark}
          height={290}
          data={[{ type: "bar", name: "IV Component", x: cd.labels, y: cd.iv_component, marker: { color: "#10b981" } }]}
          layout={{ title: "Đóng góp IV của từng giỏ (tổng = Total IV)" }}
          guide={{
            howToRead: `Mỗi cột xanh lá là phần đóng góp IV_i = (p_bad − p_good) × WoE của từng giỏ riêng lẻ. Cộng tất cả các cột này lại sẽ ra Total IV của cả biến.`,
            whatToLookFor: `Giỏ nào có tỷ lệ Bad và Good chênh lệch nhau càng xa trung bình thì cột IV_i càng cao; giỏ có tỷ lệ ngang mức trung bình (WoE ≈ 0) gần như đóng góp 0.`,
            takeaway: `Tích (p_bad − p_good) và WoE luôn cùng dấu nên mọi cột IV_i đều ≥ 0. Tổng IV ≥ 0.02 là ngưỡng tối thiểu để biến vượt qua vòng lọc ở bước Chọn biến.`,
          }}
        />
      );
    }
    if (cd.good) {
      return (
        <PlotlyChart
          dark={dark}
          height={290}
          data={[
            { type: "bar", name: "Good", x: cd.labels, y: cd.good, marker: { color: "#10b981" } },
            { type: "bar", name: "Bad", x: cd.labels, y: cd.bad, marker: { color: "#ef4444" } },
          ]}
          layout={{ barmode: "group", title: "Số lượng Good / Bad trong từng giỏ" }}
          guide={{
            howToRead: `Trục ngang là các giỏ của biến ${feature}; cột xanh lá là số khách trả tốt (Good), cột đỏ là số khách vỡ nợ (Bad) trong từng giỏ.`,
            whatToLookFor: `So sánh chiều cao tương đối giữa cột đỏ và cột xanh trong cùng một giỏ: giỏ nào cột đỏ vượt trội là vùng rủi ro cao (WoE dương theo quy ước Bad/Good), giỏ nào cột xanh vượt trội là vùng an toàn.`,
            takeaway: `Từ các số đếm Good và Bad thô này, bước tiếp theo chia cho Tổng Good và Tổng Bad toàn tập Train để tính tỷ trọng p_good, p_bad và ra WoE.`,
          }}
        />
      );
    }
    return null;
  };

  const fsProvLevels: ProvenanceLevel[] = fsProvRow
    ? [
        {
          stage: "Cấp 3 · Quyết định Chọn biến (Feature Selection)",
          label: `${fsProvRow.feature} → ${fsProvRow.status === "selected" ? "GIỮ LẠI (Champion)" : "LOẠI BỎ"}`,
          value: fsProvRow.status.toUpperCase(),
          detail: `Lý do thực tế từ pipeline: ${fsProvRow.reason}.`,
          sourceFile: "src/credit_scorecard/modeling.py",
          functionName: "select_features_by_iv_and_corr() & train_champion_scorecard()",
          lineRange: "L231–L380",
          datasetSplit: "Train (n = 6,000)",
        },
        {
          stage: "Cấp 2 · Sức mạnh Đơn biến (IV trên Train)",
          label: "Ngưỡng lọc IV ≥ 0.02 & |corr(WoE)| ≤ 0.75",
          value: `IV = ${fsProvRow.iv.toFixed(4)}`,
          formulaLatex: String.raw`\mathrm{IV} = \sum_i (p_{g,i} - p_{b,i})\ln\!\left(\frac{p_{g,i}}{p_{b,i}}\right) = ${fsProvRow.iv.toFixed(4)}`,
          detail: "Tính bằng skorecard.reporting.iv (epsilon = 0.0001) chỉ trên 6,000 hồ sơ Train.",
          sourceFile: "src/skorecard/reporting/report.py",
          functionName: "iv()",
          lineRange: "L340–L365",
          datasetSplit: "Train (n = 6,000)",
        },
        {
          stage: "Cấp 1 · Kiểm định Dấu Hệ số Logistic (Suppressor Check)",
          label: "Yêu cầu β_j ≥ 0 với mã hóa WOEEncoder (Bad/Good)",
          value: fsProvRow.reason.includes("suppressor") ? "β < 0 (Bị tỉa)" : "Đạt chuẩn dấu",
          detail: "Nếu hệ số hồi quy bị đảo dấu âm do đa cộng tuyến (Suppressor Effect), biến bị loại lặp để tránh bảng điểm thưởng điểm cho hành vi xấu.",
          sourceFile: "src/credit_scorecard/modeling.py",
          functionName: "train_champion_scorecard()",
          lineRange: "L319–L380",
          datasetSplit: "Train (n = 6,000)",
        },
      ]
    : [];

  return (
    <div className="space-y-12">
      <ChapterLearningHeader
        chapterId="ch06"
        objective="Tự tính tay WoE và IV từ số đếm Good/Bad, hiểu vì sao 2 quy ước dấu WoE vẫn cho cùng IV, đối chiếu 3 công thức trong Repo và giải thích lý do giữ 13 / loại 9 biến."
        dataSourceNote="Phòng biến đổi WoE/IV hỗ trợ chuyển qua lại giữa 12 hồ sơ mẫu chỉnh sửa trực tiếp (toy_demo) và 6,000 hồ sơ Train FICO HELOC thật (real_experiment)."
        source="real_experiment"
        firstSectionId="ch06-transform"
        sections={[
          { id: "ch06-transform", label: "Biến đổi WoE/IV & 3 công thức" },
          { id: "ch06-pedagogy", label: "Chuỗi giảng 12 bước" },
          { id: "ch06-visualizer", label: "Visualizer quy ước dấu" },
          { id: "ch06-selection", label: "Chọn 13 / 22 biến" },
        ]}
      />

      <SectionCard
        id="ch06-transform"
        title="Từ số hồ sơ đến WoE và IV"
        subtitle="Bắt đầu với 12 hồ sơ. Chọn một giỏ, theo dõi các số đi vào công thức rồi thử lại trên dữ liệu FICO HELOC."
        allowFullscreen
      >
        {scoreError && <p role="alert">Không tải được bảng điểm. Phần dữ liệu thật dùng bản lưu của ExternalRiskEstimate.</p>}
        <WoeIvTransformationLab scorecard={scorecard} modeling={modeling} dark={dark} />
      </SectionCard>

      <SectionCard id="ch06-pedagogy" title="Vì sao một giỏ có thể giúp phân biệt Good và Bad?" source="real_experiment">
        <LessonFlow spec={LESSON_SPEC} dark={dark} />
      </SectionCard>

      <SectionCard
        id="ch06-visualizer"
        title="Thử đảo dấu WoE khi giữ nguyên cách làm mượt"
        subtitle="Thí nghiệm riêng dùng công thức tính tay cho cả hai chiều chia. Mẫu ở đây chia thành 5 khoảng cố định."
        source={datasetMode === "toy" ? "toy_demo" : "real_experiment"}
        allowFullscreen
      >
        {traceError && <p role="alert">Không tải được kết quả. Thử đổi tham số để tính lại.</p>}
        <AlgorithmPlayer
          trace={trace}
          loading={loading}
          dark={dark}
          renderVisual={renderVisual}
          controlsSlot={
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <label className="block">
                <span className="font-semibold">Dữ liệu</span>
                <select
                  value={datasetMode}
                  onChange={(e) => setDatasetMode(e.target.value as DatasetMode)}
                  className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                >
                  <option value="real">Giỏ Champion</option>
                  <option value="toy">Mẫu 5 khoảng</option>
                </select>
              </label>

              <label className="block">
                <span className="font-semibold">Biến</span>
                <select
                  value={datasetMode === "toy" ? "ExternalRiskEstimate" : feature}
                  disabled={datasetMode === "toy"}
                  onChange={(e) => setFeature(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
                >
                  {(modeling?.feature_selection.selected_features ?? ["ExternalRiskEstimate", "NetFractionRevolvingBurden"]).map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold">Quy ước dấu WoE</span>
                <select
                  value={signConv}
                  onChange={(e) => setSignConv(e.target.value as "bad_over_good" | "good_over_bad")}
                  className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
                >
                  <option value="bad_over_good">ln(p_bad / p_good)</option>
                  <option value="good_over_bad">ln(p_good / p_bad)</option>
                </select>
              </label>

              <label className="block">
                <span className="font-mono">Laplace smoothing s: {smoothing}</span>
                <input type="range" min={0.1} max={2} step={0.1} value={smoothing} onChange={(e) => setSmoothing(Number(e.target.value))} className="w-full mt-1" />
              </label>
            </div>
          }
        />
      </SectionCard>

      <SectionCard
        id="ch06-selection"
        title="Từ 22 biến ban đầu đến 13 biến của Champion"
        source="real_experiment"
      >
        {modeling ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <KpiTile label="Biến giữ lại (Champion)" value={modeling.feature_selection.selected_features.length} tone="good" />
              <KpiTile label="Tỉa Suppressor (Coef < 0)" value={modeling.feature_selection.pruned_suppressors.length} hint={modeling.feature_selection.pruned_suppressors.join(", ")} tone="warn" />
              <KpiTile label="Loại IV / Corr" value={modeling.feature_selection.table.length - modeling.feature_selection.selected_features.length - modeling.feature_selection.pruned_suppressors.length} tone="neutral" />
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span className="text-slate-500 self-center mr-1">Truy ngược nhanh lý do chọn/loại từng biến:</span>
              {modeling.feature_selection.table.map((row) => (
                <button
                  key={row.feature}
                  type="button"
                  onClick={() => setFsProvRow(row)}
                  className={`rounded-md border px-2 py-0.5 font-mono transition ${
                    row.status === "selected"
                      ? "border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300"
                      : "border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300"
                  }`}
                >
                  {row.feature} ({row.iv.toFixed(2)})
                </button>
              ))}
            </div>
            <DataTable
              rows={modeling.feature_selection.table}
              highlightPredicate={(row) =>
                row.status === "selected"
                  ? "bg-emerald-50/40 dark:bg-emerald-950/20"
                  : String(row.reason).includes("suppressor")
                  ? "bg-amber-50/50 dark:bg-amber-950/20"
                  : ""
              }
            />
          </div>
        ) : (
          <div className="text-xs font-mono text-slate-500">{modelError ? "Không tải được bảng chọn biến." : "Đang tải bảng chọn biến…"}</div>
        )}
      </SectionCard>

      <ChapterSummaryCard
        takeaways={[
          "WoE đo log tỷ trọng Bad/Good (hoặc Good/Bad); đảo dấu WoE làm đảo dấu hiệu (p_b − p_g) nên IV luôn dương và bất biến.",
          "Chênh lệch IV 0.9566 (math_reference s=0.5) vs 0.9575 (skorecard.iv ε=0.0001) đến từ cách làm mượt, không phải do quy ước dấu.",
          "Từ 22 biến ban đầu: loại 2 biến IV < 0.02, 4 biến |corr| > 0.75 và 3 Suppressors (β < 0) → còn 13 biến Champion.",
        ]}
        whereValuesComeFrom="Số đếm b, g lấy trực tiếp từ bucket_tables trên Train (n=6,000); bảng chọn biến từ modeling.py (select_features_by_iv_and_corr)."
        selfCalcHint="Bấm vào bất kỳ ô WoE hoặc IV nào trong bảng Kết quả đầu ra để mở truy ngược 5 cấp, hoặc chuyển sang 12 hồ sơ mẫu để tự kiểm chứng bằng máy tính."
        teachBack="WoE giống như thước đo 'độ đậm đặc nợ xấu' của từng giỏ so với toàn danh mục: lấy log của tỷ trọng Bad chia tỷ trọng Good. Giỏ nào tập trung nhiều Bad hơn trung bình thì WoE dương (rủi ro cao), ngược lại WoE âm (an toàn). Cộng (p_bad − p_good) × WoE của tất cả các giỏ sẽ ra IV — thước đo sức mạnh dự báo của cả biến. Từ 22 biến ban đầu, ta lọc bỏ 2 biến IV yếu (<0.02), 4 biến trùng lặp (|r|>0.75) và 3 biến Suppressor bị đảo dấu âm, giữ lại đúng 13 biến Champion sạch."
        codeRefs={[
          { path: "src/credit_scorecard/math_reference.py:L22-L90", role: "woe_iv_reference(): tính WoE/IV hai quy ước dấu kèm làm mượt Laplace s=0.5" },
          { path: "src/credit_scorecard/modeling.py:L231-L292", role: "select_features_by_iv_and_corr(): lọc IV ≥ 0.02 và tương quan |r| ≤ 0.75 trên Train" },
          { path: "src/credit_scorecard/modeling.py:L319-L383", role: "train_champion_scorecard(): lặp cắt tỉa các biến Suppressor (β < 0) cho đến khi còn 13 biến β > 0" },
        ]}
        nextStep="Chương 07: Phòng thí nghiệm Machine Learning — Newton-Raphson IRLS, L1/L2, L-BFGS-B và công thức XGBoost / LightGBM."
      />

      <ValueProvenanceDrawer
        open={fsProvRow !== null}
        title={fsProvRow ? `Truy ngược Chọn biến: ${fsProvRow.feature}` : ""}
        subtitle={fsProvRow ? `Trạng thái: ${fsProvRow.status} · IV = ${fsProvRow.iv.toFixed(4)}` : undefined}
        levels={fsProvLevels}
        onClose={() => setFsProvRow(null)}
      />
    </div>
  );
}
