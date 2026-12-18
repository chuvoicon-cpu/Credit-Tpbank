import { ThresholdScan } from "./ThresholdScan";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, GitBranch, Pause, Play, RotateCcw } from "lucide-react";
import { KaTeXFormula } from "../Math/KaTeXFormula";
import { ChartReadingGuide } from "../Charts/ChartReadingGuide";

export interface NodeStats {
  id?: number;
  range: string;
  n: number;
  good: number;
  bad: number;
  p_bad: number;
  gini: number;
  entropy: number;
}

export interface VisibleTreeNode {
  id: number;
  depth: number;
  range: string;
  is_current_leaf: boolean;
  is_just_split: boolean;
  is_newborn: boolean;
  threshold: number | null;
  n_samples: number;
  good: number;
  bad: number;
  bad_rate: number;
  gini: number;
  entropy: number;
  left: number | null;
  right: number | null;
}

export interface CandidateThreshold {
  threshold: number;
  u_left?: number;
  u_right?: number;
  n_left: number;
  good_left: number;
  bad_left: number;
  p_left: number;
  gini_left: number;
  entropy_left: number;
  n_right: number;
  good_right: number;
  bad_right: number;
  p_right: number;
  gini_right: number;
  entropy_right: number;
  weighted_gini: number;
  gini_gain: number;
  weighted_imp_dec: number;
  weighted_entropy: number;
  info_gain_entropy: number;
  is_winner: boolean;
}

export interface CompetingLeaf {
  node_id: number;
  range: string;
  n: number;
  best_threshold: number;
  gini_gain: number;
  weighted_imp_dec: number;
  is_chosen: boolean;
}

export interface LeafWoeRow {
  node_id: number;
  range: string;
  n: number;
  good: number;
  bad: number;
  bad_rate: number;
  p_bad: number;
  p_good: number;
  woe: number;
  iv_contrib: number;
}

export interface TreeGrowthStage {
  round: number;
  title: string;
  split_node_id: number | null;
  split_range: string;
  threshold: number | null;
  parent_stats: NodeStats;
  left_stats: NodeStats | null;
  right_stats: NodeStats | null;
  weighted_gini_after: number | null;
  gini_gain: number | null;
  weighted_impurity_decrease: number | null;
  weighted_entropy_after: number | null;
  info_gain_entropy: number | null;
  candidate_thresholds: CandidateThreshold[];
  midpoint_meta?: { n_unique: number; n_total_midpoints: number; n_feasible_midpoints: number };
  competing_leaves: CompetingLeaf[];
  visible_nodes: VisibleTreeNode[];
  current_leaves_woe: LeafWoeRow[];
  total_iv: number;
}

export interface TreeGrowthPayload {
  feature: string;
  n_total_valid: number;
  min_samples_leaf: number;
  stages: TreeGrowthStage[];
}

export interface CuttingMethodSpec {
  key: string;
  label: string;
  n_bins: number;
  total_iv: number;
  is_monotonic: boolean;
  splits: number[];
  formula_latex: string;
  how_it_cuts: string;
  code_ref: string;
}

export interface CuttingMethodsPayload {
  feature: string;
  x_min: number;
  x_max: number;
  n_valid: number;
  methods: CuttingMethodSpec[];
}

export interface PrebucketMergeItem {
  prebucket_id: number;
  raw_label: string;
  count: number;
  event_rate: number;
  target_bucket: number;
  breaks_monotonicity: boolean;
}

export interface MergedGroupItem {
  bucket_id: number;
  raw_label: string;
  prebucket_ids: number[];
  count: number;
  event_rate: number;
  woe: number;
  iv: number;
}

export interface Stage2MergePayload {
  trend: string;
  n_prebuckets_valid: number;
  n_final_valid: number;
  n_violations_before: number;
  n_violations_after: number;
  prebuckets: PrebucketMergeItem[];
  merged_groups: MergedGroupItem[];
}

