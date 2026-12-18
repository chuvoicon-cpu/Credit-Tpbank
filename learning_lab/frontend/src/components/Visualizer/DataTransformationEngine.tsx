import { useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  GitCommitHorizontal,
  Pause,
  Play,
  RotateCcw,
  RefreshCw,
  X,
} from "lucide-react";
import { KaTeXFormula } from "../Math/KaTeXFormula";

export const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 1.5, 2] as const;

/**
 * Animates a numeric copy flying from a source DOM element (e.g. table cell)
 * directly to a destination DOM element (e.g. substituted operand inside a formula).
 * Automatically respects prefers-reduced-motion.
 */
export function flyNumericToken(
  sourceEl: HTMLElement | null,
  destEl: HTMLElement | null,
  options?: { delayMs?: number; durationMs?: number; label?: string; tone?: "bad" | "good" | "accent" }
): void {
  if (typeof window === "undefined" || !sourceEl || !destEl) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (typeof Element.prototype.animate !== "function") return;

  const srcRect = sourceEl.getBoundingClientRect();
  const dstRect = destEl.getBoundingClientRect();
  if (srcRect.width === 0 || dstRect.width === 0) return;

  const token = document.createElement("span");
  const toneBg =
    options?.tone === "bad"
      ? "#b91c1c"
      : options?.tone === "good"
      ? "#047857"
      : "#0f4c81";

  token.textContent = options?.label ?? sourceEl.textContent?.trim() ?? "";
  token.setAttribute("aria-hidden", "true");
  Object.assign(token.style, {
    position: "fixed",
    left: `${srcRect.left}px`,
    top: `${srcRect.top}px`,
    zIndex: "90",
    backgroundColor: toneBg,
    color: "#ffffff",
    padding: "3px 8px",
    borderRadius: "6px",
    fontSize: "12px",
    fontWeight: "700",
    fontFamily: '"JetBrains Mono", ui-monospace, monospace',
    pointerEvents: "none",
    boxShadow: "0 4px 12px rgba(15, 23, 42, 0.22)",
    whiteSpace: "nowrap",
  });

  document.body.appendChild(token);
  const dx = dstRect.left - srcRect.left;
  const dy = dstRect.top - srcRect.top;
  const anim = token.animate(
    [
      { opacity: 0, transform: "translate(0px, 0px) scale(0.92)" },
      { opacity: 1, offset: 0.16, transform: "translate(0px, -4px) scale(1.04)" },
      { opacity: 1, offset: 0.82, transform: `translate(${dx}px, ${dy}px) scale(1.0)` },
      { opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(0.88)` },
    ],
    {
      duration: options?.durationMs ?? 880,
      delay: options?.delayMs ?? 0,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    }
  );
  anim.onfinish = () => token.remove();
  anim.oncancel = () => token.remove();
}

export interface TransformationControlsProps {
  steps: string[];
  currentStep: number;
  playing: boolean;
  speed: number;
  onSelectStep: (idx: number) => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onReplay?: () => void;
  onChangeSpeed: (s: number) => void;
  enableKeyboard?: boolean;
}

export function TransformationControls({
  steps,
  currentStep,
  playing,
  speed,
  onSelectStep,
  onTogglePlay,
  onReset,
  onReplay,
  onChangeSpeed,
  enableKeyboard = false,
}: TransformationControlsProps) {
  const total = steps.length;

  useEffect(() => {
    if (!enableKeyboard) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        onSelectStep(Math.max(0, currentStep - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onSelectStep(Math.min(total - 1, currentStep + 1));
      } else if (e.key === " ") {
        e.preventDefault();
        onTogglePlay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enableKeyboard, currentStep, total, onSelectStep, onTogglePlay]);

  return (
    <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/80 shadow-xs p-3.5 sm:p-4 space-y-3">
      {/* Timeline Step Buttons */}
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(total, 6)}, minmax(0, 1fr))` }}>
        {steps.map((label, idx) => {
          const active = idx === currentStep;
          const completed = idx < currentStep;
          return (
            <button
              key={label}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectStep(idx)}
              className={`group relative rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                active
                  ? "border-[#0f4c81] dark:border-sky-400 bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950 font-semibold shadow-sm"
                  : completed
                    ? "border-emerald-200/90 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/25 text-slate-800 dark:text-slate-100 hover:border-[#0f4c81]/50"
                    : "border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700"
              }`}
            >
              <span className={`block font-mono text-[10px] leading-none mb-1 ${active ? "opacity-85" : completed ? "text-emerald-700 dark:text-emerald-400 font-semibold" : "text-slate-400"}`}>
                0{idx + 1}
              </span>
              <span className="block truncate leading-snug">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Unified Playback Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onReset}
            aria-label="Từ đầu"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Từ đầu
          </button>
          <button
            type="button"
            disabled={currentStep <= 0}
            onClick={() => onSelectStep(Math.max(0, currentStep - 1))}
            aria-label="Bước trước"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Trước
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={playing ? "Tạm dừng" : "Tự chạy"}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c81] hover:bg-[#0c3d68] dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white px-3.5 py-1.5 text-xs font-semibold shadow-2xs transition"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? "Tạm dừng" : "Tự chạy"}
          </button>
          <button
            type="button"
            disabled={currentStep >= total - 1}
            onClick={() => onSelectStep(Math.min(total - 1, currentStep + 1))}
            aria-label="Bước tiếp"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            Tiếp
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          {onReplay && (
            <button
              type="button"
              onClick={onReplay}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200/90 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/40 px-3 py-1.5 text-xs font-medium text-[#0f4c81] dark:text-sky-300 hover:bg-sky-100/70 dark:hover:bg-sky-900/50 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Xem lại phép tính
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Tốc độ</span>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 font-mono text-[11px]">
              {PLAYBACK_SPEEDS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => onChangeSpeed(sp)}
                  className={`rounded-md px-2 py-0.5 transition ${
                    speed === sp
                      ? "bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950 font-semibold shadow-2xs"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>
          <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-1 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
            Bước {currentStep + 1} / {total}
          </span>
        </div>
      </div>
    </div>
  );
}

export interface ProvenanceLevel {
  stage: string;
  label: string;
  value: string;
  formulaLatex?: string;
  inputs?: string[] | Record<string, string | number | undefined>;
  detail: string;
  nextUsage?: string;
  sourceFile?: string;
  functionName?: string;
  lineRange?: string;
  datasetSplit?: string;
  sourceWarning?: string;
}

export function ValueProvenanceDrawer({
  open,
  title,
  subtitle,
  levels,
  onClose,
  onReplay,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  levels: ProvenanceLevel[];
  onClose: () => void;
  onReplay?: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-full overflow-y-auto bg-white dark:bg-slate-950 border-l border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <div className="text-xs font-semibold text-[#0f4c81] dark:text-sky-400">
              Truy ngược Nguồn gốc Con số (Multi-Level Provenance)
            </div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white mt-0.5">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng truy ngược"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="relative border-l-2 border-[#0f4c81]/25 dark:border-sky-400/25 ml-2 space-y-4">
          {levels.map((lv, idx) => (
            <li key={idx} className="pl-5 relative">
              <span className="absolute -left-[9px] top-1 h-4 w-4 rounded-full bg-[#0f4c81] dark:bg-sky-400 text-white dark:text-slate-950 flex items-center justify-center">
                <GitCommitHorizontal className="h-2.5 w-2.5" />
              </span>
              <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#0f4c81] dark:text-sky-400">{lv.stage}</span>
                  <span className="rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 px-2 py-0.5 font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                    {lv.value}
                  </span>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{lv.label}</div>
                {lv.formulaLatex && (
                  <div className="overflow-x-auto rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                    <KaTeXFormula latex={lv.formulaLatex} block />
                  </div>
                )}
                {lv.inputs && (
                  (() => {
                    const items = Array.isArray(lv.inputs)
                      ? lv.inputs
                      : Object.entries(lv.inputs)
                          .filter(([, v]) => v !== undefined)
                          .map(([k, v]) => `${k} = ${v}`);
                    return items.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                        {items.map((inp, j) => (
                          <span
                            key={j}
                            className="rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-slate-700 dark:text-slate-300"
                          >
                            {inp}
                          </span>
                        ))}
                      </div>
                    ) : null;
                  })()
                )}
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{lv.detail}</p>
                {(lv.sourceFile || lv.functionName || lv.datasetSplit) && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/60 dark:border-slate-800">
                    {lv.datasetSplit && <span>Split: {lv.datasetSplit}</span>}
                    {lv.sourceFile && (
                      <span>
                        Code: {lv.sourceFile}
                        {lv.functionName ? ` :: ${lv.functionName}` : ""}
                        {lv.lineRange ? ` (${lv.lineRange})` : ""}
                      </span>
                    )}
                  </div>
                )}
                {lv.sourceWarning && (
                  <div className="rounded-md border border-amber-300/70 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/35 px-2.5 py-1 text-[11px] text-amber-900 dark:text-amber-300">
                    ⚠ {lv.sourceWarning}
                  </div>
                )}
                {lv.nextUsage && (
                  <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    → Dùng tiếp ở: {lv.nextUsage}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>

        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          {onReplay ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onReplay();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c81] hover:bg-[#0c3d68] dark:bg-sky-500 text-white dark:text-slate-950 px-3.5 py-2 text-xs font-semibold"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Phát lại phép tính này
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
