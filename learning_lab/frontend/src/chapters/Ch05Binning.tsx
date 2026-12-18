import { RowTraceLab, type TraceData } from "../components/Visualizer/RowTraceLab";
import { useEffect, useState } from "react";
import { postVisualizeBinning } from "../api/client";
import { DataTable, SectionCard } from "../components/Common/Card";
import { SentinelLegendStrip } from "../components/Common/SentinelCodeInfo";
import { PlotlyChart } from "../components/Charts/PlotlyChart";
import { LessonFlow, type LessonFlowSpec } from "../components/Pedagogy/LessonFlow";
import { AlgorithmPlayer } from "../components/Visualizer/AlgorithmPlayer";
import {
  DecisionTreeSplitLab,
  type CuttingMethodsPayload,
  type Stage2MergePayload,
  type TreeGrowthPayload,
} from "../components/Visualizer/DecisionTreeSplitLab";
import { DistributionSplitSandbox } from "../components/Visualizer/DistributionSplitSandbox";
import { ChapterLearningHeader, ChapterSummaryCard } from "../components/Pedagogy/ChapterLearningBar";
import { ValueProvenanceDrawer, type ProvenanceLevel } from "../components/Visualizer/DataTransformationEngine";
import type { AlgorithmStep, AlgorithmTraceResponse, DatasetMode } from "../types/lab";

const LESSON_SPEC: LessonFlowSpec = {
  intuition:
    "Thay vì nhớ từng con số lẻ (vd: điểm tín dụng 61 hay 62), ngân hàng gom khách hàng thành 4–6 nhóm rủi ro rõ ràng. Nhưng phải chia sao cho mỗi nhóm đủ đông và tỷ lệ vỡ nợ tăng/giảm một chiều mượt mà.",
  realExample:
    "Với ExternalRiskEstimate, Stage 1 dùng DecisionTreeBucketer chia tối đa 25 giỏ mịn; Stage 2 dùng OptimalBucketer (bộ giải CP-SAT của optbinning) gộp lại thành ≤6 giỏ đơn điệu, cô lập -9 riêng.",
  definition:
    "Binning rời rạc hóa biến liên tục thành các khoảng; Decision Tree dùng Gini Impurity/Entropy chọn điểm cắt tách Good/Bad tốt nhất; Optimal Binning giải bài toán tối ưu ràng buộc để tối đa hóa IV nhưng vẫn giữ Event Rate đơn điệu.",
  formulaLatex: String.raw`G(y)=2p(1-p), \quad H(y)=-p\log_2 p-(1-p)\log_2(1-p), \quad \max \sum_b \mathrm{IV}_b \;\text{s.t.}\; \text{Monotonic}(\mathrm{ER}_b)`,
  symbols: [
    { sym: "p", desc: "Tỷ lệ khách vỡ nợ (Y=1) trong node." },
    { sym: "G(y), H(y)", desc: "Độ bất thuần Gini và Entropy (bằng 0 khi toàn Good hoặc toàn Bad)." },
    { sym: String.raw`\mathrm{ER}_b`, desc: "Event Rate (Bad Rate) trong giỏ b — phải đơn điệu tăng hoặc giảm." },
  ],
  manualCalc: [
    "Giả sử node cha có 100 người (50 Good, 50 Bad) → p = 0.5 → Gini = 2(0.5)(0.5) = 0.50.",
    "Cắt tại ngưỡng t được nhánh trái 40 người (32 Bad, 8 Good → p=0.8, Gini=0.32) và nhánh phải 60 người (18 Bad, 42 Good → p=0.3, Gini=0.42).",
    "Gini sau chia = 0.4×0.32 + 0.6×0.42 = 0.380 → Gini Gain = 0.50 - 0.380 = 0.120.",
  ],
  simulationRef: "Dùng Algorithm Visualizer bên dưới: chọn biến, đổi thuật toán (EqualWidth / EqualFreq / DecisionTree / 2-Stage Optimal), kéo slider và bấm Play.",
  codePath: "src/credit_scorecard/modeling.py",
  codeStart: 202,
  codeEnd: 229,
  helocResult:
    "Với cấu hình prebucket_max_bins=25, final_max_bins=6, min_bin_size=0.05, monotonic_trend='auto_asc_desc', toàn bộ 13 biến Champion đều đơn điệu hoàn hảo.",
  businessMeaning:
    "Đảm bảo bảng điểm ngân hàng dễ giải thích và hợp lý: không bao giờ có chuyện điểm Bureau 75 lại bị chấm rủi ro cao hơn 70.",
  commonPitfalls: [
    "Quên tách -9/-8/-7 trước khi chạy EqualWidth/DecisionTree làm gãy tính đơn điệu.",
    "Đặt min_bin_size quá nhỏ khiến giỏ có ít mẫu và WoE bị dao động mạnh khi triển khai thực tế.",
  ],
  quiz: {
    question: "Tại sao repo dùng 2 giai đoạn (DecisionTreeBucketer → OptimalBucketer) thay vì chỉ dùng DecisionTreeBucketer?",
    options: [
      "DecisionTreeBucketer không đảm bảo tính đơn điệu toàn cục (monotonicity) và ràng buộc min_bin_size cứng như bộ giải CP-SAT của OptimalBucketer",
      "DecisionTreeBucketer không chạy được trên số thực",
      "OptimalBucketer không hỗ trợ python 3.13",
      "Chỉ để chạy lâu hơn",
    ],
    correctIndex: 0,
    explanation: "Cây quyết định tham lam có thể tạo các lá có tỷ lệ vỡ nợ lên xuống zig-zag, còn OptimalBucketer ép ràng buộc đơn điệu + tối thiểu 5% mẫu mỗi giỏ.",
  },
};