export function DecisionTreeSplitLab({
  treeGrowth,
  cuttingMethods = null,
  stage2Merge = null,
  feature,
  dark,
}: {
  treeGrowth: TreeGrowthPayload | null;
  cuttingMethods?: CuttingMethodsPayload | null;
  stage2Merge?: Stage2MergePayload | null;
  feature: string;
  dark: boolean;
}) {
  const stages = treeGrowth?.stages ?? [];
  const [roundIdx, setRoundIdx] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [selectedCandIdx, setSelectedCandIdx] = useState(0);
  const [selectedLeafIdx, setSelectedLeafIdx] = useState(0);

  // Reset round to Split 1 when feature or stage count changes
  useEffect(() => {
    setPlaying(false);
    setRoundIdx(stages.length > 1 ? 1 : 0);
  }, [feature, stages.length]);

  const safeRoundIdx = Math.min(roundIdx, Math.max(0, stages.length - 1));
  const stage = stages[safeRoundIdx];

  // Auto-select winning candidate threshold whenever round changes
  useEffect(() => {
    if (!stage || stage.candidate_thresholds.length === 0) {
      setSelectedCandIdx(0);
      return;
    }
    const winIdx = stage.candidate_thresholds.findIndex((c) => c.is_winner);
    setSelectedCandIdx(winIdx >= 0 ? winIdx : 0);
    setSelectedLeafIdx(0);
  }, [safeRoundIdx, stage]);

  // Playback timer
  useEffect(() => {
    if (!playing || stages.length <= 1) return;
    const timer = window.setInterval(() => {
      setRoundIdx((prev) => {
        if (prev >= stages.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 2800);
    return () => window.clearInterval(timer);
  }, [playing, stages.length]);

  // Map internal node_id -> round that split it (so clicking tree nodes jumps to that split)
  const splitRoundByNode = useMemo(() => {
    const m = new Map<number, number>();
    stages.forEach((s) => {
      if (s.split_node_id !== null) m.set(s.split_node_id, s.round);
    });
    return m;
  }, [stages]);

  // Compute SVG tree coordinates for stage.visible_nodes
  const treeLayout = useMemo(() => {
    if (!stage || stage.visible_nodes.length === 0) return null;
    const nodes = stage.visible_nodes;
    const byId = new Map<number, VisibleTreeNode>(nodes.map((n) => [n.id, n]));
    const maxDepth = Math.max(...nodes.map((n) => n.depth), 0);

    let leafCounter = 0;
    const coords = new Map<number, { x: number; y: number }>();
    const assign = (id: number): number => {
      const node = byId.get(id)!;
      const y = 44 + node.depth * 112;
      if (node.is_current_leaf || node.left === null || node.right === null) {
        const x = 86 + leafCounter * 158;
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

    const width = Math.max(540, leafCounter * 158 + 20);
    const height = Math.max(160, (maxDepth + 1) * 112 + 20);
    return { nodes, coords, width, height };
  }, [stage]);

  if (!treeGrowth || !stage) {
    return (
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-6 text-xs font-mono text-slate-500">
        Đang chạy DecisionTreeClassifier để trích xuất từng nhát cắt và phép tính Gini...
      </div>
    );
  }

  const cands = stage.candidate_thresholds;
  const safeCandIdx = Math.min(selectedCandIdx, Math.max(0, cands.length - 1));
  const cand = cands[safeCandIdx] ?? null;
  const leavesWoe = stage.current_leaves_woe;
  const safeLeafIdx = Math.min(selectedLeafIdx, Math.max(0, leavesWoe.length - 1));
  const activeLeaf = leavesWoe[safeLeafIdx] ?? null;
  const parent = stage.parent_stats;
  const nTotalValid = Math.max(treeGrowth.n_total_valid, 1);

  return (
    <div className="space-y-5">
      {/* 1. Split Playback & Round Timeline Bar */}
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!playing && safeRoundIdx >= stages.length - 1) setRoundIdx(0);
                setPlaying((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c81] hover:bg-[#0c3d68] dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white px-3 py-1.5 text-xs font-semibold transition"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? "Tạm dừng" : "Chạy từng nhát cắt"}
            </button>
            <button
              type="button"
              disabled={safeRoundIdx <= 0}
              onClick={() => {
                setPlaying(false);
                setRoundIdx((v) => Math.max(0, v - 1));
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Trước
            </button>
            <button
              type="button"
              disabled={safeRoundIdx >= stages.length - 1}
              onClick={() => {
                setPlaying(false);
                setRoundIdx((v) => Math.min(stages.length - 1, v + 1));
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              Tiếp
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setRoundIdx(0);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Đặt lại
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1">
              Số lá hiện tại: <strong>{leavesWoe.length}</strong>
            </span>
            <span className="rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 px-2.5 py-1 text-emerald-800 dark:text-emerald-300">
              Tổng IV (tạm tính): <strong>{stage.total_iv.toFixed(4)}</strong>
            </span>
          </div>
        </div>

        {/* Clickable Split Pills */}
        <div className="flex flex-wrap gap-1.5">
          {stages.map((st, idx) => {
            const active = idx === safeRoundIdx;
            const label = st.round === 0 ? "Gốc (0)" : `Nhát ${st.round}: ≤ ${st.threshold}`;
            return (
              <button
                key={st.round}
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setRoundIdx(idx);
                }}
                className={`rounded-md border px-2.5 py-1 text-xs font-mono transition ${
                  active
                    ? "border-[#0f4c81] dark:border-sky-400 bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950 font-semibold"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-slate-300"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Formula First: Exact Split Calculation (Midpoint + Gini Impurity + Gini Gain) */}
      {cand && (
        <div className="rounded-xl border border-[#0f4c81]/30 dark:border-sky-500/35 bg-gradient-to-b from-sky-50/45 via-white to-white dark:from-sky-950/30 dark:via-slate-950/90 dark:to-slate-950/90 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 dark:border-sky-900/50 pb-2.5">
            <div>
              <div className="text-sm font-bold text-[#0f4c81] dark:text-sky-300">
                01 · Công thức Tính Nhát Cắt trên nút #{parent.id ?? 0} {stage.split_range} (đang xét t = {cand.threshold})
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Xem công thức tạo trung điểm và tính độ giảm bất thuần Gini Gain trước, sau đó quan sát cây quyết định và đồ thị minh họa ngay bên dưới.
              </p>
            </div>
            {stage.midpoint_meta && (
              <span className="rounded-md border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 px-2.5 py-1 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                {stage.midpoint_meta.n_unique} giá trị riêng → {stage.midpoint_meta.n_total_midpoints} trung điểm →{" "}
                <strong>{stage.midpoint_meta.n_feasible_midpoints}</strong> đạt min_leaf
              </span>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2 items-stretch">
            {/* Formula Card A: Midpoint Rule + Node Gini */}
            <div className="rounded-xl border border-slate-200/85 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-3 text-xs overflow-x-auto">
              <div className="font-semibold text-[#0f4c81] dark:text-sky-300">
                Bước A · Tạo điểm cắt ứng viên (Quy tắc Trung điểm) &amp; Gini Node Cha
              </div>
              {cand.u_left !== undefined && cand.u_right !== undefined ? (
                <div className="rounded-lg bg-sky-50/60 dark:bg-sky-950/35 border border-sky-200/70 dark:border-sky-900/60 px-3 py-2">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">
                    Trung điểm giữa 2 giá trị liên tiếp ({cand.u_left} và {cand.u_right}):
                  </div>
                  <KaTeXFormula
                    latex={String.raw`t = \frac{u_{\text{trái}} + u_{\text{phải}}}{2} = \frac{${cand.u_left} + ${cand.u_right}}{2} = \mathbf{${cand.threshold}}`}
                    block
                  />
                </div>
              ) : (
                <div className="rounded-lg bg-sky-50/60 dark:bg-sky-950/35 border border-sky-200/70 dark:border-sky-900/60 px-3 py-2 font-mono">
                  Ngưỡng cắt ứng viên hiện tại: <strong>t = {cand.threshold}</strong>
                </div>
              )}
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">
                  Độ bất thuần Node Cha (trước khi cắt):
                </div>
                <KaTeXFormula
                  latex={String.raw`G_{\text{parent}} = 2\,p(1-p) = 2(${parent.p_bad.toFixed(4)})(1 - ${parent.p_bad.toFixed(4)}) = \mathbf{${parent.gini.toFixed(5)}}`}
                  block
                />
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">
                  Độ bất thuần 2 nhánh con (Trái ≤ {cand.threshold} và Phải &gt; {cand.threshold}):
                </div>
                <KaTeXFormula
                  latex={String.raw`G_L = 2(${cand.p_left.toFixed(4)})(${(1 - cand.p_left).toFixed(4)}) = ${cand.gini_left.toFixed(4)}, \qquad G_R = 2(${cand.p_right.toFixed(4)})(${(1 - cand.p_right).toFixed(4)}) = ${cand.gini_right.toFixed(4)}`}
                  block
                />
              </div>
            </div>

            {/* Formula Card B: Weighted Gini + Gini Gain + Priority */}
            <div className="rounded-xl border border-slate-200/85 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-3 text-xs overflow-x-auto flex flex-col">
              <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                Bước B · Gini sau cắt, Mức giảm Gini Gain (ΔG) &amp; Độ ưu tiên Best-First
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">
                  Gini trung bình có trọng số sau tách:
                </div>
                <KaTeXFormula
                  latex={String.raw`G_{\text{split}} = \frac{n_L}{n}G_L + \frac{n_R}{n}G_R = \frac{${cand.n_left}}{${parent.n}}(${cand.gini_left.toFixed(4)}) + \frac{${cand.n_right}}{${parent.n}}(${cand.gini_right.toFixed(4)}) = \mathbf{${cand.weighted_gini.toFixed(5)}}`}
                  block
                />
              </div>
              <div className="rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 px-3 py-2 space-y-1">
                <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
                  Mức giảm bất thuần (chọn ngưỡng t có ΔG lớn nhất):
                </div>
                <KaTeXFormula
                  latex={String.raw`\Delta G(t) = G_{\text{parent}} - G_{\text{split}} = ${parent.gini.toFixed(5)} - ${cand.weighted_gini.toFixed(5)} = \mathbf{${cand.gini_gain.toFixed(5)}}`}
                  block
                />
                <KaTeXFormula
                  latex={String.raw`\text{Priority (Best-First)} = \frac{${parent.n}}{${nTotalValid}}\,\Delta G = \mathbf{${cand.weighted_imp_dec.toFixed(5)}}`}
                  block
                />
              </div>
              <div className="mt-auto pt-2 border-t border-slate-100 dark:border-slate-800 font-mono text-[11.5px] text-slate-600 dark:text-slate-300">
                Đối chiếu Entropy: H_parent = {parent.entropy.toFixed(4)} → H_split = {cand.weighted_entropy.toFixed(4)} ⇒{" "}
                <strong>Info Gain = {cand.info_gain_entropy.toFixed(5)}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Growing Decision Tree SVG (Visual Illustration of the Split) */}
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 dark:bg-slate-900/50">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <GitBranch className="h-4 w-4 text-[#0f4c81] dark:text-sky-400" />
            <span>02 · Sơ đồ Cây Quyết định — {stage.title}</span>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Thanh xanh/đỏ trong từng ô = tỷ lệ Good / Bad · Nhấp vào node đã tách để nhảy tới nhát cắt đó
          </span>
        </div>

        {treeLayout && (
          <div className="p-3 overflow-x-auto">
            <svg width={treeLayout.width} height={treeLayout.height} className="mx-auto block">
              {treeLayout.nodes.map((n) => {
                if (n.is_current_leaf || n.left === null || n.right === null) return null;
                const p = treeLayout.coords.get(n.id);
                const l = treeLayout.coords.get(n.left);
                const r = treeLayout.coords.get(n.right);
                if (!p || !l || !r) return null;
                const highlightEdge = n.is_just_split;
                return (
                  <g key={`edge-${n.id}`}>
                    <line
                      x1={p.x}
                      y1={p.y + 30}
                      x2={l.x}
                      y2={l.y - 30}
                      stroke={highlightEdge ? "#0f4c81" : "#94a3b8"}
                      strokeWidth={highlightEdge ? 2.2 : 1.4}
                    />
                    <line
                      x1={p.x}
                      y1={p.y + 30}
                      x2={r.x}
                      y2={r.y - 30}
                      stroke={highlightEdge ? "#0f4c81" : "#94a3b8"}
                      strokeWidth={highlightEdge ? 2.2 : 1.4}
                    />
                    <text
                      x={(p.x + l.x) / 2 - 12}
                      y={(p.y + l.y) / 2 - 4}
                      textAnchor="end"
                      className="fill-emerald-600 dark:fill-emerald-400 text-[10px] font-mono font-semibold"
                    >
                      ≤ {n.threshold}
                    </text>
                    <text
                      x={(p.x + r.x) / 2 + 12}
                      y={(p.y + r.y) / 2 - 4}
                      textAnchor="start"
                      className="fill-rose-600 dark:fill-rose-400 text-[10px] font-mono font-semibold"
                    >
                      &gt; {n.threshold}
                    </text>
                  </g>
                );
              })}

              {treeLayout.nodes.map((n) => {
                const pos = treeLayout.coords.get(n.id);
                if (!pos) return null;
                const splitRnd = splitRoundByNode.get(n.id);
                const clickable = splitRnd !== undefined;
                const goodFrac = n.good / Math.max(n.n_samples, 1);
                const boxW = 142;
                const barW = 122;
                const fill = n.is_just_split
                  ? dark
                    ? "#0c4a6e"
                    : "#e0f2fe"
                  : n.is_newborn
                  ? dark
                    ? "#064e3b"
                    : "#ecfdf5"
                  : n.is_current_leaf
                  ? dark
                    ? "#0f172a"
                    : "#f8fafc"
                  : dark
                  ? "#1e293b"
                  : "#ffffff";
                const stroke = n.is_just_split
                  ? dark
                    ? "#38bdf8"
                    : "#0f4c81"
                  : n.is_newborn
                  ? "#10b981"
                  : "#cbd5e1";

                return (
                  <g
                    key={`node-${n.id}`}
                    transform={`translate(${pos.x - boxW / 2}, ${pos.y - 30})`}
                    onClick={() => {
                      if (clickable) {
                        setPlaying(false);
                        setRoundIdx(splitRnd);
                      }
                    }}
                    className={clickable ? "cursor-pointer" : ""}
                  >
                    <rect
                      width={boxW}
                      height={60}
                      rx={8}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={n.is_just_split || n.is_newborn ? 2 : 1.2}
                    />
                    <text
                      x={boxW / 2}
                      y={15}
                      textAnchor="middle"
                      className="fill-slate-900 dark:fill-slate-100 text-[10.5px] font-mono font-bold"
                    >
                      {n.is_current_leaf ? `Lá #${n.id} ${n.range}` : `#${n.id}: cắt ≤ ${n.threshold}`}
                    </text>
                    <text
                      x={boxW / 2}
                      y={28}
                      textAnchor="middle"
                      className="fill-slate-600 dark:fill-slate-300 text-[9.5px] font-mono"
                    >
                      {`n=${n.n_samples} (${n.good}G / ${n.bad}B)`}
                    </text>
                    {/* Mini Good vs Bad proportion bar */}
                    <rect x={10} y={34} width={barW} height={6} rx={3} fill="#ef4444" fillOpacity={0.85} />
                    <rect x={10} y={34} width={Math.max(2, barW * goodFrac)} height={6} rx={3} fill="#10b981" />
                    <text
                      x={boxW / 2}
                      y={53}
                      textAnchor="middle"
                      className="fill-slate-700 dark:fill-slate-300 text-[9.5px] font-mono"
                    >
                      {`DR=${(n.bad_rate * 100).toFixed(1)}% · Gini=${n.gini.toFixed(3)}`}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
        <ChartReadingGuide
          guide={{
            howToRead: `Mỗi hộp là một nhóm hồ sơ (node). Ô viền xanh dương là nút vừa được cắt, ô viền xanh lá là 2 nhánh con mới tách. Thanh ngang bên trong mỗi hộp cho biết tỷ lệ Good (xanh lá) so với Bad (đỏ); DR là tỷ lệ vỡ nợ, Gini càng nhỏ thì nhóm càng "sạch".`,
            whatToLookFor: `Nhìn thanh màu ở 2 nhánh con so với nút cha: nhánh trái (≤ ngưỡng) thường đậm màu đỏ hơn (rủi ro cao), nhánh phải (> ngưỡng) đậm màu xanh lá hơn (an toàn hơn), và Gini của 2 nhánh con giảm xuống rõ rệt.`,
            takeaway: `Cây quyết định tự tìm nhát cắt sao cho 2 nhánh con tách biệt rủi ro mạnh nhất; mỗi chiếc lá cuối cùng của cây chính là một Pre-bucket đầu vào cho giai đoạn tối ưu hóa tiếp theo.`,
          }}
        />
      </div>

      {/* 3B. 2-Column Visual Illustration Workbench */}
      <div className="grid gap-5 lg:grid-cols-2 items-start">
        {/* Left: Candidate Threshold Scan & Competing Leaves Race */}
        <div className="min-w-0 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-4 space-y-4">
          <div className="font-semibold text-sm">03A · Hình minh họa: Quét các ngưỡng cắt trên nút #{parent.id ?? 0} {stage.split_range}</div>
          {cand ? <ThresholdScan key={safeRoundIdx} rows={cands} index={safeCandIdx} select={i=>{setPlaying(false);setSelectedCandIdx(i)}}/> : <p>Không có ngưỡng khả thi.</p>}
          <ChartReadingGuide
            guide={{
              howToRead: `Trục ngang là các ngưỡng cắt ứng viên (t). Đường xanh là Gini Gain, đường cam là Entropy Gain. Vạch đứt dọc đánh dấu điểm cắt đang chọn; kéo chuột trên biểu đồ hoặc thanh trượt để thử từng ngưỡng.`,
              whatToLookFor: `Tìm đỉnh cao nhất của đường xanh (Gini Gain cực đại) — bấm nút "Về t*" để nhảy về đúng ngưỡng mà cây quyết định chọn ở vòng này.`,
              takeaway: `Mỗi điểm chấm trên đường biểu diễn một phép tính hoàn chỉnh ở mục 01 phía trên; dịch chuyển ngưỡng ra khỏi đỉnh làm Gini Gain tụt xuống ngay lập tức.`,
            }}
          />

          {/* Competing Leaves Priority Table */}
          {stage.competing_leaves.length > 1 && (
            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Vì sao chọn Node #{stage.split_node_id}? (Cuộc đua giữa các lá đang mở — Best-First)
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
                <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-[11px] font-mono">
                  <thead className="bg-slate-50 dark:bg-slate-900">
                    <tr className="text-slate-600 dark:text-slate-300">
                      <th className="px-2.5 py-1.5 text-left font-sans font-semibold">Lá ứng viên</th>
                      <th className="px-2 py-1.5 text-right font-sans font-semibold">n</th>
                      <th className="px-2 py-1.5 text-right font-sans font-semibold">Ngưỡng tốt nhất</th>
                      <th className="px-2 py-1.5 text-right font-sans font-semibold">Ưu tiên (n/N)·ΔG</th>
                      <th className="px-2.5 py-1.5 text-left font-sans font-semibold">Quyết định</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {stage.competing_leaves.map((cl) => (
                      <tr
                        key={cl.node_id}
                        className={cl.is_chosen ? "bg-sky-50/70 dark:bg-sky-950/40 font-semibold" : ""}
                      >
                        <td className="px-2.5 py-1.5 whitespace-nowrap">
                          #{cl.node_id} {cl.range}
                        </td>
                        <td className="px-2 py-1.5 text-right">{cl.n}</td>
                        <td className="px-2 py-1.5 text-right">≤ {cl.best_threshold}</td>
                        <td className="px-2 py-1.5 text-right text-[#0f4c81] dark:text-sky-300">
                          {cl.weighted_imp_dec.toFixed(5)}
                        </td>
                        <td className="px-2.5 py-1.5 whitespace-nowrap">
                          {cl.is_chosen ? (
                            <span className="text-emerald-700 dark:text-emerald-400">✓ Chọn tách</span>
                          ) : (
                            <span className="text-slate-400">Chờ vòng sau</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Right: Plugged-in Step-by-Step Arithmetic Proof */}
        <div className="min-w-0 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-4 space-y-4">
          <div className="font-semibold text-sm">03B · Hình minh họa: Phân bố Good / Bad sau khi cắt tại t = {cand?.threshold ?? "—"}</div>
          {cand ? (
            <>
              <div className="text-xs flex gap-4 flex-wrap">
                <span><b className="text-teal-600">●</b> Good</span>
                <span><b className="text-rose-500">●</b> Bad</span>
                <span>Độ dài màu biểu thị tỷ trọng trong từng nhóm</span>
              </div>
              {[
                {label:"Nút cha",good:parent.good,bad:parent.bad,gini:parent.gini},
                {label:"↳ Trái ≤ "+cand.threshold,good:cand.good_left,bad:cand.bad_left,gini:cand.gini_left},
                {label:"↳ Phải > "+cand.threshold,good:cand.good_right,bad:cand.bad_right,gini:cand.gini_right}
              ].map(({label,good,bad,gini})=>{
                const n=good+bad;
                return <div key={label.split(" ").slice(0,2).join(" ")} className="space-y-1.5">
                  <div className="flex flex-wrap justify-between text-sm gap-1">
                    <b>{label} · {n}</b><strong>{(100*bad/n).toFixed(2)}% Bad</strong>
                  </div>
                  <div className="h-3 rounded overflow-hidden bg-rose-500">
                    <div className="bg-teal-600 h-full motion-safe:transition-[width]" style={{width:100*good/n+"%"}}/>
                  </div>
                  <div className="flex justify-between gap-1 flex-wrap text-xs">
                    <span>{good} Good · {bad} Bad</span><span>Gini {gini.toFixed(4)}</span>
                  </div>
                </div>
              })}
              <div className="rounded-lg bg-sky-50 dark:bg-sky-950 p-3 text-sm">
                Chênh lệch tỷ lệ Bad giữa hai nhánh <b>{(100*Math.abs(cand.p_left-cand.p_right)).toFixed(2)} điểm %</b>
                <p className="mt-1">Gini trước và sau · {parent.gini.toFixed(5)} → {cand.weighted_gini.toFixed(5)} (giảm ΔG = <strong>{cand.gini_gain.toFixed(5)}</strong>)</p>
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-500">Node này không có điểm tách nào thỏa ràng buộc min_samples_leaf.</div>
          )}
        </div>
      </div>

      {/* 4. Current Leaves -> WoE & IV Formula Panel */}
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 dark:bg-slate-900/50">
          <div>
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Quy đổi các Lá hiện tại ({leavesWoe.length} Bucket) → Công thức WoE &amp; IV ở Vòng {stage.round}
            </div>
            <div className="text-[11px] text-slate-500">
              Nhấp vào một dòng lá để xem công thức thay số WoE = ln(p_bad / p_good) và IV_b của lá đó
            </div>
          </div>
          <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Σ IV = {stage.total_iv.toFixed(4)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs font-mono">
            <thead className="bg-slate-50 dark:bg-slate-900">
              <tr className="text-slate-600 dark:text-slate-300">
                <th className="px-3 py-2 text-left font-sans font-semibold">Lá / Khoảng</th>
                <th className="px-3 py-2 text-right font-sans font-semibold">n</th>
                <th className="px-3 py-2 text-right font-sans font-semibold">Good</th>
                <th className="px-3 py-2 text-right font-sans font-semibold">Bad</th>
                <th className="px-3 py-2 text-right font-sans font-semibold">Bad Rate</th>
                <th className="px-3 py-2 text-right font-sans font-semibold">p_bad</th>
                <th className="px-3 py-2 text-right font-sans font-semibold">p_good</th>
                <th className="px-3 py-2 text-right font-sans font-semibold">WoE</th>
                <th className="px-3 py-2 text-right font-sans font-semibold">IV đóng góp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {leavesWoe.map((lf, idx) => {
                const selected = idx === safeLeafIdx;
                return (
                  <tr
                    key={lf.node_id}
                    onClick={() => setSelectedLeafIdx(idx)}
                    className={`cursor-pointer transition-colors ${
                      selected
                        ? "bg-sky-50/80 dark:bg-sky-950/45"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    }`}
                  >
                    <td className="px-3 py-2 whitespace-nowrap font-semibold text-slate-800 dark:text-slate-200">
                      #{lf.node_id} {lf.range}
                    </td>
                    <td className="px-3 py-2 text-right">{lf.n}</td>
                    <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">{lf.good}</td>
                    <td className="px-3 py-2 text-right text-rose-700 dark:text-rose-400">{lf.bad}</td>
                    <td className="px-3 py-2 text-right">{(lf.bad_rate * 100).toFixed(2)}%</td>
                    <td className="px-3 py-2 text-right">{lf.p_bad.toFixed(4)}</td>
                    <td className="px-3 py-2 text-right">{lf.p_good.toFixed(4)}</td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        lf.woe < 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"
                      }`}
                    >
                      {lf.woe >= 0 ? "+" : ""}
                      {lf.woe.toFixed(4)}
                    </td>
                    <td className="px-3 py-2 text-right text-[#0f4c81] dark:text-sky-300 font-semibold">
                      {lf.iv_contrib.toFixed(4)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {activeLeaf && (
          <div className="overflow-x-auto px-4 py-3 border-t border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
            <KaTeXFormula
              latex={String.raw`\text{Lá }\#${activeLeaf.node_id}\;${activeLeaf.range}:\quad \mathrm{WoE} = \ln\!\left(\frac{${activeLeaf.p_bad.toFixed(4)}}{${activeLeaf.p_good.toFixed(4)}}\right) = ${activeLeaf.woe.toFixed(4)}, \qquad \mathrm{IV}_i = (${activeLeaf.p_bad.toFixed(4)} - ${activeLeaf.p_good.toFixed(4)})(${activeLeaf.woe.toFixed(4)}) = ${activeLeaf.iv_contrib.toFixed(4)}`}
              block
            />
          </div>
        )}
      </div>

      {/* 5. 4-Track Shared Number-Line Comparison (How all 4 methods compute cut points) */}
      {cuttingMethods && cuttingMethods.methods.length > 0 && (
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                So sánh Trực quan 4 Cách Cắt Trên Cùng Trục Số ({cuttingMethods.feature} ∈ [{cuttingMethods.x_min}, {cuttingMethods.x_max}])
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Xem vị trí các điểm chia đặt khác nhau thế nào giữa chia đều bề rộng, chia đều số mẫu, cây quyết định và CP-SAT đơn điệu
              </p>
            </div>
            <span className="shrink-0 rounded-md bg-slate-100 dark:bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
              n_valid = {cuttingMethods.n_valid}
            </span>
          </div>

          {(() => {
            const xMin = cuttingMethods.x_min;
            const xMax = Math.max(cuttingMethods.x_max, xMin + 1);
            const mapNumX = (v: number) => 165 + ((v - xMin) / (xMax - xMin)) * 505;
            const trackColors = ["#64748b", "#0284c7", "#d97706", "#0f4c81"];
            return (
              <div className="overflow-x-auto">
                <svg viewBox="0 0 700 220" className="w-full h-auto min-w-[540px]">
                  {cuttingMethods.methods.map((m, rowIdx) => {
                    const y = 32 + rowIdx * 46;
                    const color = trackColors[rowIdx % trackColors.length];
                    let lastLabeledX = -999;
                    let staggerUp = true;
                    return (
                      <g key={m.key}>
                        <text x="8" y={y + 3} fontSize="10.5" fontWeight="600" fill="currentColor">
                          {m.label}
                        </text>
                        <text x="8" y={y + 15} fontSize="8.5" fill="currentColor" opacity="0.55">
                          {`IV=${m.total_iv} · ${m.is_monotonic ? "Đơn điệu" : "Gãy đơn điệu"}`}
                        </text>
                        <line x1="165" y1={y} x2="670" y2={y} stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.5" strokeLinecap="round" />
                        {m.splits.map((s) => {
                          const x = mapNumX(s);
                          if (x - lastLabeledX < 28) {
                            staggerUp = !staggerUp;
                          } else {
                            staggerUp = true;
                          }
                          lastLabeledX = x;
                          return (
                            <g key={`${m.key}-${s}`}>
                              <line x1={x} y1={y - 8} x2={x} y2={y + 8} stroke={color} strokeWidth="2.4" />
                              <circle cx={x} cy={y} r="3" fill={color} />
                              <text
                                x={x}
                                y={staggerUp ? y - 12 : y + 19}
                                textAnchor="middle"
                                fontSize="8.5"
                                fontWeight="600"
                                fill={color}
                              >
                                {s}
                              </text>
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}
                  <text x="165" y="210" textAnchor="start" fontSize="9" fill="currentColor" opacity="0.6">
                    min = {xMin}
                  </text>
                  <text x="670" y="210" textAnchor="end" fontSize="9" fill="currentColor" opacity="0.6">
                    max = {xMax}
                  </text>
                </svg>
              </div>
            );
          })()}

          <ChartReadingGuide
            guide={{
              howToRead: `Cả 4 thanh ngang dùng chung một trục số từ min = ${cuttingMethods.x_min} (bên trái) đến max = ${cuttingMethods.x_max} (bên phải). Mỗi chấm tròn kèm gạch đứng và con số là một điểm cắt (ngưỡng phân chia giỏ). Bên trái ghi tên phương pháp, chỉ số IV và trạng thái "Đơn điệu" / "Gãy đơn điệu".`,
              whatToLookFor: `So sánh mật độ phân bố chấm tròn giữa 4 dòng: Equal Width đặt chấm cách đều nhau bất chấp dữ liệu thưa ở vùng điểm thấp; Equal Frequency và Decision Tree dồn chấm vào vùng đông khách hàng; còn 2-Stage Optimal (CP-SAT) tinh chỉnh các mốc cắt để đạt IV cao nhất mà vẫn giữ đúng chiều đơn điệu.`,
              takeaway: `Cùng một biến ${cuttingMethods.feature} nhưng cách chọn điểm cắt quyết định trực tiếp chất lượng bảng điểm: Equal Width dễ tạo giỏ quá thưa và "gãy đơn điệu", trong khi 2-Stage Optimal (CP-SAT) vừa tối đa hóa sức phân biệt (IV) vừa đảm bảo logic rủi ro cho ngân hàng.`,
            }}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            {cuttingMethods.methods.map((m) => (
              <div
                key={m.key}
                className="min-w-0 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 p-3 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{m.label}</span>
                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                    <span className="rounded bg-slate-200/70 dark:bg-slate-800 px-1.5 py-0.5">IV {m.total_iv}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-semibold ${
                        m.is_monotonic
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                      }`}
                    >
                      {m.is_monotonic ? "Đơn điệu" : "Gãy đơn điệu"}
                    </span>
                  </div>
                </div>
                <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">{m.how_it_cuts}</p>
                <div className="overflow-x-auto rounded border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950 px-2.5 py-1.5">
                  <KaTeXFormula latex={m.formula_latex} block />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono text-slate-500">
                  <span>Điểm cắt: [{m.splits.join(", ")}]</span>
                  <span>{m.code_ref}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. Stage 1 -> Stage 2 CP-SAT Monotonic Merge Trace */}
      {stage2Merge && stage2Merge.prebuckets.length > 0 && (
        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Giai đoạn 2: Bộ giải CP-SAT Gộp {stage2Merge.n_prebuckets_valid} Pre-buckets → {stage2Merge.n_final_valid} Buckets Đơn điệu
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Cây quyết định Stage 1 thường bị giật zig-zag (⚠) ở các nhánh nhỏ; CP-SAT gộp các pre-buckets kề nhau thành bảng đơn điệu hoàn toàn
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-2.5 py-1 text-rose-700 dark:text-rose-300">
                Vi phạm đơn điệu Stage 1: <strong>{stage2Merge.n_violations_before}</strong>
              </span>
              <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 text-emerald-700 dark:text-emerald-300">
                Sau CP-SAT Stage 2: <strong>{stage2Merge.n_violations_after}</strong>
              </span>
            </div>
          </div>

          {/* Pre-bucket zigzag bars */}
          <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 p-3">
            <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Biểu đồ Bad Rate từng Pre-bucket (tô màu theo Bucket cuối · ⚠ đánh dấu chỗ bị gãy đơn điệu ở Stage 1)
            </div>
            {(() => {
              const items = stage2Merge.prebuckets;
              const maxEr = Math.max(0.75, ...items.map((p) => p.event_rate));
              const colors = ["#0f4c81", "#0284c7", "#0d9488", "#d97706", "#dc2626", "#7c3aed"];
              return (
                <svg viewBox="0 0 680 135" className="w-full h-auto min-w-[520px]">
                  {[0.25, 0.5, 0.75].map((t) => {
                    const y = 105 - (t / maxEr) * 85;
                    return (
                      <g key={t}>
                        <line x1="30" y1={y} x2="670" y2={y} stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
                        <text x="26" y={y + 3} textAnchor="end" fontSize="8" fill="currentColor" opacity="0.5">
                          {Math.round(t * 100)}%
                        </text>
                      </g>
                    );
                  })}
                  {items.map((p, idx) => {
                    const slotW = 636 / Math.max(items.length, 1);
                    const barW = Math.max(8, slotW - 4);
                    const x = 34 + idx * slotW;
                    const h = (p.event_rate / maxEr) * 85;
                    const y = 105 - h;
                    const fill = colors[Math.abs(p.target_bucket) % colors.length];
                    return (
                      <g key={p.prebucket_id}>
                        <rect x={x} y={y} width={barW} height={Math.max(2, h)} rx="2" fill={fill} fillOpacity="0.82" />
                        {p.breaks_monotonicity && (
                          <text x={x + barW / 2} y={Math.max(10, y - 3)} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#e11d48">
                            ⚠
                          </text>
                        )}
                        <text x={x + barW / 2} y="118" textAnchor="middle" fontSize="7.5" fill="currentColor" opacity="0.7">
                          P{p.prebucket_id}
                        </text>
                        <text x={x + barW / 2} y="129" textAnchor="middle" fontSize="7.5" fontWeight="700" fill={fill}>
                          →B{p.target_bucket}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              );
            })()}
            <ChartReadingGuide
              guide={{
                howToRead: `Mỗi cột đứng là một Pre-bucket (P0, P1, ...) do cây quyết định tạo ra ở Stage 1; chiều cao cột là tỷ lệ vỡ nợ (Bad Rate). Các cột cùng màu là những nhóm sẽ được CP-SAT gộp chung vào cùng một Bucket cuối (→B0, →B1, ...). Biểu tượng ⚠ đỏ đánh dấu chỗ Bad Rate bị đảo chiều (gãy đơn điệu).`,
                whatToLookFor: `Tìm các cột có dấu ⚠ đỏ: ở Stage 1 tỷ lệ vỡ nợ có thể nhấp nhô lên xuống vì vài nhánh nhỏ bị nhiễu. Quan sát cách các cột liền kề cùng màu được gom chung để làm phẳng những đoạn gãy này.`,
                takeaway: `Cây quyết định chỉ tách nhỏ theo cục bộ nên hay bị zig-zag; cần bước gộp CP-SAT ở Stage 2 để biến thành bảng giỏ đơn điệu sạch sẽ.`,
              }}
            />
          </div>

          {/* Sankey / Alluvial SVG Flow Diagram: Pre-buckets -> Final Monotonic Buckets */}
          <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Sơ đồ Dòng chảy Gộp Giỏ (Alluvial / Sankey): Pre-buckets (Trái) → Final Monotonic Buckets (Phải)
              </span>
              <span className="text-slate-500">
                Bề rộng dải tỷ lệ với số hồ sơ (CP-SAT giải ràng buộc đơn điệu + min_bin_size)
              </span>
            </div>
            {(() => {
              const pre = stage2Merge.prebuckets;
              const fin = stage2Merge.merged_groups;
              const totalN = Math.max(1, pre.reduce((acc, p) => acc + p.count, 0));
              const W = 720;
              const H = 220;
              const topPad = 14;
              const usableH = H - 28;
              const gapPre = 2;
              const gapFin = 6;
              const preScale = (usableH - gapPre * Math.max(0, pre.length - 1)) / totalN;
              const finScale = (usableH - gapFin * Math.max(0, fin.length - 1)) / totalN;
              const colors = ["#0f4c81", "#0284c7", "#0d9488", "#d97706", "#dc2626", "#7c3aed"];

              // Layout right nodes (Final Buckets)
              const finLayout = new Map<number, { y: number; h: number; curY: number; label: string; er: number }>();
              let fy = topPad;
              for (const g of fin) {
                const h = Math.max(10, g.count * finScale);
                finLayout.set(g.bucket_id, { y: fy, h, curY: fy, label: g.raw_label, er: g.event_rate });
                fy += h + gapFin;
              }

              // Layout left nodes (Pre-buckets) and ribbons
              let py = topPad;
              const ribbons: { key: string; d: string; color: string; yL: number; hL: number; id: number; target: number; brk: boolean }[] = [];
              for (const p of pre) {
                const hL = Math.max(4, p.count * preScale);
                const dest = finLayout.get(p.target_bucket);
                const color = colors[Math.abs(p.target_bucket) % colors.length];
                if (dest) {
                  const hR = Math.max(4, p.count * finScale);
                  const yR = dest.curY;
                  dest.curY += hR;
                  const x1 = 110;
                  const x2 = 530;
                  const cx1 = 270;
                  const cx2 = 370;
                  const d = `M ${x1} ${py} C ${cx1} ${py}, ${cx2} ${yR}, ${x2} ${yR} L ${x2} ${yR + hR} C ${cx2} ${yR + hR}, ${cx1} ${py + hL}, ${x1} ${py + hL} Z`;
                  ribbons.push({ key: `r-${p.prebucket_id}`, d, color, yL: py, hL, id: p.prebucket_id, target: p.target_bucket, brk: p.breaks_monotonicity });
                }
                py += hL + gapPre;
              }

              return (
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto min-w-[540px]" role="img" aria-label="Sơ đồ Sankey gộp pre-buckets thành monotonic buckets">
                  {ribbons.map((r) => (
                    <g key={r.key}>
                      <path d={r.d} fill={r.color} fillOpacity={0.28} stroke={r.color} strokeOpacity={0.45} strokeWidth={0.6} />
                      <rect x={92} y={r.yL} width={18} height={r.hL} rx={2} fill={r.color} />
                      {r.hL >= 8 && (
                        <text x={86} y={r.yL + r.hL / 2 + 3} textAnchor="end" fontSize="8.5" fontFamily="monospace" fill="currentColor" opacity={0.78}>
                          P{r.id}{r.brk ? " ⚠" : ""}
                        </text>
                      )}
                    </g>
                  ))}
                  {fin.map((g) => {
                    const pos = finLayout.get(g.bucket_id);
                    if (!pos) return null;
                    const color = colors[Math.abs(g.bucket_id) % colors.length];
                    return (
                      <g key={`f-${g.bucket_id}`}>
                        <rect x={530} y={pos.y} width={18} height={pos.h} rx={3} fill={color} />
                        <text x={554} y={pos.y + pos.h / 2 + 3} fontSize="9.5" fontWeight="700" fontFamily="monospace" fill="currentColor">
                          B{g.bucket_id} {g.raw_label} ({(g.event_rate * 100).toFixed(1)}%)
                        </text>
                      </g>
                    );
                  })}
                </svg>
              );
            })()}
            <ChartReadingGuide
              guide={{
                howToRead: `Cột bên trái là các Pre-bucket nhỏ (P0, P1, ...) từ cây quyết định; cột bên phải là các Bucket đơn điệu cuối cùng (B0, B1, ...) kèm khoảng giá trị và tỷ lệ Bad Rate (%). Bề rộng mỗi dải chảy tỷ lệ thuận với số lượng hồ sơ chảy từ trái sang phải.`,
                whatToLookFor: `Lần theo các dải cùng màu hội tụ vào một Bucket bên phải, sau đó đọc dãy % Bad Rate ở cột bên phải từ trên xuống dưới để kiểm chứng nó đã tăng hoặc giảm một chiều tuyệt đối.`,
                takeaway: `Bộ giải CP-SAT chỉ được phép gộp các Pre-bucket kề nhau (không nhảy cóc) sao cho vừa triệt tiêu toàn bộ dấu ⚠ vi phạm đơn điệu, vừa giữ kích thước mỗi giỏ đủ lớn và bảo toàn IV cao nhất.`,
              }}
            />
          </div>

          {/* Merge Mapping Table */}
          <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
            <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs font-mono">
              <thead className="bg-slate-50 dark:bg-slate-900">
                <tr className="text-slate-600 dark:text-slate-300">
                  <th className="px-3 py-2 text-left font-sans font-semibold">Bucket Cuối</th>
                  <th className="px-3 py-2 text-left font-sans font-semibold">Khoảng thô sau ghép</th>
                  <th className="px-3 py-2 text-left font-sans font-semibold">Gộp từ Pre-buckets</th>
                  <th className="px-3 py-2 text-right font-sans font-semibold">Count</th>
                  <th className="px-3 py-2 text-right font-sans font-semibold">Bad Rate (Đơn điệu)</th>
                  <th className="px-3 py-2 text-right font-sans font-semibold">WoE</th>
                  <th className="px-3 py-2 text-right font-sans font-semibold">IV</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {stage2Merge.merged_groups.map((g) => (
                  <tr key={g.bucket_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2 font-semibold text-[#0f4c81] dark:text-sky-300">Bucket {g.bucket_id}</td>
                    <td className="px-3 py-2 font-semibold">{g.raw_label}</td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                      {g.prebucket_ids.map((pid) => `P${pid}`).join(" + ")}
                    </td>
                    <td className="px-3 py-2 text-right">{g.count}</td>
                    <td className="px-3 py-2 text-right font-semibold">{(g.event_rate * 100).toFixed(2)}%</td>
                    <td className={`px-3 py-2 text-right font-semibold ${g.woe < 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>
                      {g.woe >= 0 ? "+" : ""}
                      {g.woe.toFixed(4)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-[#0f4c81] dark:text-sky-300">{g.iv.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
