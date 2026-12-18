import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import type { AlgorithmStep, AlgorithmTraceResponse } from "../../types/lab";
import { DataSourceBadge } from "../Common/DataSourceBadge";
import { DataTable } from "../Common/Card";
import { KaTeXFormula } from "../Math/KaTeXFormula";
import { CodeViewer } from "../Code/CodeViewer";

interface AlgorithmPlayerProps {
  trace: AlgorithmTraceResponse | null;
  loading?: boolean;
  dark?: boolean;
  controlsSlot?: ReactNode;
  renderVisual?: (step: AlgorithmStep, stepIdx: number, trace: AlgorithmTraceResponse) => ReactNode;
  onStepChange?: (stepIdx: number) => void;
}

export function AlgorithmPlayer({
  trace,
  loading = false,
  dark = false,
  controlsSlot,
  renderVisual,
  onStepChange,
}: AlgorithmPlayerProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [drawerTab, setDrawerTab] = useState<"both" | "table" | "code">("table");

  const total = trace?.steps.length ?? 0;

  useEffect(() => {
    setStepIdx(0);
    setPlaying(false);
  }, [trace, total]);

  useEffect(() => {
    onStepChange?.(stepIdx);
  }, [stepIdx, onStepChange]);

  useEffect(() => {
    if (!playing || total <= 1) return;
    const ms = Math.round(1400 / speed);
    const id = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev >= total - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, ms);
    return () => window.clearInterval(id);
  }, [playing, speed, total]);

  const step = trace?.steps[Math.min(stepIdx, Math.max(0, total - 1))];

  return (
    <div className="space-y-4">
      {controlsSlot && (
        <div className="rounded-lg border border-slate-200/90 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 p-4">
          {controlsSlot}
        </div>
      )}

      {/* Quant Studio Playback & Timeline Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 px-4 py-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={loading || total === 0}
            onClick={() => {
              setPlaying(false);
              setStepIdx(0);
            }}
            aria-label="Reset"
            className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={loading || stepIdx === 0}
            onClick={() => {
              setPlaying(false);
              setStepIdx((s) => Math.max(0, s - 1));
            }}
            aria-label="Previous Step"
            className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={loading || total <= 1}
            onClick={() => {
              if (stepIdx >= total - 1) setStepIdx(0);
              setPlaying((p) => !p);
            }}
            aria-label={playing ? "Pause" : "Play"}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0f4c81] hover:bg-[#0c3d68] dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40 transition"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? "Tạm dừng" : "Chạy"}
          </button>
          <button
            type="button"
            disabled={loading || stepIdx >= total - 1}
            onClick={() => {
              setPlaying(false);
              setStepIdx((s) => Math.min(total - 1, s + 1));
            }}
            aria-label="Next Step"
            className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
        </div>

        {total > 16 && <input type="range" min={0} max={total-1} value={stepIdx}
          className="flex-1 min-w-40" aria-label="Chọn bước thuật toán" aria-valuetext={step?.title}
          onChange={e=>{setPlaying(false);setStepIdx(Number(e.target.value));}} />}
        {/* Interactive Step Timeline Dots */}
        {total > 1 && total <= 16 && (
          <div className="hidden md:flex items-center gap-1.5">
            {trace?.steps.map((s, idx) => (
              <button
                key={s.step_index}
                type="button"
                title={s.title}
                onClick={() => {
                  setPlaying(false);
                  setStepIdx(idx);
                }}
                className={`h-6 min-w-6 px-1.5 rounded-md font-mono text-[11px] font-semibold transition ${
                  idx === stepIdx
                    ? "bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950"
                    : idx < stepIdx
                    ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200"
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {trace && <DataSourceBadge source={trace.data_source} />}
          <div className="flex items-center rounded-md border border-slate-200 dark:border-slate-700 p-0.5 text-[11px] font-mono bg-slate-50 dark:bg-slate-900">
            {[0.25, 0.5, 1, 1.5, 2].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`rounded px-1.5 py-0.5 transition ${
                  speed === sp
                    ? "bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950 font-semibold"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
          <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200">
            Bước {total > 0 ? stepIdx + 1 : 0} / {total}
          </span>
        </div>
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-10 text-center text-xs font-mono text-slate-500">
          Đang chạy thuật toán thực tế trên Python backend...
        </div>
      ) : (
        step && (
          <div className="space-y-4">
            {renderVisual && <div>{renderVisual(step, stepIdx, trace!)}</div>}
            {/* Step Inspector Card */}
            <div className="rounded-lg border border-slate-200/90 dark:border-slate-800 border-l-4 border-l-[#0f4c81] dark:border-l-sky-400 bg-slate-50/60 dark:bg-slate-900/60 p-4 space-y-2.5">
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{step.title}</div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{step.explanation}</p>
              <div className="text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-950 rounded-md px-3 py-2 border border-slate-200/80 dark:border-slate-800">
                <span className="font-semibold text-[#0f4c81] dark:text-sky-400">Lý do thuật toán thực hiện bước này: </span>
                {step.why}
              </div>
              {step.formula_latex && (
                <div className="rounded-md bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                  <KaTeXFormula latex={step.formula_latex} block />
                </div>
              )}
              {Object.keys(step.intermediates).length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {Object.entries(step.intermediates).map(([k, v]) => (
                    <span
                      key={k}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-[11px] font-mono"
                    >
                      <span className="text-slate-500">{k}:</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{String(v)}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>



            {/* State Table & Synced Code Drawer */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Chi tiết Dữ liệu & Source Code đồng bộ
                </span>
                <div className="flex rounded-md border border-slate-200 dark:border-slate-700 p-0.5 text-[11px] bg-slate-50 dark:bg-slate-900">
                  {(
                    [
                      ["both", "Song song"],
                      ["table", "Chỉ Bảng"],
                      ["code", "Chỉ Code"],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setDrawerTab(k)}
                      className={`rounded px-2 py-0.5 transition ${
                        drawerTab === k
                          ? "bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950 font-medium"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className={`grid gap-4 items-start ${drawerTab === "both" && step.code_file ? "lg:grid-cols-2" : "grid-cols-1"}`}>
                {(drawerTab === "both" || drawerTab === "table") && (
                  <DataTable rows={step.table} maxRows={14} />
                )}
                {(drawerTab === "both" || drawerTab === "code") && step.code_file && (
                  <CodeViewer
                    path={step.code_file}
                    startLine={step.highlight_lines[0] ?? 1}
                    endLine={step.highlight_lines[1] ?? 80}
                    highlightLines={step.highlight_lines}
                    dark={dark}
                    height="260px"
                  />
                )}
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
}
