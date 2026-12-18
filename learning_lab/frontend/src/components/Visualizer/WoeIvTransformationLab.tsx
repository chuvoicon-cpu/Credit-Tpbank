import { useOptionalCustomerJourney } from "../../context/CustomerJourneyContext";
import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, HelpCircle, Search, Sparkles } from "lucide-react";
import { DataSourceBadge } from "../Common/DataSourceBadge";

import {
  TransformationControls,
  ValueProvenanceDrawer,
  flyNumericToken,
  type ProvenanceLevel,
} from "./DataTransformationEngine";
import type { ModelingBundle, ScorecardXaiBundle } from "../../types/lab";

export type WoeCalcMode = "reference" | "skorecard_iv" | "champion_encoder";

export interface RawBucketCount {
  bucketId: number;
  label: string;
  bad: number;
  good: number;
  championWoe?: number | null;
  coef?: number | null;
  points?: number | null;
}

export interface ComputedWoeBucket extends RawBucketCount {
  total: number;
  badRate: number;
  pBad: number;
  pGood: number;
  ratio: number;
  woe: number;
  diff: number;
  ivComponent: number;
}

export interface WoeIvComputationResult {
  mode: WoeCalcMode;
  smoothing: number;
  epsilon: number;
  sign: "bad_over_good" | "good_over_bad";
  totalBad: number;
  totalGood: number;
  totalCount: number;
  rows: ComputedWoeBucket[];
  totalIv: number | null;
  issue?: string;
}

/**
 * Exact unrounded WoE & IV math matching all three verified repository paths:
 * 1) "reference"        -> src/credit_scorecard/math_reference.py (s=0.5, ln(p_bad/p_good))
 * 2) "skorecard_iv"     -> skorecard.reporting.iv / metrics.woe_1d (eps=1e-4, ln(p_good/p_bad))
 * 3) "champion_encoder" -> category_encoders.WOEEncoder (regularization=1.0, ln(p_bad/p_good))
 */
export function computeWoeIvRows(
  buckets: RawBucketCount[],
  mode: WoeCalcMode,
  customSmoothing?: number
): WoeIvComputationResult {
  const totalBad = buckets.reduce((acc, r) => acc + r.bad, 0);
  const totalGood = buckets.reduce((acc, r) => acc + r.good, 0);
  const totalCount = totalBad + totalGood;

  const smoothing = mode === "reference" ? customSmoothing ?? 0.5 : mode === "champion_encoder" ? 1 : 0;
  const epsilon = mode === "skorecard_iv" ? 0.0001 : 0;
  const sign: "bad_over_good" | "good_over_bad" =
    mode === "skorecard_iv" ? "good_over_bad" : "bad_over_good";

  const invalid = (issue: string): WoeIvComputationResult => ({
    mode, smoothing, epsilon, sign, totalBad, totalGood, totalCount, rows: [], totalIv: null, issue,
  });
  if (!Number.isFinite(smoothing) || smoothing < 0 ||
      buckets.some(({bad, good}) => [bad, good].some(n => !Number.isSafeInteger(n) || n < 0))) {
    return invalid("Hãy kiểm tra số hồ sơ và mức làm mượt.");
  }
  if (!totalBad || !totalGood) return invalid("Cần cả Bad và Good để tính WoE. Hãy đổi nhãn một hồ sơ.");
  const observed = buckets.filter(b => b.bad + b.good > 0);
  const pure = observed.find(b => !b.bad || !b.good);
  if (pure && mode === "reference" && smoothing === 0) {
    return invalid(`Giỏ ${pure.label} có 0 ${pure.bad ? "Good" : "Bad"}. Với s = 0, ${pure.bad ? "phép chia cho 0" : "ln(0)"} không xác định. Tăng s để tính WoE và IV.`);
  }
  const rows: ComputedWoeBucket[] = observed.map((b) => {
    const total = b.bad + b.good;
    const badRate = b.bad / total;
    const pBad = (b.bad + smoothing) / (totalBad + 2 * smoothing) + epsilon;
    const pGood = (b.good + smoothing) / (totalGood + 2 * smoothing) + epsilon;
    const ratio = sign === "bad_over_good" ? pBad / pGood : pGood / pBad;
    const woe = mode === "champion_encoder" && total === 1 ? 0 : Math.log(ratio);
    const diff = sign === "bad_over_good" ? pBad - pGood : pGood - pBad;
    const ivComponent = diff * woe;

    return {
      ...b,
      total,
      badRate,
      pBad,
      pGood,
      ratio,
      woe,
      diff,
      ivComponent,
    };
  });

  const totalIv = rows.reduce((acc, r) => acc + r.ivComponent, 0);
  return {
    mode,
    smoothing,
    epsilon,
    sign,
    totalBad,
    totalGood,
    totalCount,
    rows,
    totalIv,
  };
}

export const EXTERNAL_RISK_TRAIN_FALLBACK: RawBucketCount[] = [
  { bucketId: -3, label: "Special: NoBureauRecord", bad: 183, good: 168, championWoe: 0.08503704268591215, coef: 0.3152, points: 45 },
  { bucketId: 0, label: "[-inf, 65.5)", bad: 1242, good: 323, championWoe: 1.344539575718382, coef: 0.3152, points: 34 },
  { bucketId: 1, label: "[65.5, 70.5)", bad: 608, good: 354, championWoe: 0.5397004782344812, coef: 0.3152, points: 41 },
  { bucketId: 2, label: "[70.5, 74.5)", bad: 351, good: 380, championWoe: -0.07916819952860389, coef: 0.3152, points: 47 },
  { bucketId: 3, label: "[74.5, 81.5)", bad: 397, good: 769, championWoe: -0.6599385095632918, coef: 0.3152, points: 52 },
  { bucketId: 4, label: "[81.5, 84.5)", bad: 107, good: 349, championWoe: -1.1758019273592395, coef: 0.3152, points: 57 },
  { bucketId: 5, label: "[84.5, inf)", bad: 112, good: 657, championWoe: -1.7618171126129771, coef: 0.3152, points: 62 },
];

interface ToyApplicant {
  id: string;
  score: number;
  bad: 0 | 1;
}

const INITIAL_TOY_APPLICANTS: ToyApplicant[] = [
  { id: "KH01", score: 52, bad: 1 },
  { id: "KH02", score: 57, bad: 1 },
  { id: "KH03", score: 61, bad: 1 },
  { id: "KH04", score: 64, bad: 0 },
  { id: "KH05", score: 67, bad: 1 },
  { id: "KH06", score: 70, bad: 1 },
  { id: "KH07", score: 72, bad: 0 },
  { id: "KH08", score: 74, bad: 0 },
  { id: "KH09", score: 77, bad: 1 },
  { id: "KH10", score: 80, bad: 0 },
  { id: "KH11", score: 85, bad: 0 },
  { id: "KH12", score: 90, bad: 0 },
];

const badChip = "rounded bg-rose-100 dark:bg-rose-900/60 px-1 py-0.5 font-bold";
const goodChip = "rounded bg-emerald-100 dark:bg-emerald-900/60 px-1 py-0.5 font-bold";

const STEPS = [
  "Tỷ lệ Bad trong giỏ",
  "Tỷ trọng theo lớp",
  "Tính WoE",
  "Tính IV từng nhóm",
  "Tổng IV",
];

function fmt(n: number | null, d = 4) {
  return n !== null && Number.isFinite(n) ? n.toFixed(d) : "—";
}

