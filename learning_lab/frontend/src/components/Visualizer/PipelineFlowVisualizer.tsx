import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Cpu,
  Database,
  FileCode2,
  Filter,
  GitBranch,
  Pause,
  Play,
  RotateCcw,
  Scale,
  ShieldCheck,
  Split,
} from "lucide-react";
import { useCustomerJourney } from "../../context/CustomerJourneyContext";
import { KaTeXFormula } from "../Math/KaTeXFormula";

interface PipelineNodeMeta {
  id: string;
  num: string;
  phase: string;
  title: string;
  chapter: string;
  module: string;
  fallbackChip: string;
  input: string;
  process: string;
  outputGate: string;
  symbols: string[];
  icon: "data" | "split" | "binning" | "woe" | "models" | "eval" | "decision";
}

const PIPELINE_NODES: PipelineNodeMeta[] = [
  {
    id: "data",
    num: "01",
    phase: "Dữ liệu nguồn",
    title: "Raw FICO HELOC",
    chapter: "ch02",
    module: "src/credit_scorecard/data.py",
    fallbackChip: "10,000 × 22 · 557 all -9",
    input: "OpenML #45026: 10,000 hồ sơ vay mua nhà, 22 biến bureau định lượng và nhãn gốc RiskPerformance.",
    process: "Áp dụng invert_target=True (1 = Bad/Default) và lập bản đồ mã đặc biệt (-9, -8, -7) qua build_specials_dict.",
    outputGate: "Dataset chuẩn hóa 22 đặc trưng + cờ nhận diện 557 hồ sơ thiếu hoàn toàn thông tin bureau (toàn -9).",
    symbols: ["load_dataset()", "build_specials_dict()", "summarize_data_quality()"],
    icon: "data",
  },
  {
    id: "split",
    num: "02",
    phase: "Phân tầng & SQL",
    title: "Split 60/20/20 & SQL",
    chapter: "ch03",
    module: "sql/credit_risk_analytics.sql",
    fallbackChip: "6k / 2k / 2k · Train-only EDA",
    input: "Bảng dữ liệu 10,000 × 22 đã gán nhãn Bad/Default cân bằng ~50% mỗi lớp.",
    process: "Chia Stratified 6,000 Train / 2,000 Val / 2,000 Test; truy vấn DuckDB SQL audit chất lượng dữ liệu.",
    outputGate: "Cấm rò rỉ dữ liệu: mọi phép kiểm định Mann-Whitney U, KS và BH-FDR chỉ chạy trên tập Train.",
    symbols: ["split_dataset()", "DatasetSplit", "credit_risk_analytics.sql"],
    icon: "split",
  },
  {
    id: "binning",
    num: "03",
    phase: "Rời rạc hóa",
    title: "2-Stage Monotonic Binning",
    chapter: "ch05",
    module: "src/skorecard/pipeline/bucketing_process.py",
    fallbackChip: "≤6 bins đơn điệu · Specials",
    input: "22 biến liên tục trên Train còn lẫn mã đặc biệt -9 / -8 / -7 và nhiễu đuôi.",
    process: "Giai đoạn 1 DecisionTreeBucketer tạo ≤25 pre-buckets; Giai đoạn 2 OptimalBucketer (CP-SAT) gộp thành ≤6 giỏ đơn điệu.",
    outputGate: "Tỷ lệ Bad Rate tăng/giảm một chiều trên từng biến hợp lệ; cô lập riêng các bucket -9/-8/-7.",
    symbols: ["BucketingProcess", "_make_bucketing_process()", "_find_remapped_specials()"],
    icon: "binning",
  },
  {
    id: "woe",
    num: "04",
    phase: "Mã hóa & Tỉa biến",
    title: "WoE / IV & Suppressor Pruning",
    chapter: "ch06",
    module: "src/credit_scorecard/modeling.py",
    fallbackChip: "13 / 22 biến · -3 suppressors",
    input: "22 biến đã chia giỏ với số đếm Good/Bad và Laplace smoothing trong từng bucket.",
    process: "Biến đổi WoE (ln p_bad / p_good), lọc IV ≥ 0.02, loại đa cộng tuyến |corr| ≤ 0.75 và tỉa 3 biến dấu âm (suppressors).",
    outputGate: "Ma trận 6,000 × 13 biến WoE sạch, không ngược dấu rủi ro (VIF kiểm soát hoàn toàn).",
    symbols: ["select_features_by_iv_and_corr()", "train_champion_scorecard()"],
    icon: "woe",
  },
  {
    id: "models",
    num: "05",
    phase: "Huấn luyện 6 mô hình",
    title: "6-Model Benchmark",
    chapter: "ch07",
    module: "src/credit_scorecard/modeling.py",
    fallbackChip: "6 models · Optuna 5-Fold",
    input: "Tập Train/Val 13 biến WoE (cho Scorecard/Non-Neg) và 22 biến thô + Special Indicators (cho LR/GBDT).",
    process: "Huấn luyện Raw L2/L1 LR, Champion WoE Scorecard, Non-Neg L-BFGS-B, XGBoost và LightGBM (Optuna 5-Fold CV).",
    outputGate: "Champion WoE đạt Test AUC 0.7950 với overfit gap 0.0147 (thấp hơn hẳn 0.0304–0.0419 của GBDT).",
    symbols: ["ChampionScorecard", "NonNegativeWoEScorecard", "tune_and_train_xgboost()", "tune_and_train_lightgbm()"],
    icon: "models",
  },
  {
    id: "eval",
    num: "06",
    phase: "Kiểm định & Thang điểm",
    title: "DeLong, Bootstrap & Scorecard PDO",
    chapter: "ch09",
    module: "src/skorecard/rescale/rescale.py",
    fallbackChip: "PDO 20/600/1 · DeLong p>0.36",
    input: "Dự báo xác suất PD trên Test (n=2,000) và vector trọng số hồi quy Logistic của Champion.",
    process: "Kiểm định Paired DeLong + Bootstrap B=2,000; ánh xạ log-odds sang bảng điểm cộng tính PDO (20 / 600 / 1).",
    outputGate: "Chứng minh chênh lệch AUC không có ý nghĩa thống kê (p > 0.36) và xuất Reason Codes minh bạch từng biến.",
    symbols: ["ScoreCardPoints", "calibrate_to_master_scale()", "_scale_scorecard()"],
    icon: "eval",
  },
  {
    id: "decision",
    num: "07",
    phase: "Hiệu chuẩn & Quản trị",
    title: "Calibration, Cutoff 640 & PSI",
    chapter: "ch10",
    module: "src/credit_scorecard/decisioning.py",
    fallbackChip: "Cutoff ≥ 640 · 5 Gates PASS",
    input: "Bảng điểm Credit Score, ma trận chi phí (EAD $10,000, LGD 45%, Margin 12%) và giả định Prior Shift 50%→5%.",
    process: "So sánh Platt/Isotonic Calibration, khóa ngưỡng duyệt tối ưu trên Validation, tính SHAP và giám sát PSI.",
    outputGate: "Khóa Cutoff Score ≥ 640 (lãi thực tế Test +$75.75/hồ sơ), SHAP additivity 2.22e-16 và 5 Quality Gates PASS.",
    symbols: ["compare_pd_calibrators()", "select_optimal_cutoff_on_val()", "evaluate_pd_prior_correction_scenarios()"],
    icon: "decision",
  },
];