const BIN_FEATURES = [
  "ExternalRiskEstimate",
  "NetFractionRevolvingBurden",
  "PercentTradesNeverDelq",
  "MSinceMostRecentInqexcl7days",
  "AverageMInFile",
  "NumSatisfactoryTrades",
];

interface TreeNode {
  id: number;
  depth: number;
  is_leaf: boolean;
  threshold: number | null;
  n_samples: number;
  bad_rate: number;
  gini: number;
  left: number | null;
  right: number | null;
}

function DecisionTreeSvg({ nodes, feature }: { nodes: TreeNode[]; feature: string }) {
  if (!nodes || nodes.length === 0) return null;
  const byId = new Map<number, TreeNode>(nodes.map((n) => [n.id, n]));
  const maxDepth = Math.max(...nodes.map((n) => n.depth), 0);

  // Assign x-coordinates recursively using in-order leaf spacing
  let leafCounter = 0;
  const coords = new Map<number, { x: number; y: number }>();
  const assign = (id: number): number => {
    const node = byId.get(id)!;
    const y = 38 + node.depth * 86;
    if (node.is_leaf || node.left === null || node.right === null) {
      const x = 80 + leafCounter * 140;
      leafCounter += 1;
      coords.set(id, { x, y });
      return x;
    }
    const lx = assign(node.left);
    const rx = assign(node.right);
    const x = (lx + rx) / 2;
    coords.set(id, { x, y });
    return x;
  };
  assign(0);

  const width = Math.max(560, leafCounter * 140 + 40);
  const height = Math.max(180, (maxDepth + 1) * 86 + 30);

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 p-3 overflow-x-auto">
      <div className="text-xs font-semibold mb-2 text-slate-700 dark:text-slate-200">
        Cây quyết định minh họa ({feature} — Trái: ≤ Ngưỡng | Phải: &gt; Ngưỡng)
      </div>
      <svg width={width} height={height} className="mx-auto block">
        {nodes.map((n) => {
          if (n.is_leaf || n.left === null || n.right === null) return null;
          const p = coords.get(n.id)!;
          const l = coords.get(n.left)!;
          const r = coords.get(n.right)!;
          return (
            <g key={`e-${n.id}`}>
              <line x1={p.x} y1={p.y + 22} x2={l.x} y2={l.y - 22} stroke="#94a3b8" strokeWidth={1.6} />
              <line x1={p.x} y1={p.y + 22} x2={r.x} y2={r.y - 22} stroke="#94a3b8" strokeWidth={1.6} />
              <text x={(p.x + l.x) / 2 - 14} y={(p.y + l.y) / 2} className="fill-emerald-600 dark:fill-emerald-400 text-[10px] font-mono">
                ≤
              </text>
              <text x={(p.x + r.x) / 2 + 8} y={(p.y + r.y) / 2} className="fill-rose-600 dark:fill-rose-400 text-[10px] font-mono">
                &gt;
              </text>
            </g>
          );
        })}

        {nodes.map((n) => {
          const { x, y } = coords.get(n.id)!;
          const fill = n.is_leaf
            ? n.bad_rate >= 0.6
              ? "#fee2e2"
              : n.bad_rate <= 0.35
              ? "#d1fae5"
              : "#fef3c7"
            : "#dbeafe";
          const stroke = n.is_leaf
            ? n.bad_rate >= 0.6
              ? "#ef4444"
              : n.bad_rate <= 0.35
              ? "#10b981"
              : "#f59e0b"
            : "#2563eb";
          return (
            <g key={`n-${n.id}`} transform={`translate(${x - 62}, ${y - 24})`}>
              <rect width={124} height={48} rx={8} fill={fill} stroke={stroke} strokeWidth={1.5} />
              <text x={62} y={16} textAnchor="middle" className="fill-slate-900 text-[11px] font-mono font-bold">
                {n.is_leaf ? `Leaf (n=${n.n_samples})` : `${feature.slice(0, 8)} ≤ ${n.threshold}`}
              </text>
              <text x={62} y={32} textAnchor="middle" className="fill-slate-700 text-[10px] font-mono">
                {`DR=${(n.bad_rate * 100).toFixed(1)}% · G=${n.gini.toFixed(2)}`}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function Ch05Binning({ dark }: { dark: boolean }) {
  const [feature, setFeature] = useState("ExternalRiskEstimate");
  const [method, setMethod] = useState("optimal_monotonic");
  const [datasetMode, setDatasetMode] = useState<DatasetMode>("real");
  const [maxNBins, setMaxNBins] = useState(6);
  const [minBinSize, setMinBinSize] = useState(0.05);
  const [prebucketMaxBins, setPrebucketMaxBins] = useState(25);
  const [monotonicTrend, setMonotonicTrend] = useState("auto_asc_desc");
  const [trace, setTrace] = useState<AlgorithmTraceResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [binProvOpen, setBinProvOpen] = useState(false);

  const [failed,setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setLoading(true);
    postVisualizeBinning({
      feature,
      method,
      dataset_mode: datasetMode,
      max_n_bins: maxNBins,
      min_bin_size: minBinSize,
      prebucket_max_bins: prebucketMaxBins,
      monotonic_trend: monotonicTrend,
    })
      .then(result => { if (active) setTrace(result); })
      .catch(() => { if(active){setTrace(null);setFailed(true)} })
      .finally(() => { if(active)setLoading(false) });
    return () => { active = false; };
  }, [feature, method, datasetMode, maxNBins, minBinSize, prebucketMaxBins, monotonicTrend]);

  useEffect(() => {
    if (trace && location.hash === "#ch05-row-trace") {
      document.getElementById("ch05-row-trace")?.scrollIntoView();
    }
  }, [!!trace]);

  const renderVisual = (step: AlgorithmStep, _idx: number, full: AlgorithmTraceResponse) => {
    const cd = step.chart_data as Record<string, any>;
    const compMethods = (full.comparison?.methods as Record<string, unknown>[]) ?? [];

    return (
      <div className="space-y-4">
        {cd.type === "split_scan" && (
          <PlotlyChart
            dark={dark}
            height={300}
            data={[
              { type: "scatter", mode: "lines+markers", name: "Gini Gain", x: cd.thresholds, y: cd.gini_gain, line: { color: "#2563eb" } },
              { type: "scatter", mode: "lines+markers", name: "Entropy Info Gain", x: cd.thresholds, y: cd.info_gain, line: { color: "#f59e0b" } },
            ]}
            layout={{ title: "Quét ngưỡng chia tối ưu theo Gini Gain & Information Gain", xaxis: { title: `Ngưỡng ${feature}` }, yaxis: { title: "Gain" } }}
            guide={{
              howToRead: `Trục ngang là mọi ngưỡng cắt ứng viên t của biến ${feature}; trục dọc là mức giảm độ hỗn tạp sau khi cắt. Đường xanh là Gini Gain (tiêu chuẩn cây CART sử dụng), đường cam là Entropy Information Gain để đối chiếu.`,
              whatToLookFor: `Tìm đỉnh cao nhất của đường xanh — đó chính là ngưỡng cắt tối ưu t* giúp tách nhóm Good và Bad sạch nhất tại nút đang xét.`,
              takeaway: `Thay vì đoán bừa điểm chia, Decision Tree quét vét cạn toàn bộ trung điểm hợp lệ và chọn đúng đỉnh cao nhất trên đồ thị này.`,
            }}
          />
        )}

        {cd.tree_nodes && Array.isArray(cd.tree_nodes) && (
          <DecisionTreeSvg nodes={cd.tree_nodes as TreeNode[]} feature={feature} />
        )}

        {cd.type === "buckets" && (
          <PlotlyChart
            dark={dark}
            height={320}
            data={[
              { type: "bar", name: "Count", x: cd.labels, y: cd.counts, marker: { color: "#64748b", opacity: 0.55 } },
              {
                type: "scatter",
                mode: "lines+markers",
                name: "Event Rate (Bad Rate)",
                x: cd.labels,
                y: cd.event_rates,
                yaxis: "y2",
                line: { color: "#ef4444", width: 3 },
              },
            ]}
            layout={{
              title: `${step.title} — ${feature}`,
              yaxis: { title: "Count" },
              yaxis2: { title: "Event Rate", overlaying: "y", side: "right", range: [0, 1] },
            }}
            guide={{
              howToRead: `Trục ngang là các giỏ (buckets) sau khi phân nhóm biến ${feature}. Cột xám (trục trái) là số hồ sơ trong mỗi giỏ; đường đỏ (trục phải) là tỷ lệ vỡ nợ (Event Rate / Bad Rate) của từng giỏ.`,
              whatToLookFor: `Kiểm tra 2 yếu tố: (1) cột xám đủ dày (đạt tối thiểu min_bin_size để ước lượng không nhiễu) và (2) đường đỏ đi theo một chiều tăng hoặc giảm đều (đơn điệu) trên các giỏ hợp lệ.`,
              takeaway: `Một bảng giỏ tốt vừa đủ mẫu ở mỗi nhóm vừa có đường Bad Rate bậc thang mượt mà — sẵn sàng để tính WoE ở Chương 06.`,
            }}
          />
        )}

        {compMethods.length > 0 && (
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
              So sánh song song các thuật toán Binning trên cùng biến {feature}
            </div>
            <DataTable rows={compMethods} />
          </div>
        )}
      </div>
    );
  };

  const splitControls = (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
      <label className="block">
        <span className="font-semibold">Chế độ dữ liệu</span>
        <select
          value={datasetMode}
          onChange={(e) => setDatasetMode(e.target.value as DatasetMode)}
          className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
        >
          <option value="real">Real Dataset (FICO HELOC Train)</option>
          <option value="toy">Toy Dataset (240 mẫu dễ kiểm chứng)</option>
        </select>
      </label>

      <label className="block">
        <span className="font-semibold">Biến phân tích</span>
        <select
          value={feature}
          onChange={(e) => setFeature(e.target.value)}
          className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
        >
          {(datasetMode === "toy" ? ["ExternalRiskEstimate", "NetFractionRevolvingBurden", "PercentTradesNeverDelq"] : BIN_FEATURES).map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="font-mono">max_n_bins (lá cây): {maxNBins}</span>
        <input type="range" min={3} max={10} step={1} value={maxNBins} onChange={(e) => setMaxNBins(Number(e.target.value))} className="w-full mt-1" />
      </label>

      <label className="block">
        <span className="font-mono">min_bin_size: {(minBinSize * 100).toFixed(0)}%</span>
        <input type="range" min={0.02} max={0.20} step={0.01} value={minBinSize} onChange={(e) => setMinBinSize(Number(e.target.value))} className="w-full mt-1" />
      </label>
    </div>
  );

  const tgSummary = trace?.summary?.tree_growth as TreeGrowthPayload | undefined;
  const stage2Summary = trace?.summary?.stage2_merge as Stage2MergePayload | undefined;
  const firstStage = tgSummary?.stages?.find((s) => s.threshold != null) ?? tgSummary?.stages?.[0];
  const binProvenanceLevels: ProvenanceLevel[] = [
    {
      stage: "Cấp 4 · Final Monotonic Bucket (Stage 2 CP-SAT)",
      label: `Số giỏ đơn điệu cuối cùng (${feature})`,
      value: stage2Summary ? `${stage2Summary.n_final_valid} giỏ (0 vi phạm)` : `${maxNBins} giỏ tối đa`,
      detail: `Bộ giải CP-SAT (OptimalBucketer) gộp các pre-buckets kề nhau để triệt tiêu ${stage2Summary?.n_violations_before ?? "các"} điểm gãy đơn điệu và giữ kích thước ≥ ${(minBinSize * 100).toFixed(0)}%.`,
      sourceFile: "src/skorecard/pipeline/bucketing_process.py",
      functionName: "BucketingProcess.fit()",
      lineRange: "L41–L240",
      datasetSplit: datasetMode === "toy" ? "Toy (240 mẫu)" : "Train (n = 6,000)",
      sourceWarning: datasetMode === "toy" ? "Đang chạy trên dữ liệu minh họa Toy (240 mẫu), không phải benchmark FICO HELOC." : undefined,
    },
    {
      stage: "Cấp 3 · Pre-buckets từ Cây Quyết định (Stage 1)",
      label: "DecisionTreeBucketer giữ cây thực tế (trees_)",
      value: stage2Summary ? `${stage2Summary.n_prebuckets_valid} pre-buckets` : `≤ ${prebucketMaxBins} pre-buckets`,
      detail: "Cây quyết định tách theo chiến lược Best-First (ưu tiên lá có weighted impurity decrease (n/N)·ΔG lớn nhất).",
      sourceFile: "src/skorecard/bucketers/bucketers.py",
      functionName: "DecisionTreeBucketer._get_feature_splits()",
      lineRange: "L524–L670",
      datasetSplit: datasetMode === "toy" ? "Toy (240 mẫu)" : "Train (n = 6,000)",
    },
    {
      stage: "Cấp 2 · Nhát cắt thắng (Winner Threshold & Gini Gain)",
      label: firstStage && firstStage.threshold != null ? `Ngưỡng gốc t = ${firstStage.threshold}` : "Quét toàn bộ trung điểm khả thi",
      value: firstStage && firstStage.gini_gain != null ? `ΔG = +${firstStage.gini_gain.toFixed(5)}` : "Quét toàn bộ midpoint",
      formulaLatex: String.raw`t = \frac{u_{\text{trái}} + u_{\text{phải}}}{2}, \qquad \Delta G(t) = G_{\text{cha}} - \left(\frac{n_L}{n}G_L + \frac{n_R}{n}G_R\right)`,
      detail: "Quét 100% các trung điểm thỏa min_samples_leaf và chọn ngưỡng cực đại hóa Gini Gain.",
      sourceFile: "learning_lab/backend/visualizers.py",
      functionName: "_build_tree_growth_trace()",
      lineRange: "L159–L470",
      datasetSplit: datasetMode === "toy" ? "Toy (240 mẫu)" : "Train (n = 6,000)",
    },
    {
      stage: "Cấp 1 · Cô lập Mã đặc biệt & Giá trị gốc (Raw Value)",
      label: "Tách riêng -9, -8, -7 trước khi fit cây",
      value: `feature = ${feature}`,
      detail: "BaseBucketer._filter_specials_for_fit() lọc riêng các mã trạng thái âm để ngưỡng số thực không bao giờ bị kéo lệch.",
      sourceFile: "src/skorecard/bucketers/base_bucketer.py",
      functionName: "BaseBucketer._filter_specials_for_fit()",
      datasetSplit: datasetMode === "toy" ? "Toy (240 mẫu)" : "Train (n = 6,000)",
    },
  ];

  return (
    <div className="space-y-12">
      <ChapterLearningHeader
        chapterId="ch05"
        objective="Hiểu rõ 4 lớp thuật toán Binning (Equal Width, Equal Frequency, Decision Tree Prebucket, Optimal Monotonic Merge), cách tính Gini Gain chọn threshold, gộp CP-SAT và truy vết 1 hồ sơ từ Raw tới WoE."
        dataSourceNote="Sandbox 16 khách hàng đầu trang là dữ liệu Toy để tự kéo đường cắt; Phòng Mô phỏng Cây Quyết định, Sankey CP-SAT và RowTraceLab bên dưới chạy trực tiếp trên tập Train FICO HELOC (hoặc chuyển sang Toy 240 mẫu)."
        source={datasetMode === "toy" ? "toy_demo" : "real_experiment"}
        firstSectionId="ch05-four-layers"
        sections={[
          { id: "ch05-four-layers", label: "4 lớp thuật toán Binning" },
          { id: "ch05-split-sandbox", label: "Kéo đường cắt (16 mẫu)" },
          { id: "ch05-tree-growth", label: "Cây Best-First & Sankey CP-SAT" },
          { id: "ch05-row-trace", label: "Truy vết 1 hồ sơ Raw → WoE" },
        ]}
      />

      <SectionCard
        id="ch05-four-layers"
        title="Bốn Lớp Thuật toán Binning trong Repository"
        subtitle="Từ cách chia ngây thơ không cần nhãn (Unsupervised) đến 2-Stage Optimal Monotonic (Supervised + CP-SAT) dùng trong Champion Scorecard"
        source="real_experiment"
        actions={
          <button
            type="button"
            onClick={() => setBinProvOpen(true)}
            className="rounded-lg border border-[#0f4c81]/40 dark:border-sky-500/40 bg-sky-50/70 dark:bg-sky-950/40 px-3 py-1 text-xs font-semibold text-[#0f4c81] dark:text-sky-300"
          >
            Truy ngược Gini / Threshold / Bucket
          </button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          {[
            { num: "01", name: "Equal Width", kind: "Không giám sát", desc: "Chia miền [min, max] thành các khoảng rộng bằng nhau. Dễ tạo giỏ quá thưa hoặc gãy đơn điệu khi dữ liệu lệch." },
            { num: "02", name: "Equal Frequency (Quantile)", kind: "Không giám sát", desc: "Chia sao cho mỗi giỏ có xấp xỉ cùng số hồ sơ. Ổn định cỡ mẫu nhưng không tối ưu độ tách Good/Bad." },
            { num: "03", name: "Decision Tree Prebucket", kind: "Giám sát (Stage 1)", desc: "Quét toàn bộ trung điểm khả thi, chọn nhát cắt cực đại hóa Gini Gain theo Best-First (≤ 25 pre-buckets)." },
            { num: "04", name: "Optimal Monotonic Merge", kind: "CP-SAT (Stage 2)", desc: "Bộ giải CP-SAT gộp pre-buckets kề nhau thành ≤ 6 giỏ có Bad Rate đơn điệu 100% và cỡ mẫu ≥ 5%." },
          ].map((l) => (
            <div key={l.num} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-bold text-[#0f4c81] dark:text-sky-400">Lớp {l.num}</span>
                <span className="rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-mono">{l.kind}</span>
              </div>
              <div className="font-bold text-slate-900 dark:text-white">{l.name}</div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{l.desc}</p>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        id="ch05-split-sandbox"
        title="Thử Tự Tay Cắt Phân phối Khách hàng (Kéo Đường Cắt Trực tiếp)"
        subtitle="Trước khi xem cây quyết định chạy trên 6,000 hồ sơ FICO HELOC, hãy tự tay kéo đường cắt trên 16 hồ sơ mẫu để cảm nhận Gini Impurity và Information Gain"
        source="toy_demo"
      >
        <DistributionSplitSandbox />
      </SectionCard>

      <SectionCard id="ch05-pedagogy" title="Chuỗi giảng 12 bước: Binning & Ràng buộc Đơn điệu" source="real_experiment">
        <LessonFlow spec={LESSON_SPEC} dark={dark} />
      </SectionCard>

      <SectionCard
        id="ch05-tree-growth"
        title="Phòng Mô phỏng Từng Nhát Cắt Cây Quyết định & Tính Tay Gini / Entropy / WoE"
        subtitle="Xem cây quyết định tách nhánh từng vòng theo thuật toán Best-First, thử từng ngưỡng cắt và kiểm tra phép tính Gini / Entropy / WoE từng bước"
        source={datasetMode === "toy" ? "toy_demo" : "real_experiment"}
        allowFullscreen
      >
        <div className="space-y-4">
          <SentinelLegendStrip compact title="Trước khi cây cắt ngưỡng: vì sao các số âm (-9, -8, -7) được tách riêng?" />
          <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3.5">
            {splitControls}
          </div>
          <DecisionTreeSplitLab
            treeGrowth={(trace?.summary?.tree_growth as TreeGrowthPayload | undefined) ?? null}
            cuttingMethods={(trace?.summary?.cutting_methods as CuttingMethodsPayload | undefined) ?? null}
            stage2Merge={(trace?.summary?.stage2_merge as Stage2MergePayload | undefined) ?? null}
            feature={feature}
            dark={dark}
          />
        </div>
      </SectionCard>

      <SectionCard
        id="ch05-visualizer"
        title="Interactive Algorithm Visualizer: Quá trình Chia giỏ & Tối ưu Đơn điệu"
        source={datasetMode === "toy" ? "toy_demo" : "real_experiment"}
        allowFullscreen
      >
        <AlgorithmPlayer
          trace={trace}
          loading={loading}
          dark={dark}
          renderVisual={renderVisual}
          controlsSlot={
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <label className="block">
                <span className="font-semibold">Chế độ dữ liệu</span>
                <select
                  value={datasetMode}
                  onChange={(e) => setDatasetMode(e.target.value as DatasetMode)}
                  className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                >
                  <option value="real">Real Dataset (FICO HELOC Train)</option>
                  <option value="toy">Toy Dataset (240 mẫu dễ kiểm chứng)</option>
                </select>
              </label>

              <label className="block">
                <span className="font-semibold">Biến phân tích</span>
                <select
                  value={feature}
                  onChange={(e) => setFeature(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
                >
                  {(datasetMode === "toy" ? ["ExternalRiskEstimate", "NetFractionRevolvingBurden", "PercentTradesNeverDelq"] : BIN_FEATURES).map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold">Thuật toán Binning</span>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                >
                  <option value="optimal_monotonic">2-Stage Optimal Monotonic (Repo)</option>
                  <option value="decision_tree">Decision Tree Only</option>
                  <option value="equal_freq">Equal Frequency (Quantile)</option>
                  <option value="equal_width">Equal Width</option>
                </select>
              </label>

              <label className="block">
                <span className="font-semibold">Monotonic Trend</span>
                <select
                  value={monotonicTrend}
                  onChange={(e) => setMonotonicTrend(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
                >
                  <option value="auto_asc_desc">auto_asc_desc</option>
                  <option value="descending">descending</option>
                  <option value="ascending">ascending</option>
                  <option value="none">none (tắt đơn điệu)</option>
                </select>
              </label>

              <label className="block">
                <span className="font-mono">max_n_bins: {maxNBins}</span>
                <input type="range" min={3} max={10} step={1} value={maxNBins} onChange={(e) => setMaxNBins(Number(e.target.value))} className="w-full mt-1" />
              </label>

              <label className="block">
                <span className="font-mono">min_bin_size: {(minBinSize * 100).toFixed(0)}%</span>
                <input type="range" min={0.02} max={0.20} step={0.01} value={minBinSize} onChange={(e) => setMinBinSize(Number(e.target.value))} className="w-full mt-1" />
              </label>

              <label className="block">
                <span className="font-mono">prebucket_max_bins: {prebucketMaxBins}</span>
                <input type="range" min={8} max={40} step={1} value={prebucketMaxBins} onChange={(e) => setPrebucketMaxBins(Number(e.target.value))} className="w-full mt-1" />
              </label>
            </div>
          }
        />
      </SectionCard>

      {failed && <p role="alert">Không tải được hồ sơ. Hãy kiểm tra cấu hình chia nhóm.</p>}
      {trace && Array.isArray(trace.summary.sample_row_trace) && (
        <SectionCard id="ch05-row-trace" title="Từ giá trị gốc đến WoE"
          subtitle="Chọn một hồ sơ để xem cách chia nhóm, kiểm tra phép tính và so sánh với hồ sơ khác."
          source={trace.data_source}>
          {loading ? <p>Đang cập nhật…</p> : <RowTraceLab data={trace.summary as unknown as TraceData} />}
        </SectionCard>
      )}

      <ChapterSummaryCard
        takeaways={[
          "Cây quyết định Stage 1 quét toàn bộ trung điểm hợp lệ (u_trái + u_phải)/2 thỏa min_samples_leaf và chọn nhát cắt có Gini Gain lớn nhất.",
          "Stage 2 OptimalBucketer (CP-SAT) gộp các pre-buckets zig-zag thành ≤ 6 giỏ đơn điệu hoàn hảo, đồng thời cô lập riêng mã -9/-8/-7.",
          "DecisionTreeBucketer giữ cây đã fit (trees_) giúp RowTraceLab đi theo đúng đường nhánh thực tế của từng hồ sơ.",
        ]}
        whereValuesComeFrom="learning_lab/backend/visualizers.py (_build_tree_growth_trace, trace_binning) gọi trực tiếp DecisionTreeBucketer và OptimalBucketer trên Train."
        selfCalcHint="Chọn một ngưỡng trên biểu đồ ThresholdScan ở phần 03A và kiểm tra lại công thức Gini Gain = G_parent - (nL/n)·G_L - (nR/n)·G_R ngay ở phần 01 phía trên."
        teachBack="Thay vì chia giỏ thủ công hay chia đều bề rộng (dễ tạo giỏ quá thưa và gãy đơn điệu), repo dùng Binning 2 giai đoạn: Giai đoạn 1 cho Cây Quyết định quét mọi trung điểm hợp lệ để tách thành tối đa 25 nhóm mịn (pre-buckets) có độ phân tách Gini Gain cao nhất; Giai đoạn 2 dùng bộ giải tối ưu CP-SAT gộp các nhóm kề nhau còn tối đa 6 giỏ sao cho tỷ lệ vỡ nợ tăng/giảm một chiều tuyệt đối (đơn điệu), đủ số mẫu tối thiểu và giữ các mã -9/-8/-7 ở giỏ riêng."
        codeRefs={[
          { path: "src/credit_scorecard/modeling.py:L202-L229", role: "_make_bucketing_process(): cấu hình 2-stage pipeline (≤25 pre-buckets → ≤6 monotonic buckets)" },
          { path: "src/skorecard/bucketers/bucketers.py:L524-L680", role: "DecisionTreeBucketer: quét trung điểm, fit cây quyết định CART trên giá trị hợp lệ" },
          { path: "src/skorecard/bucketers/bucketers.py:L24-L199", role: "OptimalBucketer: gọi solver CP-SAT (optbinning) tối đa hóa IV dưới ràng buộc đơn điệu" },
          { path: "src/skorecard/pipeline/bucketing_process.py:L41-L260", role: "BucketingProcess: ghép prebucketing_pipeline + bucketing_pipeline và cô lập specials" },
        ]}
        nextStep="Chương 06: Biến đổi từng giỏ thành điểm rủi ro WoE, tính Information Value (IV) và quy trình lọc 22 → 13 biến Champion."
      />

      <ValueProvenanceDrawer
        open={binProvOpen}
        title={`Truy ngược Quy trình Binning: ${feature}`}
        subtitle={`4 cấp: Raw & Specials → Winner Threshold & Gini Gain → Pre-buckets → Final Monotonic Buckets`}
        levels={binProvenanceLevels}
        onClose={() => setBinProvOpen(false)}
      />
    </div>
  );
}