function fmtSigned(n: number, d = 4) {
  if (!Number.isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}${n.toFixed(d)}`;
}

/** Interactive SVG plot of y = ln(x) highlighting the active bucket's (ratio, WoE). */
function LnCurvePlot({
  ratio,
  woe,
  sign,
  dark,
}: {
  ratio: number;
  woe: number;
  sign: "bad_over_good" | "good_over_bad";
  dark: boolean;
}) {
  const width = 360;
  const height = 160;
  const padL = 42;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const xMax = Math.max(4.5, Math.ceil(ratio + 0.6));
  const yMin = Math.min(-2.2, woe - 0.2);
  const yMax = Math.max(2.2, woe + 0.2);

  const sx = (x: number) => padL + (x / xMax) * (width - padL - padR);
  const sy = (y: number) =>
    padT + ((yMax - Math.max(yMin, Math.min(yMax, y))) / (yMax - yMin)) * (height - padT - padB);

  const pts: string[] = [];
  for (let i = 0; i <= 80; i++) {
    const x = Math.exp(yMin + (i / 80) * (Math.log(xMax) - yMin));
    const y = Math.log(x);
    if (y >= yMin && y <= yMax) {
      pts.push(`${pts.length === 0 ? "M" : "L"}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`);
    }
  }

  const clampedX = ratio;
  const clampedY = Math.max(yMin, Math.min(yMax, woe));
  const dotX = sx(clampedX);
  const dotY = sy(clampedY);
  const zeroY = sy(0);
  const oneX = sx(1);
  const axisColor = dark ? "#475569" : "#94a3b8";
  const gridColor = dark ? "#1e293b" : "#e2e8f0";
  const textColor = dark ? "#cbd5e1" : "#475569";

  return (
    <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950 p-2.5">
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="font-semibold text-slate-700 dark:text-slate-200">
          Đường cong <span className="font-mono">y = ln(x)</span>
        </span>
        <span className="font-mono text-[#0f4c81] dark:text-sky-300">
          x = {fmt(ratio, 3)} → ln(x) = {fmtSigned(woe, 4)}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label="Đồ thị hàm logarithm tự nhiên ln(x)">
        {/* Reference gridlines y=0 and x=1 */}
        <line x1={padL} y1={zeroY} x2={width - padR} y2={zeroY} stroke={axisColor} strokeDasharray="3 3" />
        <line x1={oneX} y1={padT} x2={oneX} y2={height - padB} stroke={gridColor} strokeDasharray="3 3" />
        {/* Axes */}
        <line x1={padL} y1={padT} x2={padL} y2={height - padB} stroke={axisColor} />
        <line x1={padL} y1={height - padB} x2={width - padR} y2={height - padB} stroke={axisColor} />
        {/* Curve */}
        <path d={pts.join(" ")} fill="none" stroke="#0f4c81" className="dark:stroke-sky-400" strokeWidth={2.2} />
        {/* Drop lines from active point */}
        <line x1={dotX} y1={zeroY} x2={dotX} y2={dotY} stroke="#d97706" strokeDasharray="2 2" strokeWidth={1.3} />
        <line x1={padL} y1={dotY} x2={dotX} y2={dotY} stroke="#d97706" strokeDasharray="2 2" strokeWidth={1.3} />
        {/* Point (1, 0) */}
        <circle cx={oneX} cy={zeroY} r={3.5} fill={axisColor} />
        {/* Active point */}
        <circle cx={dotX} cy={dotY} r={5.5} fill="#d97706" stroke="#ffffff" strokeWidth={1.8} />
        {/* Labels */}
        <text x={oneX + 6} y={zeroY + 14} fontSize="10" fill={textColor}>
          (1, 0) cân bằng
        </text>
        <text x={padL - 6} y={zeroY + 3} fontSize="10" textAnchor="end" fill={textColor}>
          0
        </text>
        <text x={padL - 6} y={sy(2)} fontSize="10" textAnchor="end" fill={textColor}>
          +2
        </text>
        <text x={padL - 6} y={sy(-2)} fontSize="10" textAnchor="end" fill={textColor}>
          -2
        </text>
        <text x={width - padR} y={height - 6} fontSize="10" textAnchor="end" fill={textColor}>
          Tỷ số x = {sign === "bad_over_good" ? "p_Bad / p_Good" : "p_Good / p_Bad"}
        </text>
      </svg>
    </div>
  );
}

export function WoeIvTransformationLab({
  scorecard,
  modeling,
  dark = false,
}: {
  scorecard: ScorecardXaiBundle | null;
  modeling: ModelingBundle | null;
  dark?: boolean;
}) {
  const journey = useOptionalCustomerJourney();
  const pinned = journey?.journeyMode === "score" && !journey.loadingScore
    ? journey.scored?.breakdown.find(r => r.feature === journey.trackedFeature) : undefined;
  const [dataMode, setDataMode] = useState<"toy" | "real">("toy");
  const [selectedFeature, setSelectedFeature] = useState("ExternalRiskEstimate");
  const [calcMode, setCalcMode] = useState<WoeCalcMode>("reference");
  const [customSmoothing, setCustomSmoothing] = useState<number>(0.5);

  // Toy state
  const [toyApplicants, setToyApplicants] = useState<ToyApplicant[]>(INITIAL_TOY_APPLICANTS);
  const [toyCut1, setToyCut1] = useState<number>(65);
  const [toyCut2, setToyCut2] = useState<number>(76);

  // Step & playback state
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [selectedBucketIdx, setSelectedBucketIdx] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1);
  const [animNonce, setAnimNonce] = useState<number>(0);

  // Interactive learning checks
  const [predictionPick, setPredictionPick] = useState<number | null>(null);
  const [fillInput, setFillInput] = useState<string>("");
  const [fillChecked, setFillChecked] = useState<boolean>(false);

  // Feature selection stepper
  const [fsStep, setFsStep] = useState<number>(0);

  // Provenance drawer
  const [provenanceOpen, setProvenanceOpen] = useState<boolean>(false);

  // DOM refs for flying numeric tokens
  const cellRefs = useRef<Record<string, HTMLElement | null>>({});
  const targetRefs = useRef<Record<string, HTMLElement | null>>({});

  const registerCell = (key: string) => (el: HTMLElement | null) => {
    cellRefs.current[key] = el;
  };
  const registerTarget = (key: string) => (el: HTMLElement | null) => {
    targetRefs.current[key] = el;
  };

  // Build raw buckets from either Toy or Real FICO HELOC Train data
  const featureList = useMemo(() => {
    if (scorecard?.scorecard.bucket_tables) {
      return Object.keys(scorecard.scorecard.bucket_tables);
    }
    return ["ExternalRiskEstimate"];
  }, [scorecard]);

  const rawBuckets: RawBucketCount[] = useMemo(() => {
    if (dataMode === "toy") {
      const b0 = toyApplicants.filter((a) => a.score <= toyCut1);
      const b1 = toyApplicants.filter((a) => a.score > toyCut1 && a.score <= toyCut2);
      const b2 = toyApplicants.filter((a) => a.score > toyCut2);
      return [
        { bucketId: 0, label: `Điểm ≤ ${toyCut1}`, bad: b0.filter((x) => x.bad === 1).length, good: b0.filter((x) => x.bad === 0).length },
        { bucketId: 1, label: `(${toyCut1}, ${toyCut2}]`, bad: b1.filter((x) => x.bad === 1).length, good: b1.filter((x) => x.bad === 0).length },
        { bucketId: 2, label: `Điểm > ${toyCut2}`, bad: b2.filter((x) => x.bad === 1).length, good: b2.filter((x) => x.bad === 0).length },
      ];
    }

    return realBuckets(selectedFeature, scorecard);
  }, [dataMode, toyApplicants, toyCut1, toyCut2, scorecard, selectedFeature]);

  const pinnedIdx = pinned ? realBuckets(pinned.feature, scorecard).findIndex(r => r.bucketId === pinned.bucket_id) : -1;
  function realBuckets(selectedFeature: string, scorecard: ScorecardXaiBundle | null) {
    const bt = scorecard?.scorecard.bucket_tables?.[selectedFeature];
    const pts = scorecard?.scorecard.points_table ?? [];
    if (!bt || bt.length === 0) {
      return selectedFeature === "ExternalRiskEstimate" ? EXTERNAL_RISK_TRAIN_FALLBACK : [];
    }

    const ptByBin = new Map<number, Record<string, unknown>>();
    for (const row of pts) {
      if (row.feature === selectedFeature && typeof row.bin_index === "number") {
        ptByBin.set(row.bin_index, row);
      }
    }

    return bt
      .filter((r) => Number(r.Count ?? 0) > 0)
      .map((r) => {
        const bId = Number(r.bucket ?? 0);
        const pt = ptByBin.get(bId);
        return {
          bucketId: bId,
          label: String(pt?.map ?? r.label ?? `Bucket ${bId}`),
          bad: Math.round(Number(r.Event ?? 0)),
          good: Math.round(Number(r["Non-event"] ?? 0)),
          championWoe: typeof pt?.woe === "number" ? pt.woe : null,
          coef: typeof pt?.coef === "number" ? pt.coef : null,
          points: typeof pt?.Points === "number" ? pt.Points : null,
        };
      });
  }

  // Primary computation + 3-path reconciliation on the exact same counts
  const activeCalc = useMemo(
    () => computeWoeIvRows(rawBuckets, calcMode, calcMode === "reference" ? customSmoothing : undefined),
    [rawBuckets, calcMode, customSmoothing]
  );
  const refCalc = useMemo(() => computeWoeIvRows(rawBuckets, "reference", 0.5), [rawBuckets]);
  const skoreCalc = useMemo(() => computeWoeIvRows(rawBuckets, "skorecard_iv"), [rawBuckets]);
  const champCalc = useMemo(() => computeWoeIvRows(rawBuckets, "champion_encoder", 1.0), [rawBuckets]);

  const safeBucketIdx = Math.min(selectedBucketIdx, Math.max(0, activeCalc.rows.length - 1));
  const activeRow = activeCalc.rows[safeBucketIdx] ?? activeCalc.rows[0];
  const refRow = refCalc.rows[safeBucketIdx] ?? refCalc.rows[0];
  const skoreRow = skoreCalc.rows[safeBucketIdx] ?? skoreCalc.rows[0];
  const champRow = champCalc.rows[safeBucketIdx] ?? champCalc.rows[0];

  const singleton = calcMode === "champion_encoder" && activeRow?.total === 1;
  const badFirst = activeCalc.sign === "bad_over_good";
  const ratioName = badFirst ? "p_Bad / p_Good" : "p_Good / p_Bad";
  const modeNote = calcMode === "skorecard_iv"
    ? "WoE này dùng tính IV để chọn biến."
    : calcMode === "reference" ? "Đây là phép tính tay để học cách đo sự khác biệt giữa hai lớp."
    : dataMode === "toy" ? "Đang áp dụng quy tắc mã hóa Champion trên mẫu giả lập." : "Mã hóa để đưa vào hồi quy.";
  const scoreNote = activeRow?.championWoe != null && activeRow.points != null
    ? `Champion dùng WoE ${fmtSigned(activeRow.championWoe)} (Bad/Good, s = 1). Bảng điểm ghi ${activeRow.points} điểm cho giỏ này.`
    : "";

  useEffect(() => {
    setFillInput("");
    setFillChecked(false);
    setPredictionPick(null);
  }, [activeCalc, safeBucketIdx, stepIdx]);

  useEffect(() => {
    if (!playing) return;
    if (activeCalc.issue || provenanceOpen || stepIdx >= STEPS.length - 1) {
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => setStepIdx(stepIdx + 1), 4500 / speed);
    return () => window.clearTimeout(id);
  }, [playing, speed, stepIdx, activeCalc, provenanceOpen]);

  // Trigger flying numeric token animations whenever step, bucket, or replay changes
  useEffect(() => {
    if (provenanceOpen || !activeRow) return;
    const idx = safeBucketIdx;
    const timers: number[] = [];
    const fly = (from: string, to: string, delay: number, tone: "bad" | "good" | "accent" = "accent") => {
      timers.push(window.setTimeout(() => flyNumericToken(
        cellRefs.current[from], targetRefs.current[to], { durationMs: 720 / speed, tone }
      ), 90 + delay / speed));
    };
    if (stepIdx === 0) {
      fly(`bad-${idx}`, "t-bad", 0, "bad");
      fly(`total-${idx}`, "t-count", 180);
      fly("result", `rate-${idx}`, 970);
    } else if (stepIdx === 1) {
      fly(`bad-${idx}`, "t-bad", 0, "bad");
      fly("total-bad", "t-B", 150, "bad");
      fly(`good-${idx}`, "t-good", 340, "good");
      fly("total-good", "t-G", 490, "good");
      fly("result-bad", `pbad-${idx}`, 1220, "bad");
      fly("result-good", `pgood-${idx}`, 1390, "good");
    } else if (stepIdx === 2 || stepIdx === 3) {
      const prefix = stepIdx === 2 ? "t-" : "t-iv-";
      fly(`pbad-${idx}`, prefix + "pbad", badFirst ? 0 : 170, "bad");
      fly(`pgood-${idx}`, prefix + "pgood", badFirst ? 170 : 0, "good");
      if (stepIdx === 3) fly(`woe-${idx}`, "t-iv-woe", 340);
      fly("result", `${stepIdx === 2 ? "woe" : "iv"}-${idx}`, 1120);
    } else {
      activeCalc.rows.forEach((_, i) => fly(`iv-${i}`, `sum-${i}`, i * 120));
      fly("result", "total-iv", activeCalc.rows.length * 120 + 740);
    }
    return () => timers.forEach(id => window.clearTimeout(id));
  }, [stepIdx, activeCalc, activeRow, safeBucketIdx, badFirst, speed, animNonce, provenanceOpen]);

  const provenanceLevels: ProvenanceLevel[] = useMemo(() => {
    if (!activeRow) return [];
    const s = activeCalc.smoothing;
    const isSkore = calcMode === "skorecard_iv";
    const signLabel = activeCalc.sign === "bad_over_good" ? "ln(p_Bad / p_Good)" : "ln(p_Good / p_Bad)";
    return [
      {
        stage: "Cấp 5 · Tổng IV của biến",
        label: `Tổng Information Value (IV) của ${dataMode === "toy" ? "biến mẫu" : selectedFeature}`,
        value: `IV = ${fmt(activeCalc.totalIv, 4)}`,
        formulaLatex: String.raw`\mathrm{IV} = \sum_{i=1}^{${activeCalc.rows.length}} \mathrm{IV}_i = ${fmt(activeCalc.totalIv, 6)}`,
        detail: "Tổng hợp mức phân tách Good và Bad của các giỏ.",
        nextUsage: calcMode === "skorecard_iv" && dataMode === "real" ? "Xếp hạng biến theo IV trước khi kiểm tra tương quan" : "Đối chiếu với IV dùng chọn biến",
      },
      {
        stage: "Cấp 4 · Đóng góp IV của nhóm",
        label: `IV thành phần của giỏ ${activeRow.label}`,
        value: fmt(activeRow.ivComponent, 4),
        formulaLatex:
          activeCalc.sign === "bad_over_good"
            ? String.raw`\mathrm{IV}_i = (p_{b,i} - p_{g,i})\cdot \mathrm{WoE}_i = (${fmt(activeRow.pBad, 4)} - ${fmt(activeRow.pGood, 4)}) \times (${fmtSigned(activeRow.woe, 4)}) \approx ${fmt(activeRow.ivComponent, 4)}`
            : String.raw`\mathrm{IV}_i = (p_{g,i} - p_{b,i})\cdot \mathrm{WoE}_i = (${fmt(activeRow.pGood, 4)} - ${fmt(activeRow.pBad, 4)}) \times (${fmtSigned(activeRow.woe, 4)}) \approx ${fmt(activeRow.ivComponent, 4)}`,
        detail: "Hiệu tỷ trọng luôn cùng dấu với WoE nên IV từng giỏ luôn ≥ 0.",
        nextUsage: "Cộng dồn vào Tổng IV của biến",
      },
      {
        stage: "Cấp 3 · Trọng số bằng chứng (WoE)",
        label: singleton ? "Giỏ chỉ có một hồ sơ" : `WoE (${signLabel})`,
        value: fmtSigned(activeRow.woe, 4),
        formulaLatex: singleton ? undefined :
          activeCalc.sign === "bad_over_good"
            ? String.raw`\mathrm{WoE}_i = \ln\!\left(\frac{${fmt(activeRow.pBad, 6)}}{${fmt(activeRow.pGood, 6)}}\right) = \ln(${fmt(activeRow.ratio, 4)}) = ${fmtSigned(activeRow.woe, 6)}`
            : String.raw`\mathrm{WoE}_i = \ln\!\left(\frac{${fmt(activeRow.pGood, 6)}}{${fmt(activeRow.pBad, 6)}}\right) = \ln(${fmt(activeRow.ratio, 4)}) = ${fmtSigned(activeRow.woe, 6)}`,
        detail: [singleton && "Bộ mã hóa đặt WoE bằng 0 cho giỏ chỉ có một hồ sơ.", modeNote, scoreNote].filter(Boolean).join(" "),
        nextUsage: calcMode === "champion_encoder" ? "Mã hóa giỏ trước khi chấm điểm" : "Nhân với hiệu tỷ trọng để tính IV của giỏ",
      },
      {
        stage: "Cấp 2 · Tỷ trọng trong từng lớp",
        label: "Tỷ trọng theo lớp sau điều chỉnh",
        value: `p_B=${(activeRow.pBad * 100).toFixed(2)}% · p_G=${(activeRow.pGood * 100).toFixed(2)}%`,
        formulaLatex: isSkore
          ? String.raw`p_{b,i} = \frac{${activeRow.bad}}{${activeCalc.totalBad}} + 0.0001 = ${fmt(activeRow.pBad, 6)}, \quad p_{g,i} = \frac{${activeRow.good}}{${activeCalc.totalGood}} + 0.0001 = ${fmt(activeRow.pGood, 6)}`
          : String.raw`p_{b,i} = \frac{${activeRow.bad} + ${s}}{${activeCalc.totalBad} + ${2 * s}} = ${fmt(activeRow.pBad, 6)}, \quad p_{g,i} = \frac{${activeRow.good} + ${s}}{${activeCalc.totalGood} + ${2 * s}} = ${fmt(activeRow.pGood, 6)}`,
        detail: `Lưu ý 3 mẫu số khác nhau: Tổng giỏ = ${activeRow.total}, Tổng Bad toàn tập = ${activeCalc.totalBad}, Tổng Good toàn tập = ${activeCalc.totalGood}.`,
        nextUsage: `Lập tỷ số ${ratioName} rồi lấy log tự nhiên`,
      },
      {
        stage: "Cấp 1 · Đếm hồ sơ gốc trong Bucket",
        label: `Giỏ ${activeRow.label}`,
        value: `${activeRow.bad} Bad · ${activeRow.good} Good`,
        detail: `Trong ${activeRow.total} hồ sơ rơi vào khoảng ${activeRow.label}, có ${activeRow.bad} hồ sơ vỡ nợ (Bad Rate = ${(activeRow.badRate * 100).toFixed(2)}%) và ${activeRow.good} hồ sơ trả tốt.`,
        nextUsage: "Chia cho Tổng Bad và Tổng Good của tập Train",
      },
    ].slice(4 - stepIdx);
  }, [activeRow, activeCalc, calcMode, dataMode, selectedFeature, singleton, modeNote, scoreNote, ratioName, stepIdx]);

  const bestWoe = Math.max(...activeCalc.rows.map(r => r.woe));
  const guessed = predictionPick !== null ? activeCalc.rows[predictionPick] : undefined;

  // Feature selection pipeline data (22 -> 13)
  const fsTable = modeling?.feature_selection.table ?? [];
  const fsStageStats = useMemo(() => {
    return fsTable.map((r) => {
      const lowIv = /low iv|single bin/i.test(r.reason);
      const highCorr = r.reason.toLowerCase().includes("high corr");
      const suppressor = r.reason.toLowerCase().includes("suppressor");
      let dropAtStage = 99;
      if (lowIv) dropAtStage = 1;
      else if (highCorr) dropAtStage = 2;
      else if (suppressor) dropAtStage = 3;
      return { ...r, dropAtStage };
    });
  }, [fsTable]);

  const maxIvBar = Math.max(...fsStageStats.map((r) => r.iv), 0.1);
  const keptCountAtFsStep = fsStageStats.filter((r) => r.dropAtStage > fsStep).length;

  return (
    <div className="space-y-4">
      {pinned && (
        <button type="button" disabled={pinnedIdx < 0}
          className="rounded-lg bg-[#0f4c81] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          onClick={() => {
            setPlaying(false);
            setDataMode("real");
            setSelectedFeature(pinned.feature);
            setSelectedBucketIdx(pinnedIdx);
            setCalcMode("champion_encoder");
            setStepIdx(2);
            setAnimNonce(n => n + 1);
          }}>
          Tra hồ sơ đang ghim · {pinned.feature} = {pinned.raw_value} → giỏ {pinned.bucket_id}
        </button>
      )}
      {/* Top Control Strip: Dataset + Feature + Calculation Convention */}
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Dữ liệu</span>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setDataMode("toy");
                  setStepIdx(0); setPlaying(false);
                  setSelectedBucketIdx(0);
                  setPredictionPick(null);
                  setFillChecked(false);
                }}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  dataMode === "toy"
                    ? "bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                12 hồ sơ mẫu
              </button>
              <button
                type="button"
                onClick={() => {
                  setDataMode("real");
                  setStepIdx(0); setPlaying(false);
                  setSelectedBucketIdx(1);
                  setPredictionPick(null);
                  setFillChecked(false);
                }}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  dataMode === "real"
                    ? "bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                6,000 hồ sơ FICO HELOC
              </button>
            </div>
            <DataSourceBadge source={dataMode === "toy" ? "toy_demo" : "real_experiment"} />
          </div>

          {dataMode === "real" && (
            <label className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Biến Champion:</span>
              <select
                aria-label="Chọn biến để biến đổi WoE và IV"
                value={selectedFeature}
                onChange={(e) => {
                  setSelectedFeature(e.target.value);
                  setSelectedBucketIdx(1);
                  setPredictionPick(null);
                  setFillChecked(false);
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 font-mono text-xs"
              >
                {featureList.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {(stepIdx > 0 || activeCalc.issue) && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-300 mr-1">Cách tính</span>
            {(
              [
                ["reference", "Tính tay · Bad/Good"],
                ["skorecard_iv", "Chọn biến · Good/Bad"],
                ["champion_encoder", "Mã hóa Champion · Bad/Good"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setCalcMode(k);
                  if (k === "reference") setCustomSmoothing(0.5);
                }}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  calcMode === k
                    ? "border-[#0f4c81] bg-[#0f4c81] text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-[#0f4c81]/60"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {calcMode === "reference" && (
            <label className="flex items-center gap-2 text-xs font-mono">
              <span className="text-slate-600 dark:text-slate-300">Làm mượt s = {customSmoothing.toFixed(1)}</span>
              <input
                type="range"
                min={0}
                max={2}
                step={0.1}
                value={customSmoothing}
                onChange={(e) => setCustomSmoothing(Number(e.target.value))}
                className="w-28"
              />
            </label>
          )}
        </div>

        )}
        {/* Toy Interactive Controls: Clickable customer tiles + Cut sliders */}
        {dataMode === "toy" && (
          <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-300">
                Mỗi thẻ là một hồ sơ. Bấm thẻ để đổi <strong>Good ↔ Bad</strong> hoặc kéo ngưỡng để chuyển giỏ.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setToyApplicants(prev => prev.map(a => a.score > toyCut2 ? { ...a, bad: 0 } : a));
                    setSelectedBucketIdx(2);
                    setPlaying(false);
                    setCalcMode("reference");
                    setStepIdx(1);
                  }}
                  className="rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs font-medium text-amber-800 dark:text-amber-300"
                >
                  Thử giỏ 0 Bad
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToyApplicants(INITIAL_TOY_APPLICANTS);
                    setToyCut1(65);
                    setToyCut2(76);
                    setCustomSmoothing(0.5); setSelectedBucketIdx(0); setCalcMode("reference");
                  }}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs"
                >
                  Khôi phục 12 hồ sơ
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
              {toyApplicants.map((a) => {
                const grp = a.score <= toyCut1 ? 0 : a.score <= toyCut2 ? 1 : 2;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() =>
                      setToyApplicants((prev) =>
                        prev.map((item) => (item.id === a.id ? { ...item, bad: item.bad === 1 ? 0 : 1 } : item))
                      )
                    }
                    className={`rounded-lg border p-1.5 text-center transition ${activeRow?.bucketId === grp ? "ring-2 ring-sky-500 ring-offset-1 dark:ring-offset-slate-900" : ""} ${
                      a.bad === 1
                        ? "border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200"
                        : "border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200"
                    }`}
                  >
                    <div className="font-mono text-xs opacity-75">{a.id} · G{grp}</div>
                    <div className="font-mono text-sm font-bold">{a.score}</div>
                    <div className="text-xs font-semibold">{a.bad === 1 ? "BAD" : "GOOD"}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 text-xs font-mono">
              <label className="flex items-center gap-2">
                <span>Ngưỡng cắt 1: {toyCut1}</span>
                <input
                  type="range"
                  min={56}
                  max={toyCut2 - 2}
                  value={toyCut1}
                  onChange={(e) => setToyCut1(Number(e.target.value))}
                  className="flex-1"
                />
              </label>
              <label className="flex items-center gap-2">
                <span>Ngưỡng cắt 2: {toyCut2}</span>
                <input
                  type="range"
                  min={toyCut1 + 2}
                  max={86}
                  value={toyCut2}
                  onChange={(e) => setToyCut2(Number(e.target.value))}
                  className="flex-1"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Unified Transformation Controls */}
      <TransformationControls
        steps={STEPS}
        currentStep={stepIdx}
        playing={playing}
        speed={speed}
        onSelectStep={(i) => {
          setPlaying(false);
          setStepIdx(i);
        }}
        onTogglePlay={() => {
          if (stepIdx >= STEPS.length - 1) setStepIdx(0);
          setPlaying((p) => !p);
        }}
        onReset={() => {
          setPlaying(false);
          setStepIdx(0);
        }}
        onReplay={() => setAnimNonce((n) => n + 1)}
        onChangeSpeed={setSpeed}
      />

      {rawBuckets.some(r => !r.bad && !r.good) && (
        <p role="status" className="text-sm">Giỏ trống được bỏ qua vì không có hồ sơ để tính tỷ lệ.</p>
      )}
      {activeCalc.issue && <p role="alert" className="rounded-lg bg-amber-50 p-4 text-amber-900">{activeCalc.issue}</p>}
      {activeRow && <>
      {/* 3-ZONE VISUAL DATA TRANSFORMATION STAGE: INPUT -> FORMULA -> OUTPUT */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.22fr)_minmax(0,0.96fr)] gap-4 items-stretch">
        {/* ZONE 1: INPUT DATA */}
        <div className="min-w-0 flex flex-col rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/80 shadow-xs overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/50">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#0f4c81] dark:bg-sky-500 text-[11px] font-mono font-bold text-white dark:text-slate-950">
                1
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                Đếm hồ sơ
              </span>
            </div>
            <span className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-0.5 text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
              N = {activeCalc.totalCount.toLocaleString()}
            </span>
          </div>

          <div className="p-4 flex-1 flex flex-col gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chọn một giỏ bên dưới để theo dõi từng con số đi vào công thức.
            </p>
            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
              <table className="w-full text-xs font-mono border-collapse tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200/90 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 text-[11px] font-sans font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2 pl-3 pr-2 text-left">Giỏ</th>
                    <th className="py-2 px-2 text-right text-rose-700 dark:text-rose-400">Bad</th>
                    <th className="py-2 px-2 text-right text-emerald-700 dark:text-emerald-400">Good</th>
                    <th className="py-2 pl-2 pr-3 text-right">Tổng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {activeCalc.rows.map((r, idx) => {
                    const selected = idx === safeBucketIdx;
                    return (
                      <tr
                        key={r.bucketId}
                        onClick={() => {
                          setSelectedBucketIdx(idx);
                          setAnimNonce((n) => n + 1);
                        }}
                        className={`cursor-pointer transition-colors ${
                          selected
                            ? "bg-sky-50/90 dark:bg-sky-950/45 font-semibold"
                            : "hover:bg-slate-50/80 dark:hover:bg-slate-900/60"
                        }`}
                      >
                        <td className={`py-2.5 pl-3 pr-2 font-sans text-xs text-slate-800 dark:text-slate-100 ${selected ? "border-l-2 border-l-[#0f4c81] dark:border-l-sky-400" : "border-l-2 border-l-transparent"}`}>
                          <button type="button" aria-pressed={selected} className="text-left break-words leading-snug">
                            <span className="font-mono font-bold text-[#0f4c81] dark:text-sky-300">G{r.bucketId}</span>
                            <span className="text-slate-400 mx-1">·</span>
                            <span>{r.label}</span>
                          </button>
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <span
                            ref={registerCell(`bad-${idx}`)}
                            className={`inline-block rounded-md px-1.5 py-0.5 ${
                              selected && (stepIdx === 0 || stepIdx === 1)
                                ? "bg-rose-600 text-white font-bold shadow-2xs"
                                : "text-rose-700 dark:text-rose-300"
                            }`}
                          >
                            {r.bad}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <span
                            ref={registerCell(`good-${idx}`)}
                            className={`inline-block rounded-md px-1.5 py-0.5 ${
                              selected && stepIdx === 1
                                ? "bg-emerald-600 text-white font-bold shadow-2xs"
                                : "text-emerald-700 dark:text-emerald-300"
                            }`}
                          >
                            {r.good}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2 pr-3 text-right text-slate-700 dark:text-slate-300">
                          <span
                            ref={registerCell(`total-${idx}`)}
                            className={`inline-block rounded-md px-1.5 py-0.5 ${
                              selected && stepIdx === 0
                                ? "bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-950 font-bold"
                                : ""
                            }`}
                          >
                            {r.total}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-50/90 dark:bg-slate-900/80 font-bold border-t border-slate-200 dark:border-slate-700">
                    <td className="py-2.5 pl-3 pr-2 font-sans text-xs text-slate-700 dark:text-slate-200 border-l-2 border-l-transparent">
                      Tổng
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <span
                        ref={registerCell("total-bad")}
                        className={`inline-block rounded-md px-1.5 py-0.5 ${
                          stepIdx === 1 ? "bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200" : "text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {activeCalc.totalBad}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <span
                        ref={registerCell("total-good")}
                        className={`inline-block rounded-md px-1.5 py-0.5 ${
                          stepIdx === 1 ? "bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200" : "text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {activeCalc.totalGood}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 pr-3 text-right text-slate-800 dark:text-slate-100">
                      {activeCalc.totalCount}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="mt-auto pt-1 flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
              <span>Đang chọn: <strong className="font-mono text-slate-600 dark:text-slate-300">G{activeRow.bucketId}</strong></span>
              <span>{activeCalc.rows.length} giỏ hợp lệ</span>
            </div>
          </div>
        </div>

        {/* ZONE 2: MATHEMATICAL TRANSFORMATION ENGINE */}
        <div className="min-w-0 flex flex-col rounded-2xl border border-[#0f4c81]/30 dark:border-sky-500/35 bg-gradient-to-b from-sky-50/45 via-white to-white dark:from-sky-950/30 dark:via-slate-950/90 dark:to-slate-950/90 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-sky-100 dark:border-sky-900/50 bg-sky-50/70 dark:bg-sky-950/40">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#0f4c81] dark:bg-sky-500 text-[11px] font-mono font-bold text-white dark:text-slate-950">
                2
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-[#0f4c81] dark:text-sky-300">
                Thay số &amp; Biến đổi
              </span>
            </div>
            <span className="rounded-md bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-sky-800 px-2.5 py-0.5 text-[11px] font-mono font-semibold text-[#0f4c81] dark:text-sky-300 truncate max-w-[55%]">
              G{activeRow?.bucketId} · {activeRow?.label}
            </span>
          </div>

          <div className="p-4 sm:p-5 flex-1 flex flex-col gap-4">
            {stepIdx === 0 && activeRow && (
              <div className="flex-1 flex flex-col gap-3.5">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  Bao nhiêu phần trăm hồ sơ trong giỏ này là Bad?
                </div>
                <div className="rounded-xl border border-slate-200/85 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-2xs p-4 sm:p-5 space-y-4">
                  <p className="text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                    Số Bad trong giỏ ÷ Tổng hồ sơ trong giỏ
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-xl font-bold tabular-nums">
                    <span
                      ref={registerTarget("t-bad")}
                      className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-2.5 py-1 text-rose-700 dark:text-rose-300"
                    >
                      {activeRow.bad}
                    </span>
                    <span className="text-slate-400">÷</span>
                    <span
                      ref={registerTarget("t-count")}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-800 dark:text-slate-100"
                    >
                      {activeRow.total}
                    </span>
                    <span className="text-slate-400">=</span>
                    <span
                      ref={registerCell("result")}
                      className="rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 px-3 py-1 text-[#0f4c81] dark:text-sky-300"
                    >
                      {fmt(activeRow.badRate * 100, 2)}%
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-3 rounded-full bg-emerald-500/90 dark:bg-emerald-600/80 overflow-hidden shadow-inner">
                      <div
                        className="h-full bg-rose-500 dark:bg-rose-500 motion-safe:transition-all duration-300"
                        style={{ width: `${activeRow.badRate * 100}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-xs font-medium tabular-nums">
                      <span className="text-rose-700 dark:text-rose-300 font-semibold">
                        {activeRow.bad} Bad ({fmt(activeRow.badRate * 100, 1)}%)
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                        {activeRow.good} Good ({fmt((1 - activeRow.badRate) * 100, 1)}%)
                      </span>
                    </div>
                  </div>
                </div>
                <p className="mt-auto rounded-lg bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  <strong>Bad Rate</strong> cho biết tỷ lệ vỡ nợ <em>trong riêng giỏ này</em>. Bước tiếp theo sẽ đổi mẫu số sang{" "}
                  <strong>toàn lớp Bad và toàn lớp Good</strong> để tính WoE.
                </p>
              </div>
            )}

            {stepIdx === 1 && activeRow && (
              <div className="flex-1 flex flex-col gap-3">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  Trong tất cả hồ sơ Bad, giỏ này chiếm bao nhiêu? Còn Good?
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-950 border border-slate-200/85 dark:border-slate-800 shadow-2xs p-3.5 space-y-2.5 font-mono text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-rose-700 dark:text-rose-400">p_Bad =</span>
                    <span>(</span>
                    <span ref={registerTarget("t-bad")} className="rounded bg-rose-100 dark:bg-rose-900/60 px-1.5 py-0.5 font-bold text-rose-800 dark:text-rose-200">
                      {activeRow.bad}
                    </span>
                    {calcMode !== "skorecard_iv" && <span>+ {activeCalc.smoothing}</span>}
                    <span>) / (</span>
                    <span ref={registerTarget("t-B")} className="rounded bg-rose-50 dark:bg-rose-950 px-1.5 py-0.5 font-bold text-rose-700 dark:text-rose-300">
                      {activeCalc.totalBad}
                    </span>
                    {calcMode !== "skorecard_iv" ? <span>+ {2 * activeCalc.smoothing})</span> : <span>) + 0.0001</span>}
                    <span className="font-bold text-slate-900 dark:text-white">≈ <span ref={registerCell("result-bad")}>{fmt(activeRow.pBad, 4)}</span></span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">p_Good =</span>
                    <span>(</span>
                    <span ref={registerTarget("t-good")} className="rounded bg-emerald-100 dark:bg-emerald-900/60 px-1.5 py-0.5 font-bold text-emerald-800 dark:text-emerald-200">
                      {activeRow.good}
                    </span>
                    {calcMode !== "skorecard_iv" && <span>+ {activeCalc.smoothing}</span>}
                    <span>) / (</span>
                    <span ref={registerTarget("t-G")} className="rounded bg-emerald-50 dark:bg-emerald-950 px-1.5 py-0.5 font-bold text-emerald-700 dark:text-emerald-300">
                      {activeCalc.totalGood}
                    </span>
                    {calcMode !== "skorecard_iv" ? <span>+ {2 * activeCalc.smoothing})</span> : <span>) + 0.0001</span>}
                    <span className="font-bold text-slate-900 dark:text-white">≈ <span ref={registerCell("result-good")}>{fmt(activeRow.pGood, 4)}</span></span>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{calcMode === "skorecard_iv" ? "Sau phép chia, cộng ε = 0.0001 vào từng tỷ trọng." : "Cộng s vào từng số đếm và 2s vào tổng của lớp để tránh chia cho 0 hoặc lấy log của 0 khi s > 0."}</p>
                <div className="mt-auto grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-2.5">
                    <div className="text-[11px] text-slate-500">Mẫu số giỏ</div>
                    <div className="font-mono font-bold text-sm">{activeRow.total}</div>
                    <div className="text-[11px] text-slate-500">→ Bad Rate</div>
                  </div>
                  <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/30 p-2.5">
                    <div className="text-[11px] text-rose-700 dark:text-rose-300">Tổng Bad (B)</div>
                    <div className="font-mono font-bold text-sm text-rose-800 dark:text-rose-200">{activeCalc.totalBad}</div>
                    <div className="text-[11px] text-rose-700 dark:text-rose-300">→ p_Bad</div>
                  </div>
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 p-2.5">
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-300">Tổng Good (G)</div>
                    <div className="font-mono font-bold text-sm text-emerald-800 dark:text-emerald-200">{activeCalc.totalGood}</div>
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-300">→ p_Good</div>
                  </div>
                </div>
              </div>
            )}

            {stepIdx === 2 && singleton && <p className="text-sm">Giỏ chỉ có một hồ sơ. Bộ mã hóa Champion đặt WoE = <strong ref={registerCell("result")}>0</strong> để tránh suy diễn từ một trường hợp.</p>}
            {stepIdx === 2 && !singleton && activeRow && (
              <div className="space-y-3">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  Lấy log tự nhiên của tỷ số {ratioName}
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-950 border border-slate-200/85 dark:border-slate-800 shadow-2xs p-3.5 space-y-2 font-mono text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-[#0f4c81] dark:text-sky-400">WoE = ln(</span>
                    <span
                      ref={registerTarget(badFirst ? "t-pbad" : "t-pgood")}
                      className={badFirst ? badChip : goodChip}
                    >
                      {fmt(activeCalc.sign === "bad_over_good" ? activeRow.pBad : activeRow.pGood, 4)}
                    </span>
                    <span>/</span>
                    <span
                      ref={registerTarget(badFirst ? "t-pgood" : "t-pbad")}
                      className={!badFirst ? badChip : goodChip}
                    >
                      {fmt(activeCalc.sign === "bad_over_good" ? activeRow.pGood : activeRow.pBad, 4)}
                    </span>
                    <span>) ≈ ln({fmt(activeRow.ratio, 4)})</span>
                  </div>
                  <div className="text-base font-bold text-[#0f4c81] dark:text-sky-300">
                    ≈ <span ref={registerCell("result")}>{fmtSigned(activeRow.woe)}</span>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{activeRow.woe === 0 ? "Hai tỷ trọng bằng nhau." : `Tỷ số ${activeRow.ratio > 1 ? "lớn hơn" : "nhỏ hơn"} 1 nên WoE ${activeRow.woe > 0 ? "dương" : "âm"}. Giỏ nghiêng về ${activeRow.pBad > activeRow.pGood ? "Bad" : "Good"}.`}</p>
                <LnCurvePlot ratio={activeRow.ratio} woe={activeRow.woe} sign={activeCalc.sign} dark={dark} />
              </div>
            )}

            {stepIdx === 2 && <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{modeNote} {scoreNote}</p>}

            {stepIdx === 3 && activeRow && (
              <div className="flex-1 flex flex-col gap-3">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  Nhân chênh lệch phân phối với WoE để ra IV nhóm
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-950 border border-slate-200/85 dark:border-slate-800 shadow-2xs p-3.5 space-y-2 font-mono text-xs">
                  <div className="flex flex-wrap items-center gap-1">
                    <span>IV_i = (</span>
                    <span
                      ref={registerTarget(badFirst ? "t-iv-pbad" : "t-iv-pgood")}
                      className={badFirst ? badChip : goodChip}
                    >
                      {fmt(activeCalc.sign === "bad_over_good" ? activeRow.pBad : activeRow.pGood, 4)}
                    </span>
                    <span>−</span>
                    <span
                      ref={registerTarget(badFirst ? "t-iv-pgood" : "t-iv-pbad")}
                      className={!badFirst ? badChip : goodChip}
                    >
                      {fmt(activeCalc.sign === "bad_over_good" ? activeRow.pGood : activeRow.pBad, 4)}
                    </span>
                    <span>) × (</span>
                    <span
                      ref={registerTarget("t-iv-woe")}
                      className="rounded bg-sky-100 dark:bg-sky-900/60 px-1.5 py-0.5 font-bold text-[#0f4c81] dark:text-sky-300"
                    >
                      {fmtSigned(activeRow.woe, 4)}
                    </span>
                    <span>)</span>
                  </div>
                  <div className="text-sm pt-1">
                    = ({fmtSigned(activeRow.diff, 4)}) × ({fmtSigned(activeRow.woe, 4)}) ={" "}
                    <strong ref={registerCell("result")} className="text-emerald-700 dark:text-emerald-400 text-base">
                      {fmt(activeRow.ivComponent, 4)}
                    </strong>
                  </div>
                </div>
                <p className="mt-auto rounded-lg bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Khi chỉ đảo quy ước dấu, hiệu tỷ trọng và WoE cùng đổi dấu. Tích của chúng không đổi và luôn ≥ 0.
                </p>
              </div>
            )}

            {stepIdx === 4 && (
              <div className="space-y-3">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cộng IV của các giỏ ≈ <span ref={registerCell("result")} className="font-mono text-emerald-700 dark:text-emerald-400">{fmt(activeCalc.totalIv)}</span>
                </div>
                <div className="space-y-2">
                  {activeCalc.rows.map((r, idx) => {
                    const pct = activeCalc.totalIv && activeCalc.totalIv > 0 ? (r.ivComponent / activeCalc.totalIv) * 100 : 0;
                    return (
                      <button
                        key={r.bucketId}
                        type="button"
                        onClick={() => {
                          setSelectedBucketIdx(idx);
                          setProvenanceOpen(true);
                        }}
                        className="w-full text-left group rounded-lg p-1.5 hover:bg-slate-50 dark:hover:bg-slate-900/60 transition"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="truncate text-slate-700 dark:text-slate-200 group-hover:text-[#0f4c81]">
                            {r.label}
                          </span>
                          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            <span ref={registerTarget(`sum-${idx}`)}>{fmt(r.ivComponent, 4)}</span> ({pct.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden mt-1">
                          <div className="h-full bg-emerald-600 dark:bg-emerald-400" style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick Provenance Trigger */}
            {stepIdx >= 2 && activeRow && (
              <button
                type="button"
                onClick={() => setProvenanceOpen(true)}
                className="mt-auto w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#0f4c81]/35 dark:border-sky-500/40 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-[#0f4c81] dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition"
              >
                <Search className="h-3.5 w-3.5" />
                Truy ngược nguồn gốc WoE = {fmtSigned(activeRow.woe, 4)} ({stepIdx + 1} cấp)
              </button>
            )}
          </div>
        </div>

        {/* ZONE 3: OUTPUT DATA */}
        <div className="min-w-0 flex flex-col rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/80 shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800/80 bg-emerald-50/55 dark:bg-emerald-950/25">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-emerald-600 dark:bg-emerald-500 text-[11px] font-mono font-bold text-white dark:text-slate-950">
                3
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                Kết quả
              </span>
            </div>
            {stepIdx === 4 && (
              <strong
                className="rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-950 px-2 py-0.5 font-mono text-xs text-emerald-800 dark:text-emerald-300 tabular-nums"
                ref={registerTarget("total-iv")}
              >
                Total IV = {fmt(activeCalc.totalIv)}
              </strong>
            )}
          </div>

          <div className="p-4 flex-1 flex flex-col gap-3">
            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
              <table className="w-full text-right text-xs font-mono border-collapse tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200/90 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 text-[11px] font-sans font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2 pl-3 pr-2 text-left">Giỏ</th>
                    {stepIdx === 0 && <th className="py-2 pl-2 pr-3 text-right">Bad Rate</th>}
                    {stepIdx > 0 && (
                      <>
                        <th className="py-2 px-2 text-right text-rose-700 dark:text-rose-400">p_Bad</th>
                        <th className="py-2 px-2 text-right text-emerald-700 dark:text-emerald-400">p_Good</th>
                      </>
                    )}
                    {stepIdx >= 2 && <th className="py-2 px-2 text-right text-[#0f4c81] dark:text-sky-300">WoE</th>}
                    {stepIdx >= 3 && <th className="py-2 pl-2 pr-3 text-right text-emerald-700 dark:text-emerald-400">IV nhóm</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {activeCalc.rows.map((r, idx) => {
                    const selected = idx === safeBucketIdx;
                    const link = (key: string, value: string, step: number, color = "text-slate-800 dark:text-slate-100", isLast = false) => (
                      <td className={`py-2 ${isLast ? "pl-2 pr-3" : "px-1.5"}`}>
                        <button
                          type="button"
                          title="Nhấp để truy ngược cách tính con số này"
                          className={`rounded-md px-2 py-0.5 font-mono transition hover:bg-sky-100/80 dark:hover:bg-sky-900/50 underline decoration-dotted underline-offset-4 ${color}`}
                          ref={(el) => {
                            cellRefs.current[key] = targetRefs.current[key] = el;
                          }}
                          onClick={() => {
                            setSelectedBucketIdx(idx);
                            setStepIdx(step);
                            setProvenanceOpen(true);
                          }}
                        >
                          {value}
                        </button>
                      </td>
                    );
                    return (
                      <tr
                        key={r.bucketId}
                        className={`transition-colors ${
                          selected
                            ? "bg-sky-50/90 dark:bg-sky-950/45 font-semibold"
                            : "hover:bg-slate-50/80 dark:hover:bg-slate-900/60"
                        }`}
                      >
                        <td
                          className={`py-2 pl-3 pr-2 text-left font-mono font-bold text-[#0f4c81] dark:text-sky-300 ${selected ? "border-l-2 border-l-[#0f4c81] dark:border-l-sky-400" : "border-l-2 border-l-transparent"}`}
                          title={r.label}
                        >
                          G{r.bucketId}
                        </td>
                        {stepIdx === 0 && link(`rate-${idx}`, fmt(100 * r.badRate, 2) + "%", 0, "text-[#0f4c81] dark:text-sky-300 font-semibold", true)}
                        {stepIdx > 0 && (
                          <>
                            {link(`pbad-${idx}`, fmt(r.pBad), 1, "text-rose-700 dark:text-rose-300", false)}
                            {link(`pgood-${idx}`, fmt(r.pGood), 1, "text-emerald-700 dark:text-emerald-300", stepIdx === 1)}
                          </>
                        )}
                        {stepIdx >= 2 && link(`woe-${idx}`, fmtSigned(r.woe), 2, "text-[#0f4c81] dark:text-sky-300 font-semibold", stepIdx === 2)}
                        {stepIdx >= 3 && link(`iv-${idx}`, fmt(r.ivComponent), 3, "text-emerald-700 dark:text-emerald-300 font-semibold", true)}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {calcMode === "champion_encoder" && stepIdx >= 3 && (
              <p className="rounded-lg bg-amber-50/60 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/60 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                IV ở đây chỉ để minh họa. Champion dùng bộ mã hóa này để tạo WoE, còn IV chọn biến được tính riêng.
              </p>
            )}

            {stepIdx === 1 && (
              <div className="space-y-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 text-xs">
                <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Eye className="size-3.5 text-[#0f4c81] dark:text-sky-400" /> Dự đoán trước bước 3
                </h4>
                <p className="text-slate-600 dark:text-slate-300">Giỏ nào có WoE cao nhất khi dùng ln({ratioName})?</p>
                {calcMode === "champion_encoder" && <p className="text-slate-500">Giỏ chỉ có một hồ sơ được gán WoE bằng 0.</p>}
                <div className="flex flex-wrap gap-1.5">
                  {activeCalc.rows.map((r, i) => (
                    <button
                      key={r.bucketId}
                      type="button"
                      aria-pressed={predictionPick === i}
                      onClick={() => setPredictionPick(i)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1 font-mono font-semibold aria-pressed:bg-[#0f4c81] aria-pressed:border-[#0f4c81] aria-pressed:text-white transition"
                    >
                      G{r.bucketId}
                    </button>
                  ))}
                </div>
                {guessed && (
                  <p role="status" className="font-medium text-slate-700 dark:text-slate-200">
                    {guessed.woe === bestWoe ? "Đúng rồi! Sang bước 3 để xem phép tính." : "Thử so sánh lại các tỷ số theo đúng thứ tự chia."}
                  </p>
                )}
              </div>
            )}

            {stepIdx === 2 && (
              <div className="space-y-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 text-xs">
                <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <HelpCircle className="size-3.5 text-[#0f4c81] dark:text-sky-400" /> Tự tính IV của G{activeRow.bucketId}
                </h4>
                <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300">({badFirst ? "p_Bad − p_Good" : "p_Good − p_Bad"}) × WoE</p>
                <div className="flex gap-2">
                  <input
                    aria-label="IV của giỏ"
                    type="number"
                    step="any"
                    value={fillInput}
                    onChange={(e) => {
                      setFillInput(e.target.value);
                      setFillChecked(false);
                    }}
                    className="min-w-0 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs"
                  />
                  <button
                    type="button"
                    disabled={!fillInput.trim() || !Number.isFinite(Number(fillInput))}
                    onClick={() => setFillChecked(true)}
                    className="rounded-lg bg-[#0f4c81] hover:bg-[#0c3d68] px-3 py-1.5 text-white font-semibold whitespace-nowrap disabled:opacity-50 transition"
                  >
                    Kiểm tra
                  </button>
                </div>
                {fillChecked && (
                  <p role="status" className="font-medium text-slate-700 dark:text-slate-200">
                    {Math.abs(Number(fillInput) - activeRow.ivComponent) <= 0.005
                      ? "Chuẩn xác! Sai số trong khoảng ±0.005."
                      : "Kiểm tra thứ tự phép trừ và dấu của WoE."}
                  </p>
                )}
              </div>
            )}

            <div className="mt-auto rounded-lg bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Bấm bất kỳ số nào trong bảng để xem cách tính chi tiết. Hệ thống chỉ làm tròn khi hiển thị.
            </div>
          </div>
        </div>
      </div>

      {stepIdx === 4 && (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-4 space-y-3 text-sm">
          <h4 className="font-semibold">Cùng giỏ G{activeRow.bucketId} · Ba cách dùng số đếm</h4>
          <div className="grid grid-cols-3 gap-3">
            <div>Tính tay · Bad/Good · s = 0.5<strong className="block">WoE {fmtSigned(refRow.woe)} · IV cả biến {fmt(refCalc.totalIv)}</strong></div>
            <div>Chọn biến · Good/Bad · ε = 0.0001<strong className="block">WoE {fmtSigned(skoreRow.woe)} · IV cả biến {fmt(skoreCalc.totalIv)}</strong></div>
            <div>Mã hóa Champion · Bad/Good · s = 1<strong className="block">WoE {fmtSigned(champRow.woe)} {activeRow.points != null && `· ${activeRow.points} điểm`}</strong></div>
          </div>
          <p>Chỉ đổi dấu thì IV giữ nguyên. Ở đây IV khác nhau vì cách tính tay cộng vào số đếm, còn cách chọn biến cộng ε sau phép chia.</p>
        </div>
      )}
      </>}

      {/* Animated Feature Selection Pipeline (22 -> 13 Champion) */}
      {stepIdx === 4 && dataMode === "real" && fsStageStats.length > 0 && (
        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Sparkles className="h-4 w-4 text-[#0f4c81] dark:text-sky-400" />
                Hành trình Lọc 22 Biến → 13 Biến Champion (Dữ liệu Train thật)
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Phân biệt rõ: <strong>IV dùng để xếp hạng &amp; chọn biến</strong>, còn <strong>WoE dùng để mã hóa dữ liệu đầu vào</strong> của Logistic Regression.
              </p>
            </div>
            <span className="rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 px-3 py-1 font-mono text-xs font-bold text-emerald-800 dark:text-emerald-300">
              Còn lại: {keptCountAtFsStep} / {fsStageStats.length} biến
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-4">
            {[
              "1. Xếp hạng IV (22 biến)",
              "2. Lọc IV < 0.02 (-2 biến)",
              "3. Lọc |corr| > 0.75 (-4 biến)",
              "4. Tỉa 3 Suppressor (còn 13)",
            ].map((lbl, idx) => (
              <button
                key={lbl}
                type="button"
                onClick={() => setFsStep(idx)}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  fsStep === idx
                    ? "border-[#0f4c81] bg-[#0f4c81] text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950 font-semibold"
                    : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 text-slate-700 dark:text-slate-200"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {fsStageStats.map((item) => {
              const droppedNow = item.dropAtStage === fsStep;
              const droppedEarlier = item.dropAtStage < fsStep;
              const isDropped = droppedNow || droppedEarlier;
              return (
                <div
                  key={item.feature}
                  className={`rounded-lg border px-3 py-2 transition-all duration-300 ${
                    droppedNow
                      ? "border-rose-400 bg-rose-50/80 dark:border-rose-800 dark:bg-rose-950/40"
                      : droppedEarlier
                      ? "border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 opacity-45"
                      : "border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-mono font-semibold truncate ${isDropped ? "line-through text-slate-500" : "text-slate-900 dark:text-slate-100"}`}>
                      {item.feature}
                    </span>
                    <span className="font-mono text-xs shrink-0">IV = {item.iv.toFixed(4)}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        isDropped ? "bg-rose-400" : "bg-[#0f4c81] dark:bg-sky-400"
                      }`}
                      style={{ width: `${Math.max(4, (item.iv / maxIvBar) * 100)}%` }}
                    />
                  </div>
                  {isDropped && (
                    <div className="mt-1 text-xs text-rose-700 dark:text-rose-300">
                      ✕ Loại: {item.reason}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Multi-level Value Provenance Drawer */}
      <ValueProvenanceDrawer
        open={provenanceOpen}
        title={stepIdx >= 2 ? `Nguồn gốc WoE = ${activeRow ? fmtSigned(activeRow.woe, 4) : "—"}` : `Nguồn gốc · ${STEPS[stepIdx]}`}
        subtitle={`${dataMode === "toy" ? "12 hồ sơ mẫu" : selectedFeature} · Giỏ ${activeRow?.label ?? ""}`}
        levels={provenanceLevels}
        onClose={() => setProvenanceOpen(false)}
        onReplay={() => setAnimNonce((n) => n + 1)}
      />
    </div>
  );
}