const SENTINEL_LABELS: Record<number, string> = {
  [-9]: "NoBureauRecord (-9)",
  [-8]: "NoUsableTrades (-8)",
  [-7]: "ConditionNotMet (-7)",
};

const BUCKET_PALETTE = [
  "#0f4c81",
  "#0284c7",
  "#0d9488",
  "#d97706",
  "#dc2626",
  "#7c3aed",
  "#64748b",
  "#475569",
];

function bucketColor(bucketId: number): string {
  if (bucketId < 0) return "#f59e0b";
  return BUCKET_PALETTE[Math.abs(bucketId) % BUCKET_PALETTE.length];
}

function NodeIcon({ kind, className }: { kind: PipelineNodeMeta["icon"]; className?: string }) {
  switch (kind) {
    case "data":
      return <Database className={className} />;
    case "split":
      return <Split className={className} />;
    case "binning":
      return <GitBranch className={className} />;
    case "woe":
      return <Filter className={className} />;
    case "models":
      return <Cpu className={className} />;
    case "eval":
      return <Scale className={className} />;
    case "decision":
      return <ShieldCheck className={className} />;
  }
}

export function PipelineFlowVisualizer({
  dark,
  activeCutoff = 640,
  onNavigate,
}: {
  dark: boolean;
  activeCutoff?: number;
  onNavigate: (chapterId: string) => void;
}) {
  const { bundle, presetIdx, featureValues, scored: scoreResult, scoreError: scoringError,
    selectPreset: handlePresetChange, resetPreset: resetCurrentPreset, updateFeatureValue: updateSlider,
    trackedFeature: inspectFeature, setTrackedFeature: setInspectFeature, retryScore } = useCustomerJourney();
  const [selectedIdx, setSelectedIdx] = useState<number>(() => {
    const p = new URLSearchParams(window.location.search).get("stage");
    const parsed = p !== null ? Number.parseInt(p, 10) : NaN;
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= 6 ? parsed : 0;
  });
  const [playing, setPlaying] = useState(false);
  const [showAllMatrix, setShowAllMatrix] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setSelectedIdx((prev) => {
        if (prev >= PIPELINE_NODES.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 2600);
    return () => window.clearInterval(timer);
  }, [playing]);

  const selectedNode = PIPELINE_NODES[selectedIdx] ?? PIPELINE_NODES[0];
  const breakdown = scoreResult?.breakdown ?? [];
  const ereRow = breakdown.find((r) => r.feature === "ExternalRiskEstimate");
  const nSpecials = breakdown.filter((r) => r.raw_value < 0).length;

  const liveChips = useMemo(() => {
    const ereVal = featureValues.ExternalRiskEstimate ?? 0;
    const revVal = featureValues.NetFractionRevolvingBurden ?? 0;
    return [
      `ERE=${ereVal} · Rev=${revVal}%`,
      `Specials: ${nSpecials}/13 · Train fit`,
      ereRow ? `ERE → Bucket ${ereRow.bucket_id}` : "≤6 bins đơn điệu",
      ereRow ? `13 biến · ERE WoE ${ereRow.woe >= 0 ? "+" : ""}${ereRow.woe.toFixed(2)}` : "13 / 22 biến",
      scoreResult ? `z = ${scoreResult.logit.toFixed(2)} → PD ${(scoreResult.pd * 100).toFixed(1)}%` : "6 models",
      scoreResult ? `Score ${scoreResult.credit_score} pts` : "PDO 20/600/1",
      scoreResult ? `${scoreResult.cutoff_decision} · Grade ${scoreResult.risk_grade}` : "Cutoff ≥ 640",
    ];
  }, [featureValues, nSpecials, ereRow, scoreResult]);

  const renderNodeCard = (node: PipelineNodeMeta, idx: number) => {
    const active = idx === selectedIdx;
    const chipText = scoreResult || Object.keys(featureValues).length > 0 ? liveChips[idx] : node.fallbackChip;
    return (
      <button
        key={node.id}
        type="button"
        onClick={() => {
          setPlaying(false);
          setSelectedIdx(idx);
        }}
        className={`group flex-1 min-w-0 text-left rounded-lg border p-3.5 transition flex flex-col justify-between gap-2.5 ${
          active
            ? "border-[#0f4c81] dark:border-sky-400 bg-white dark:bg-slate-900 ring-1 ring-[#0f4c81]/20 dark:ring-sky-400/25 shadow-xs"
            : "border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700"
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-mono font-semibold ${
                  active
                    ? "bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {node.num}
              </span>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {node.phase}
              </span>
            </div>
            <NodeIcon
              kind={node.icon}
              className={`h-4 w-4 shrink-0 transition ${
                active ? "text-[#0f4c81] dark:text-sky-400" : "text-slate-400 group-hover:text-slate-600"
              }`}
            />
          </div>
          <div className="mt-2 text-[13.5px] font-semibold leading-snug text-slate-900 dark:text-slate-100">
            {node.title}
          </div>
        </div>
        <div
          className={`inline-block self-start max-w-full rounded px-2 py-0.5 text-[11px] font-mono leading-tight ${
            active
              ? "bg-sky-50 dark:bg-sky-950/60 text-[#0f4c81] dark:text-sky-300"
              : "bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300"
          }`}
        >
          {chipText}
        </div>
      </button>
    );
  };

  const renderStageVisual = () => {
    if (!scoreResult) {
      return (
        <div className="p-5 text-xs font-mono text-slate-500">
          Đang chạy mô hình Champion Scorecard trên Python backend cho hồ sơ hiện tại...
        </div>
      );
    }

    // Stage 01: Raw Feature Vector & Sentinel Traps
    if (selectedIdx === 0) {
      const topRows = breakdown.slice(0, 8);
      return (
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Hồ sơ thô đầu vào (chưa chia giỏ, chưa chuẩn hóa thang đo)
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Các biến khác nhau về đơn vị (điểm FICO 33–94, tỷ lệ %, số tháng) và có thể chứa mã đặc biệt âm (-9, -8, -7).
              </p>
            </div>
            <span className="rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-2.5 py-1 text-xs font-mono text-amber-800 dark:text-amber-300">
              Mã đặc biệt phát hiện: {nSpecials} / 13 biến
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {topRows.map((row) => {
              const isSpec = row.raw_value < 0;
              const pct = isSpec ? 100 : Math.min(100, Math.max(4, Math.abs(row.raw_value)));
              return (
                <div
                  key={row.feature}
                  className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 px-3 py-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-medium text-slate-700 dark:text-slate-200 truncate">
                      {row.feature}
                    </span>
                    <span
                      className={`font-mono font-semibold shrink-0 ${
                        isSpec ? "text-amber-600 dark:text-amber-400" : "text-[#0f4c81] dark:text-sky-300"
                      }`}
                    >
                      {isSpec ? SENTINEL_LABELS[row.raw_value] ?? row.raw_value : row.raw_value}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isSpec ? "bg-amber-500" : "bg-[#0f4c81] dark:bg-sky-400"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // Stage 02: Stratified 60/20/20 Split & Data Leakage Firewall
    if (selectedIdx === 1) {
      const validCnt = breakdown.length - nSpecials;
      return (
        <div className="p-5 space-y-4">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            Ranh giới chống rò rỉ dữ liệu (Stratified Split 60 / 20 / 20 trên 10,000 hồ sơ)
          </div>
          <div className="flex h-10 w-full rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 text-xs font-medium">
            <div className="w-[60%] bg-[#0f4c81] text-white flex items-center justify-center px-2 text-center">
              Train 60% (6,000) · Fit Binning, WoE, LR
            </div>
            <div className="w-[20%] bg-sky-600 text-white flex items-center justify-center px-2 text-center border-l border-white/30">
              Val 20% (2,000) · Khóa Cutoff 640
            </div>
            <div className="w-[20%] bg-emerald-600 text-white flex items-center justify-center px-2 text-center border-l border-white/30">
              Test 20% (2,000) · Đánh giá mù 1 lần
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-3">
              <div className="text-slate-500 dark:text-slate-400">Hồ sơ đang mô phỏng</div>
              <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                {bundle?.scorecard.preset_applicants[presetIdx]?.label ?? "Hồ sơ tùy chỉnh"}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-3">
              <div className="text-slate-500 dark:text-slate-400">Kiểm tra mã đặc biệt</div>
              <div className="mt-1 font-mono font-semibold text-[#0f4c81] dark:text-sky-300">
                {validCnt} biến hợp lệ · {nSpecials} mã đặc biệt (-9/-8/-7)
              </div>
            </div>
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-3">
              <div className="text-slate-500 dark:text-slate-400">Chuẩn nhãn đích</div>
              <div className="mt-1 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                invert_target=True → y=1 là Default
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Stage 03: Live 2-Stage Monotonic Binning (Pre-buckets -> Optimal CP-SAT Buckets)
    if (selectedIdx === 2) {
      const preRows = bundle?.scorecard.prebucket_tables[inspectFeature] ?? [];
      const finRows = bundle?.scorecard.bucket_tables[inspectFeature] ?? [];
      const activeFeatRow = breakdown.find((r) => r.feature === inspectFeature) ?? breakdown[0];
      const maxErPre = Math.max(0.75, ...preRows.map((r) => Number(r["Event Rate"] ?? 0)));
      const maxErFin = Math.max(0.75, ...finRows.map((r) => Number(r["Event Rate"] ?? 0)));

      return (
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Biến đang soi:</span>
              <select
                value={inspectFeature}
                onChange={(e) => setInspectFeature(e.target.value)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 font-mono text-xs"
              >
                {breakdown.map((b) => (
                  <option key={b.feature} value={b.feature}>
                    {b.feature}
                  </option>
                ))}
              </select>
            </div>
            {activeFeatRow && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-[#0f4c81]/30 dark:border-sky-400/40 bg-sky-50/70 dark:bg-sky-950/40 px-3 py-1.5 text-xs font-mono">
                  <span>Raw = {activeFeatRow.raw_value}</span>
                  <span>→</span>
                  <span className="font-semibold text-[#0f4c81] dark:text-sky-300">
                    Bucket {activeFeatRow.bucket_id}: {activeFeatRow.bucket_label}
                  </span>
                  <span>→</span>
                  <span className="font-semibold">
                    WoE {activeFeatRow.woe >= 0 ? "+" : ""}
                    {activeFeatRow.woe.toFixed(3)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate("ch05")}
                  className="rounded-lg border border-[#0f4c81]/35 dark:border-sky-400/40 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-[#0f4c81] dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition"
                >
                  Mở Phòng Chia Cây &amp; Tính Tay Gini (Chương 05) →
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Stage 1: DecisionTree Pre-buckets colored by target bucket */}
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Bước 3A: DecisionTree Pre-buckets ({preRows.length} nhánh)
                </span>
                <span className="text-[11px] text-slate-500">Cùng màu = gộp về cùng Bucket</span>
              </div>
              <svg viewBox="0 0 420 155" className="w-full h-auto">
                {[0.25, 0.5, 0.75].map((tick) => {
                  const y = 122 - (tick / maxErPre) * 100;
                  return (
                    <g key={tick}>
                      <line x1="28" y1={y} x2="412" y2={y} stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
                      <text x="24" y={y + 3} textAnchor="end" fontSize="8" fill="currentColor" opacity="0.5">
                        {Math.round(tick * 100)}%
                      </text>
                    </g>
                  );
                })}
                {preRows.map((r, i) => {
                  const er = Number(r["Event Rate"] ?? 0);
                  const targetBucket = Number(r.bucket ?? 0);
                  const slotW = 380 / Math.max(preRows.length, 1);
                  const barW = Math.max(4, slotW - 3);
                  const x = 32 + i * slotW;
                  const h = (er / maxErPre) * 100;
                  const y = 122 - h;
                  const color = bucketColor(targetBucket);
                  const isApplicantBucket = activeFeatRow && targetBucket === activeFeatRow.bucket_id;
                  return (
                    <g key={i}>
                      <rect
                        x={x}
                        y={y}
                        width={barW}
                        height={Math.max(2, h)}
                        rx="2"
                        fill={color}
                        fillOpacity={isApplicantBucket ? 0.95 : 0.6}
                        stroke={isApplicantBucket ? (dark ? "#38bdf8" : "#0f172a") : "none"}
                        strokeWidth={isApplicantBucket ? 1.3 : 0}
                      />
                      <text x={x + barW / 2} y="136" textAnchor="middle" fontSize="7.5" fill="currentColor" opacity="0.65">
                        {String(r["pre-bucket"] ?? i)}
                      </text>
                    </g>
                  );
                })}
                <text x="220" y="150" textAnchor="middle" fontSize="8.5" fill="currentColor" opacity="0.6">
                  Trục hoành: Chỉ số pre-bucket · Trục tung: Tỷ lệ Bad Rate
                </text>
              </svg>
            </div>

            {/* Stage 2: Optimal CP-SAT Monotonic Buckets */}
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Bước 3B: Optimal CP-SAT ({finRows.length} Bucket Đơn điệu)
                </span>
                <span className="text-[11px] text-[#0f4c81] dark:text-sky-400 font-medium">
                  Hồ sơ rơi vào ô viền đậm
                </span>
              </div>
              <svg viewBox="0 0 420 155" className="w-full h-auto">
                {[0.25, 0.5, 0.75].map((tick) => {
                  const y = 122 - (tick / maxErFin) * 100;
                  return (
                    <g key={tick}>
                      <line x1="28" y1={y} x2="412" y2={y} stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
                      <text x="24" y={y + 3} textAnchor="end" fontSize="8" fill="currentColor" opacity="0.5">
                        {Math.round(tick * 100)}%
                      </text>
                    </g>
                  );
                })}
                {finRows.map((r, i) => {
                  const er = Number(r["Event Rate"] ?? 0);
                  const bId = Number(r.bucket ?? i);
                  const slotW = 380 / Math.max(finRows.length, 1);
                  const barW = Math.max(16, slotW - 10);
                  const x = 34 + i * slotW;
                  const h = (er / maxErFin) * 100;
                  const y = 122 - h;
                  const color = bucketColor(bId);
                  const isActive = activeFeatRow && bId === activeFeatRow.bucket_id;
                  const matchedMap = bundle?.scorecard.points_table.find(
                    (pt) => pt.feature === inspectFeature && Number(pt.bin_index) === bId
                  )?.map;
                  const lbl = String(matchedMap ?? r.label ?? bId).replace("Special: ", "Spec:");
                  const shortLbl = lbl.length > 13 ? `${lbl.slice(0, 12)}…` : lbl;
                  return (
                    <g key={i}>
                      <rect
                        x={x}
                        y={y}
                        width={barW}
                        height={Math.max(3, h)}
                        rx="3"
                        fill={color}
                        fillOpacity={isActive ? 1 : 0.45}
                        stroke={isActive ? (dark ? "#38bdf8" : "#0f172a") : "none"}
                        strokeWidth={isActive ? 2 : 0}
                      />
                      <text
                        x={x + barW / 2}
                        y={Math.max(12, y - 4)}
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight={isActive ? "700" : "500"}
                        fill="currentColor"
                      >
                        {(er * 100).toFixed(1)}%
                      </text>
                      <text x={x + barW / 2} y="136" textAnchor="middle" fontSize="7.5" fill="currentColor" opacity="0.75">
                        {shortLbl}
                      </text>
                      {isActive && (
                        <text x={x + barW / 2} y="149" textAnchor="middle" fontSize="8" fontWeight="700" fill={dark ? "#38bdf8" : "#0f4c81"}>
                          ▲ Hồ sơ
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        </div>
      );
    }

    // Stage 04: WoE Encoding & Suppressor Pruning Funnel
    if (selectedIdx === 3) {
      const sortedWoe = [...breakdown].sort((a, b) => Math.abs(b.woe) - Math.abs(a.woe));
      const maxAbsWoe = Math.max(1.2, ...sortedWoe.map((r) => Math.abs(r.woe)));
      return (
        <div className="p-5 space-y-4">
          <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">Phễu lọc 22 → 13 biến Champion</div>
              <div className="space-y-2 text-xs">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-2.5 flex justify-between">
                  <span>Raw HELOC</span>
                  <span className="font-mono font-semibold">22 biến</span>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-sky-50/50 dark:bg-sky-950/30 p-2.5 flex justify-between">
                  <span>Lọc IV ≥ 0.02 &amp; |corr| ≤ 0.75</span>
                  <span className="font-mono font-semibold text-[#0f4c81] dark:text-sky-300">16 biến</span>
                </div>
                <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 p-2.5 flex justify-between">
                  <span>Tỉa 3 Suppressors (β &lt; 0)</span>
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">13 biến</span>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-2.5">
                <KaTeXFormula latex={String.raw`\mathrm{WoE}_j = \ln\frac{p_{\text{bad},j}}{p_{\text{good},j}}`} block />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Vector WoE thực tế của 13 biến cho hồ sơ này
                </span>
                <span className="text-[11px] text-slate-500">
                  Trái (Xanh): An toàn (WoE &lt; 0) · Phải (Đỏ): Rủi ro (WoE &gt; 0)
                </span>
              </div>
              <div className="space-y-1.5">
                {sortedWoe.map((row) => {
                  const pct = (Math.abs(row.woe) / maxAbsWoe) * 48;
                  const risk = row.woe >= 0;
                  return (
                    <div key={row.feature} className="grid grid-cols-[170px_1fr_62px] sm:grid-cols-[210px_1fr_66px] items-center gap-2 text-xs">
                      <span className="font-mono truncate text-slate-700 dark:text-slate-300" title={row.feature}>
                        {row.feature}
                      </span>
                      <div className="relative h-4 rounded bg-slate-100 dark:bg-slate-800/80">
                        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-400/70" />
                        <div
                          className={`absolute top-0.5 bottom-0.5 rounded-xs ${risk ? "bg-rose-500" : "bg-emerald-500"}`}
                          style={risk ? { left: "50%", width: `${pct}%` } : { right: "50%", width: `${pct}%` }}
                        />
                      </div>
                      <span className={`font-mono text-right font-medium ${risk ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                        {row.woe >= 0 ? "+" : ""}
                        {row.woe.toFixed(3)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Stage 05: Additive Log-Odds Waterfall + Live Sigmoid Curve
    if (selectedIdx === 4) {
      const sortedContrib = [...breakdown].sort((a, b) => Math.abs(b.logit_contribution) - Math.abs(a.logit_contribution));
      const top6 = sortedContrib.slice(0, 6);
      const restSum = sortedContrib.slice(6).reduce((acc, r) => acc + r.logit_contribution, 0);
      const maxTerm = Math.max(0.5, Math.abs(scoreResult.intercept), Math.abs(scoreResult.logit), ...top6.map((r) => Math.abs(r.logit_contribution)));

      const mapZ = (zVal: number) => 36 + ((Math.max(-4, Math.min(4, zVal)) + 4) / 8) * 310;
      const mapP = (pVal: number) => 160 - Math.max(0, Math.min(1, pVal)) * 130;
      const curvePts = Array.from({ length: 49 }, (_, i) => {
        const zVal = -4 + (i / 48) * 8;
        const pVal = 1 / (1 + Math.exp(-zVal));
        return `${mapZ(zVal).toFixed(1)},${mapP(pVal).toFixed(1)}`;
      }).join(" ");
      const ptX = mapZ(scoreResult.logit);
      const ptY = mapP(scoreResult.pd);
      const breakevenY = mapP(0.2105);

      return (
        <div className="p-5 space-y-4">
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Left: Log-Odds Waterfall */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Cộng tuyến tính Log-Odds: z = β₀ + Σ(βⱼ · WoEⱼ)
              </div>
              <div className="space-y-1.5 text-xs">
                {[
                  { label: "Intercept (β₀)", val: scoreResult.intercept, detail: "Gốc cân bằng 50%" },
                  ...top6.map((r) => ({
                    label: r.feature,
                    val: r.logit_contribution,
                    detail: `${r.coef.toFixed(2)}×${r.woe.toFixed(2)}`,
                  })),
                  { label: "7 biến còn lại", val: restSum, detail: "Tổng cộng dồn" },
                ].map((item) => {
                  const risk = item.val >= 0;
                  const pct = Math.min(100, (Math.abs(item.val) / maxTerm) * 100);
                  return (
                    <div key={item.label} className="grid grid-cols-[155px_1fr_60px] items-center gap-2">
                      <span className="font-mono truncate text-slate-700 dark:text-slate-300" title={item.detail}>
                        {item.label}
                      </span>
                      <div className="h-3 rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded ${risk ? "bg-rose-500/85" : "bg-emerald-500/85"}`}
                          style={{ width: `${Math.max(3, pct)}%` }}
                        />
                      </div>
                      <span className={`font-mono text-right ${risk ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                        {item.val >= 0 ? "+" : ""}
                        {item.val.toFixed(3)}
                      </span>
                    </div>
                  );
                })}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between font-mono font-semibold text-sm text-[#0f4c81] dark:text-sky-300">
                  <span>Tổng Logit z</span>
                  <span>
                    {scoreResult.logit >= 0 ? "+" : ""}
                    {scoreResult.logit.toFixed(4)}
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Interactive Sigmoid Curve */}
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Ánh xạ Sigmoid: Logit z → Xác suất PD
                </span>
                <span className="font-mono font-semibold text-[#0f4c81] dark:text-sky-300">
                  PD = {(scoreResult.pd * 100).toFixed(2)}%
                </span>
              </div>
              <svg viewBox="0 0 380 190" className="w-full h-auto">
                {[0, 0.25, 0.5, 0.75, 1].map((pTick) => (
                  <g key={pTick}>
                    <line x1="36" y1={mapP(pTick)} x2="346" y2={mapP(pTick)} stroke="currentColor" strokeOpacity="0.1" />
                    <text x="30" y={mapP(pTick) + 3} textAnchor="end" fontSize="8" fill="currentColor" opacity="0.55">
                      {Math.round(pTick * 100)}%
                    </text>
                  </g>
                ))}
                <line x1="36" y1={breakevenY} x2="346" y2={breakevenY} stroke="#d97706" strokeDasharray="4 3" strokeWidth="1" />
                <text x="344" y={breakevenY - 4} textAnchor="end" fontSize="8" fill="#d97706">
                  Hòa vốn PD* = 21.05%
                </text>
                <polyline fill="none" stroke={dark ? "#38bdf8" : "#0f4c81"} strokeWidth="2.4" points={curvePts} />
                <line x1={ptX} y1={ptY} x2={ptX} y2={mapP(0)} stroke="#e11d48" strokeDasharray="3 3" strokeWidth="1.2" />
                <line x1="36" y1={ptY} x2={ptX} y2={ptY} stroke="#e11d48" strokeDasharray="3 3" strokeWidth="1.2" />
                <circle cx={ptX} cy={ptY} r="5.5" fill="#e11d48" stroke="#ffffff" strokeWidth="2" />
                <text x={ptX} y={ptY > 45 ? ptY - 10 : ptY + 16} textAnchor="middle" fontSize="9" fontWeight="700" fill="#e11d48">
                  ({scoreResult.logit.toFixed(2)}, {(scoreResult.pd * 100).toFixed(1)}%)
                </text>
                {[-4, -2, 0, 2, 4].map((zTick) => (
                  <text key={zTick} x={mapZ(zTick)} y="176" textAnchor="middle" fontSize="8" fill="currentColor" opacity="0.6">
                    {zTick}
                  </text>
                ))}
              </svg>
            </div>
          </div>
        </div>
      );
    }

    // Stage 06: Scorecard PDO Points Breakdown
    if (selectedIdx === 5) {
      const sortedPts = [...breakdown].sort((a, b) => b.point_deficit - a.point_deficit);
      const maxBar = Math.max(40, ...sortedPts.map((r) => Math.max(r.max_possible_points, r.points)));
      return (
        <div className="p-5 space-y-4">
          <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <KaTeXFormula
              latex={String.raw`\text{Score} = 600 - \frac{20}{\ln 2}\cdot(${scoreResult.logit.toFixed(4)}) = ${scoreResult.exact_continuous_score.toFixed(2)} \;\xrightarrow{\text{round}}\; \mathbf{${scoreResult.credit_score}\text{ điểm}}`}
              block
            />
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Điểm đạt được vs Điểm bị trừ (Deficit) trên từng biến — Sắp theo mức mất điểm lớn nhất
              </span>
              <span className="text-[11px] text-slate-500">
                Xanh: Điểm đạt · Đỏ: Điểm hụt so với bucket tốt nhất (= Reason Code)
              </span>
            </div>
            <div className="space-y-1.5">
              {sortedPts.map((r) => {
                const earnedW = Math.max(0, (r.points / maxBar) * 100);
                const defW = Math.max(0, (r.point_deficit / maxBar) * 100);
                return (
                  <div key={r.feature} className="grid grid-cols-[175px_1fr_92px] sm:grid-cols-[215px_1fr_100px] items-center gap-2 text-xs">
                    <span className="font-mono truncate text-slate-700 dark:text-slate-300">{r.feature}</span>
                    <div className="h-4 w-full rounded bg-slate-100 dark:bg-slate-800/80 flex overflow-hidden">
                      <div className="h-full bg-[#0f4c81] dark:bg-sky-500" style={{ width: `${earnedW}%` }} />
                      {r.point_deficit > 0 && <div className="h-full bg-rose-400/80" style={{ width: `${defW}%` }} />}
                    </div>
                    <span className="font-mono text-right text-[11px] text-slate-700 dark:text-slate-300">
                      {r.points} / {r.max_possible_points}
                      {r.point_deficit > 0 ? <span className="text-rose-600 dark:text-rose-400"> (-{r.point_deficit})</span> : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    // Stage 07: Credit Score Gauge (480..720), Cutoff 640 & Unit Economics
    const minS = 480;
    const maxS = 720;
    const toGaugeX = (s: number) => 20 + ((Math.max(minS, Math.min(maxS, s)) - minS) / (maxS - minS)) * 560;
    const ead = 10000;
    const expRev = (1 - scoreResult.pd) * 0.12 * ead;
    const expLoss = scoreResult.pd * 0.45 * ead;
    const netEp = expRev - expLoss;
    const isApproved = scoreResult.cutoff_decision === "Approve";

    const grades = [
      { g: "E", from: 480, to: 550, fill: "#ef4444" },
      { g: "D", from: 550, to: 580, fill: "#f97316" },
      { g: "C", from: 580, to: 610, fill: "#eab308" },
      { g: "B", from: 610, to: 640, fill: "#38bdf8" },
      { g: "A", from: 640, to: 720, fill: "#10b981" },
    ];

    return (
      <div className="p-5 space-y-4">
        <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              Thước đo Credit Score (Hạng E → A) &amp; Ngưỡng duyệt Val-locked {activeCutoff}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono font-bold ${
                isApproved
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
              }`}
            >
              {scoreResult.cutoff_decision.toUpperCase()} · {scoreResult.credit_score} pts (Grade {scoreResult.risk_grade})
            </span>
          </div>

          <svg viewBox="0 0 600 92" className="w-full h-auto">
            {grades.map((gr) => {
              const x1 = toGaugeX(gr.from);
              const x2 = toGaugeX(gr.to);
              return (
                <g key={gr.g}>
                  <rect x={x1} y="32" width={x2 - x1} height="22" fill={gr.fill} fillOpacity="0.85" />
                  <text x={(x1 + x2) / 2} y="47" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff">
                    {gr.g}
                  </text>
                  <text x={x1} y="70" textAnchor="middle" fontSize="8.5" fill="currentColor" opacity="0.6">
                    {gr.from}
                  </text>
                </g>
              );
            })}
            <text x={toGaugeX(720)} y="70" textAnchor="middle" fontSize="8.5" fill="currentColor" opacity="0.6">
              720
            </text>
            {/* Cutoff vertical marker */}
            <line
              x1={toGaugeX(activeCutoff)}
              y1="24"
              x2={toGaugeX(activeCutoff)}
              y2="62"
              stroke={dark ? "#f8fafc" : "#0f172a"}
              strokeDasharray="3 2"
              strokeWidth="1.8"
            />
            <text x={toGaugeX(activeCutoff)} y="84" textAnchor="middle" fontSize="9" fontWeight="700" fill="currentColor">
              Cutoff {activeCutoff}
            </text>
            {/* Live Applicant Pin */}
            <polygon
              points={`${toGaugeX(scoreResult.credit_score)},30 ${toGaugeX(scoreResult.credit_score) - 6},18 ${toGaugeX(scoreResult.credit_score) + 6},18`}
              fill={dark ? "#38bdf8" : "#0f4c81"}
            />
            <text
              x={toGaugeX(scoreResult.credit_score)}
              y="13"
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fill={dark ? "#38bdf8" : "#0f4c81"}
            >
              {scoreResult.credit_score} pts
            </text>
          </svg>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 text-xs">
          <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 p-3 space-y-1">
            <div className="text-slate-500">Lãi kỳ vọng (1 - PD) × $1,200</div>
            <div className="font-mono text-base font-semibold text-emerald-700 dark:text-emerald-400">
              +${expRev.toFixed(2)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 p-3 space-y-1">
            <div className="text-slate-500">Tổn thất kỳ vọng PD × $4,500</div>
            <div className="font-mono text-base font-semibold text-rose-700 dark:text-rose-400">
              -${expLoss.toFixed(2)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 p-3 space-y-1">
            <div className="text-slate-500">Lợi nhuận kỳ vọng ròng (EP)</div>
            <div
              className={`font-mono text-base font-semibold ${
                netEp >= 0 ? "text-[#0f4c81] dark:text-sky-300" : "text-rose-700 dark:text-rose-400"
              }`}
            >
              {netEp >= 0 ? "+" : "-"}${Math.abs(netEp).toFixed(2)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 px-3.5 py-2.5 text-xs">
          <div>
            <span className="font-semibold text-slate-700 dark:text-slate-200">Top-3 Reason Codes: </span>
            <span className="font-mono text-slate-600 dark:text-slate-300">{scoreResult.top_reason_codes}</span>
          </div>
          <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
            SHAP error: {scoreResult.shap_abs_error.toExponential(2)}
          </span>
        </div>
      </div>
    );
  };

  const matrixRows = useMemo(() => {
    if (showAllMatrix) return breakdown;
    return [...breakdown].sort((a, b) => Math.abs(b.logit_contribution) - Math.abs(a.logit_contribution)).slice(0, 6);
  }, [breakdown, showAllMatrix]);

  return (
    <div className="space-y-5">
      {/* Live Applicant & Raw Input Controls */}
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <label className="flex flex-wrap items-center gap-2 text-xs w-full sm:w-auto">
              <span className="font-semibold text-slate-700 dark:text-slate-200 shrink-0">Hồ sơ Test thực tế:</span>
              <select
                value={presetIdx}
                onChange={(e) => handlePresetChange(Number(e.target.value))}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs w-full sm:w-auto sm:max-w-[300px]"
              >
                {(bundle?.scorecard.preset_applicants ?? []).map((p, idx) => (
                  <option key={p.test_row_index} value={idx}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => {
                if (!playing && selectedIdx >= PIPELINE_NODES.length - 1) setSelectedIdx(0);
                setPlaying((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c81] hover:bg-[#0c3d68] dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white px-3 py-1.5 text-xs font-semibold transition"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? "Tạm dừng" : "Chạy 01 → 07"}
            </button>

            <button
              type="button"
              onClick={resetCurrentPreset}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Khôi phục
            </button>
          </div>

          {scoreResult && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 font-semibold">
                Score: {scoreResult.credit_score}
              </span>
              <span className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1">
                PD: {(scoreResult.pd * 100).toFixed(2)}%
              </span>
              <span className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1">
                Grade {scoreResult.risk_grade}
              </span>
              <span
                className={`rounded-md px-2.5 py-1 font-bold ${
                  scoreResult.cutoff_decision === "Approve"
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                }`}
              >
                {scoreResult.cutoff_decision.toUpperCase()}
              </span>
            </div>
          )}
        </div>

        {/* 4 Key Raw Sliders */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono font-medium truncate">ExternalRiskEstimate: {featureValues.ExternalRiskEstimate ?? 70}</span>
              <button
                type="button"
                onClick={() => updateSlider("ExternalRiskEstimate", featureValues.ExternalRiskEstimate === -9 ? 70 : -9)}
                className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-mono ${
                  featureValues.ExternalRiskEstimate === -9
                    ? "border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                    : "border-slate-200 dark:border-slate-700 text-slate-500"
                }`}
              >
                {featureValues.ExternalRiskEstimate === -9 ? "Bỏ -9" : "Gán -9"}
              </button>
            </div>
            <input
              type="range"
              min={33}
              max={94}
              step={1}
              value={featureValues.ExternalRiskEstimate && featureValues.ExternalRiskEstimate > 0 ? featureValues.ExternalRiskEstimate : 55}
              onChange={(e) => updateSlider("ExternalRiskEstimate", Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="space-y-1">
            <div className="font-mono font-medium truncate">
              NetFractionRevBurden: {featureValues.NetFractionRevolvingBurden ?? 30}%
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.max(0, featureValues.NetFractionRevolvingBurden ?? 30)}
              onChange={(e) => updateSlider("NetFractionRevolvingBurden", Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="space-y-1">
            <div className="font-mono font-medium truncate">
              PercentTradesNeverDelq: {featureValues.PercentTradesNeverDelq ?? 95}%
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.max(0, featureValues.PercentTradesNeverDelq ?? 95)}
              onChange={(e) => updateSlider("PercentTradesNeverDelq", Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono font-medium truncate">
                MSinceRecentInq: {featureValues.MSinceMostRecentInqexcl7days ?? 3}
              </span>
              <button
                type="button"
                onClick={() =>
                  updateSlider(
                    "MSinceMostRecentInqexcl7days",
                    featureValues.MSinceMostRecentInqexcl7days === -7
                      ? -8
                      : featureValues.MSinceMostRecentInqexcl7days === -8
                      ? 3
                      : -7
                  )
                }
                className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-mono ${
                  (featureValues.MSinceMostRecentInqexcl7days ?? 0) < 0
                    ? "border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                    : "border-slate-200 dark:border-slate-700 text-slate-500"
                }`}
              >
                Gán -7/-8
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={24}
              step={1}
              value={Math.max(0, featureValues.MSinceMostRecentInqexcl7days ?? 3)}
              onChange={(e) => updateSlider("MSinceMostRecentInqexcl7days", Number(e.target.value))}
              className="w-full"
            />
          </div>
        </div>
        {scoringError && <div className="text-xs font-mono text-rose-600">{scoringError} <button className="underline" onClick={retryScore}>Thử lại</button></div>}
      </div>

      {/* Directed 2-Lane Architecture Diagram with Live Chips */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-5 sm:p-6 space-y-5">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Giai đoạn 1 · Dữ liệu, Chia giỏ &amp; Chọn biến
            </span>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              Raw 10,000 × 22 → 13 biến WoE sạch
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:items-stretch lg:gap-1.5 gap-3">
            {PIPELINE_NODES.slice(0, 4).map((node, i) => {
              const connectorActive = selectedIdx === i || selectedIdx === i + 1;
              return (
                <div key={node.id} className="contents lg:flex lg:flex-1 lg:min-w-0 lg:items-stretch lg:gap-1.5">
                  {renderNodeCard(node, i)}
                  {i < 3 && (
                    <div className="hidden lg:flex items-center justify-center shrink-0 px-0.5">
                      <ArrowRight
                        className={`h-4 w-4 transition ${
                          connectorActive ? "text-[#0f4c81] dark:text-sky-400" : "text-slate-300 dark:text-slate-700"
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative flex items-center justify-center py-1">
          <div className="absolute inset-x-0 border-t border-dashed border-slate-300/90 dark:border-slate-700" />
          <div className="relative z-10 inline-flex max-w-full items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-center text-xs text-slate-600 dark:text-slate-300 shadow-2xs">
            <ArrowDown className="h-3.5 w-3.5 text-[#0f4c81] dark:text-sky-400 shrink-0" />
            <span>13 biến WoE sạch (Train 6,000 × 13) → Huấn luyện &amp; Quyết định</span>
          </div>
        </div>

        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Giai đoạn 2 · Mô hình, Thang điểm PDO &amp; Quản trị
            </span>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              6 ứng viên → Cutoff ≥ 640 &amp; 5 Quality Gates
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex lg:items-stretch lg:gap-2 gap-3">
            {PIPELINE_NODES.slice(4, 7).map((node, localIdx) => {
              const globalIdx = localIdx + 4;
              const connectorActive = selectedIdx === globalIdx || selectedIdx === globalIdx + 1;
              return (
                <div key={node.id} className="contents lg:flex lg:flex-1 lg:min-w-0 lg:items-stretch lg:gap-2">
                  {renderNodeCard(node, globalIdx)}
                  {localIdx < 2 && (
                    <div className="hidden lg:flex items-center justify-center shrink-0 px-0.5">
                      <ArrowRight
                        className={`h-4 w-4 transition ${
                          connectorActive ? "text-[#0f4c81] dark:text-sky-400" : "text-slate-300 dark:text-slate-700"
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Stage Visual Transformation Canvas + 3-Column Engineering Contract */}
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-medium text-[#0f4c81] dark:text-sky-400">
              Bước {selectedNode.num} / 07 · {selectedNode.phase}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{selectedNode.title}</h3>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-0.5 text-xs font-mono text-slate-600 dark:text-slate-300">
                <FileCode2 className="h-3.5 w-3.5 text-[#0f4c81] dark:text-sky-400" />
                {selectedNode.module}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={selectedIdx === 0}
              onClick={() => {
                setPlaying(false);
                setSelectedIdx((v) => Math.max(0, v - 1));
              }}
              aria-label="Giai đoạn trước"
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 disabled:opacity-35 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={selectedIdx === PIPELINE_NODES.length - 1}
              onClick={() => {
                setPlaying(false);
                setSelectedIdx((v) => Math.min(PIPELINE_NODES.length - 1, v + 1));
              }}
              aria-label="Giai đoạn tiếp theo"
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 disabled:opacity-35 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate(selectedNode.chapter)}
              className="rounded-lg bg-[#0f4c81] hover:bg-[#0c3d68] dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white px-4 py-2 text-xs font-semibold transition"
            >
              Mở Chương {selectedNode.chapter.replace("ch", "")} →
            </button>
          </div>
        </div>

        {/* Live Stage Transformation Visual */}
        <div className="border-b border-slate-200/70 dark:border-slate-800">{renderStageVisual()}</div>

        {/* 3-Column Engineering Contract */}
        <div className="grid gap-5 md:grid-cols-3 p-5 text-[13px] leading-relaxed">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Đầu vào (Input)</div>
            <p className="text-slate-700 dark:text-slate-200">{selectedNode.input}</p>
          </div>
          <div className="space-y-1 md:border-l md:border-slate-200/70 dark:md:border-slate-800 md:pl-5">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Xử lý cốt lõi</div>
            <p className="text-slate-700 dark:text-slate-200">{selectedNode.process}</p>
          </div>
          <div className="space-y-1 md:border-l md:border-slate-200/70 dark:md:border-slate-800 md:pl-5">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Đầu ra &amp; Kiểm soát</div>
            <p className="text-slate-700 dark:text-slate-200">{selectedNode.outputGate}</p>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-900/50 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Hàm / module thực tế:</span>
          {selectedNode.symbols.map((sym) => (
            <code
              key={sym}
              className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[11px] font-mono text-[#0f4c81] dark:text-sky-300"
            >
              {sym}
            </code>
          ))}
        </div>
      </div>

      {/* End-to-End 13-Feature Transformation Matrix */}
      {breakdown.length > 0 && (
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900/60">
          <div className="px-4 py-3 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 dark:bg-slate-900">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Bảng Biến đổi Toàn trình (Raw → Bucket → WoE → β×WoE → Điểm PDO → SHAP)
              </div>
              <div className="text-[11px] text-slate-500">
                Nhấp vào bất kỳ dòng nào để chuyển sang Bước 03 (2-Stage Binning) cho đúng biến đó
              </div>
            </div>
            <div className="flex rounded-md border border-slate-200 dark:border-slate-700 p-0.5 text-[11px] bg-white dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setShowAllMatrix(false)}
                className={`rounded px-2.5 py-1 transition ${
                  !showAllMatrix ? "bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950 font-medium" : "text-slate-600 dark:text-slate-300"
                }`}
              >
                Top 6 biến tác động
              </button>
              <button
                type="button"
                onClick={() => setShowAllMatrix(true)}
                className={`rounded px-2.5 py-1 transition ${
                  showAllMatrix ? "bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950 font-medium" : "text-slate-600 dark:text-slate-300"
                }`}
              >
                Đủ 13 biến Champion
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70">
                <tr className="text-slate-600 dark:text-slate-300">
                  <th className="px-3.5 py-2 text-left font-semibold">Biến (Feature)</th>
                  <th className="px-3 py-2 text-right font-semibold">Raw (01)</th>
                  <th className="px-3 py-2 text-left font-semibold">Bucket (03)</th>
                  <th className="px-3 py-2 text-right font-semibold">WoE (04)</th>
                  <th className="px-3 py-2 text-right font-semibold">Hệ số β</th>
                  <th className="px-3 py-2 text-right font-semibold">β×WoE (05)</th>
                  <th className="px-3 py-2 text-right font-semibold">Điểm PDO (06)</th>
                  <th className="px-3 py-2 text-right font-semibold">SHAP (07)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {matrixRows.map((row) => {
                  const isSpec = row.raw_value < 0;
                  const safeContrib = row.logit_contribution < 0;
                  return (
                    <tr
                      key={row.feature}
                      onClick={() => {
                        setPlaying(false);
                        setInspectFeature(row.feature);
                        setSelectedIdx(2);
                      }}
                      className="cursor-pointer hover:bg-sky-50/50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="px-3.5 py-2 font-mono font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {row.feature}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                          isSpec ? "text-amber-600 dark:text-amber-400 font-semibold" : "text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {row.raw_value}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        #{row.bucket_id}: {row.bucket_label}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                          row.woe < 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {row.woe >= 0 ? "+" : ""}
                        {row.woe.toFixed(4)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {row.coef.toFixed(4)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          safeContrib ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {row.logit_contribution >= 0 ? "+" : ""}
                        {row.logit_contribution.toFixed(4)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-[#0f4c81] dark:text-sky-300 whitespace-nowrap">
                        {row.points} / {row.max_possible_points}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                          row.shap_log_odds < 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {row.shap_log_odds >= 0 ? "+" : ""}
                        {row.shap_log_odds.toFixed(4)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
