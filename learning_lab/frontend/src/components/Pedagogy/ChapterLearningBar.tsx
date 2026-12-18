import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ArrowDown, BookOpen, CheckCircle2, Code2, Calculator, Database, MessageSquareQuote, Search, Sparkles } from "lucide-react";
import type { DataSourceTag } from "../../types/lab";
import { DataSourceBadge } from "../Common/DataSourceBadge";

const SECTION_PROGRESS_KEY = "cr_learning_lab_section_progress_v1";

function loadSectionDone(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SECTION_PROGRESS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function useSectionProgress(chapterId: string, sectionIds: string[]) {
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>(() => loadSectionDone());

  useEffect(() => {
    try {
      localStorage.setItem(SECTION_PROGRESS_KEY, JSON.stringify(doneMap));
    } catch {
      // ignore storage quota errors
    }
  }, [doneMap]);

  const keyFor = (secId: string) => `${chapterId}:${secId}`;
  const isDone = (secId: string) => Boolean(doneMap[keyFor(secId)]);
  const toggleDone = (secId: string) => {
    const k = keyFor(secId);
    setDoneMap((prev) => ({ ...prev, [k]: !prev[k] }));
  };
  const markChapterUnderstood = () => {
    setDoneMap((prev) => {
      const next = { ...prev };
      for (const s of sectionIds) next[keyFor(s)] = true;
      return next;
    });
  };
  const doneCount = sectionIds.filter((s) => isDone(s)).length;

  return { isDone, toggleDone, markChapterUnderstood, doneCount, total: sectionIds.length };
}

export function ChapterLearningHeader({
  chapterId,
  objective,
  dataSourceNote,
  dataContext,
  source = "real_experiment",
  firstSectionId,
  sections,
}: {
  chapterId: string;
  objective: string;
  dataSourceNote?: string;
  dataContext?: string;
  source?: DataSourceTag;
  firstSectionId: string;
  sections: { id: string; label: string }[];
}) {
  const noteText = dataSourceNote ?? dataContext ?? "";
  const prog = useSectionProgress(
    chapterId,
    sections.map((s) => s.id)
  );
  const pct = prog.total > 0 ? Math.round((prog.doneCount / prog.total) * 100) : 0;
  const [showChecklist, setShowChecklist] = useState(false);

  return (
    <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/55 px-4 py-3 sm:px-4.5 sm:py-3.5 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="space-y-1 flex-1 min-w-[240px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[#0f4c81] dark:text-sky-400">
              <Sparkles className="h-3.5 w-3.5" />
              Mục tiêu học tập
            </span>
            <DataSourceBadge source={source} />
            <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">· {pct}%</span>
          </div>
          <p className="text-[13.5px] text-slate-800 dark:text-slate-100 leading-snug">{objective}</p>
          {noteText && (
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-snug">
              <strong className="text-slate-700 dark:text-slate-300">Nguồn dữ liệu:</strong> {noteText}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => document.getElementById(firstSectionId)?.scrollIntoView({ behavior: "smooth" })}
            className="inline-flex items-center gap-1 rounded-lg bg-[#0f4c81] hover:bg-[#0c3d68] dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 px-3 py-1.5 text-xs font-semibold transition"
          >
            Bắt đầu học
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={prog.markChapterUnderstood}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              prog.doneCount === prog.total && prog.total > 0
                ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-emerald-500"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Đã hiểu ({prog.doneCount}/{prog.total})
          </button>
          <button
            type="button"
            onClick={() => setShowChecklist((v) => !v)}
            aria-expanded={showChecklist}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-slate-300 transition"
          >
            {showChecklist ? "Thu gọn mục lục" : `Mục lục (${sections.length})`}
          </button>
        </div>
      </div>

      {/* Slim always-visible progress bar */}
      <div className="h-1 w-full rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden">
        <div className="h-full bg-emerald-600 dark:bg-emerald-400 transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>

      {/* Expandable per-section progress checklist pills */}
      {showChecklist && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {sections.map((s) => {
            const done = prog.isDone(s.id);
            return (
              <div
                key={s.id}
                className={`inline-flex items-center rounded-lg border text-[11.5px] transition ${
                  done
                    ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300"
                }`}
              >
                <button
                  type="button"
                  onClick={() => document.getElementById(s.id)?.scrollIntoView({ behavior: "smooth" })}
                  className="px-2.5 py-1 hover:underline"
                >
                  {s.label}
                </button>
                <button
                  type="button"
                  aria-label={`Đánh dấu đã hiểu: ${s.label}`}
                  aria-pressed={done}
                  onClick={() => prog.toggleDone(s.id)}
                  className="border-l border-slate-200/80 dark:border-slate-800 px-1.5 py-1 hover:bg-emerald-100/60 dark:hover:bg-emerald-900/40 rounded-r-lg"
                  title={done ? "Đã hiểu (bấm để bỏ dấu)" : "Đánh dấu tôi đã hiểu phần này"}
                >
                  <CheckCircle2 className={`h-3.5 w-3.5 ${done ? "text-emerald-600 dark:text-emerald-400" : "text-slate-300 dark:text-slate-600"}`} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function FourLayerDisclosure({
  quickSummary,
  dataLayer,
  formulaLayer,
  codeLayer,
  onOpenProvenance,
  provenanceLabel = "Truy ngược nguồn gốc",
}: {
  quickSummary: ReactNode;
  dataLayer?: ReactNode;
  formulaLayer?: ReactNode;
  codeLayer?: ReactNode;
  onOpenProvenance?: () => void;
  provenanceLabel?: string;
}) {
  const [layer, setLayer] = useState<"quick" | "data" | "formula" | "code">("quick");

  return (
    <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs" role="tablist" aria-label="Chọn lớp hiển thị kiến thức">
          <button
            type="button"
            role="tab"
            aria-selected={layer === "quick"}
            onClick={() => setLayer("quick")}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium transition ${
              layer === "quick"
                ? "border-[#0f4c81] bg-[#0f4c81] text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950"
                : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Hiểu nhanh
          </button>
          {dataLayer && (
            <button
              type="button"
              role="tab"
              aria-selected={layer === "data"}
              onClick={() => setLayer("data")}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium transition ${
                layer === "data"
                  ? "border-[#0f4c81] bg-[#0f4c81] text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950"
                  : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              Xem dữ liệu
            </button>
          )}
          {formulaLayer && (
            <button
              type="button"
              role="tab"
              aria-selected={layer === "formula"}
              onClick={() => setLayer("formula")}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium transition ${
                layer === "formula"
                  ? "border-[#0f4c81] bg-[#0f4c81] text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950"
                  : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              }`}
            >
              <Calculator className="h-3.5 w-3.5" />
              Xem phép tính
            </button>
          )}
          {codeLayer && (
            <button
              type="button"
              role="tab"
              aria-selected={layer === "code"}
              onClick={() => setLayer("code")}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium transition ${
                layer === "code"
                  ? "border-[#0f4c81] bg-[#0f4c81] text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950"
                  : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              Xem code
            </button>
          )}
        </div>

        {onOpenProvenance && (
          <button
            type="button"
            onClick={onOpenProvenance}
            className="inline-flex items-center gap-1 rounded-lg border border-[#0f4c81]/40 dark:border-sky-500/40 bg-sky-50/70 dark:bg-sky-950/40 px-2.5 py-1.5 text-xs font-semibold text-[#0f4c81] dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-950/70 transition"
          >
            <Search className="h-3.5 w-3.5" />
            {provenanceLabel}
          </button>
        )}
      </div>

      <div className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
        {layer === "quick" && quickSummary}
        {layer === "data" && dataLayer}
        {layer === "formula" && formulaLayer}
        {layer === "code" && codeLayer}
      </div>
    </div>
  );
}

export function ChapterSummaryCard({
  takeaways,
  whereValuesComeFrom,
  provenanceNote,
  selfCalcHint,
  tryYourself,
  teachBack,
  codeRefs,
  nextStep,
}: {
  takeaways: string[];
  whereValuesComeFrom?: string;
  provenanceNote?: string;
  selfCalcHint?: string;
  tryYourself?: string;
  teachBack?: string;
  codeRefs?: { path: string; role: string }[];
  nextStep?: string;
}) {
  const originText = whereValuesComeFrom ?? provenanceNote ?? "";
  const calcText = selfCalcHint ?? tryYourself ?? "";
  return (
    <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 sm:p-5 space-y-3.5 text-xs">
      <div className="text-sm font-bold text-emerald-900 dark:text-emerald-300">
        Tóm tắt cuối chương · Tự tính lại &amp; Cách giảng lại cho người khác
      </div>
      <ul className="list-disc pl-5 space-y-1 text-slate-700 dark:text-slate-200 leading-relaxed">
        {takeaways.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
      <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t border-emerald-200/60 dark:border-emerald-900/60">
        <div className="rounded-lg bg-white/85 dark:bg-slate-950/70 border border-emerald-200/70 dark:border-emerald-900/50 p-3">
          <div className="font-semibold text-[#0f4c81] dark:text-sky-400 mb-1">Giá trị này đến từ đâu?</div>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{originText}</p>
        </div>
        <div className="rounded-lg bg-white/85 dark:bg-slate-950/70 border border-emerald-200/70 dark:border-emerald-900/50 p-3">
          <div className="font-semibold text-emerald-800 dark:text-emerald-400 mb-1">Bạn có thể tự tính lại ở đây</div>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{calcText}</p>
        </div>
      </div>
      {teachBack && (
        <div className="rounded-lg bg-sky-50/80 dark:bg-sky-950/35 border border-sky-200/80 dark:border-sky-900/60 p-3.5 space-y-1">
          <div className="inline-flex items-center gap-1.5 font-semibold text-[#0f4c81] dark:text-sky-300">
            <MessageSquareQuote className="h-3.5 w-3.5 shrink-0" />
            <span>Kịch bản giảng lại cho người khác (30–45 giây)</span>
          </div>
          <p className="text-slate-700 dark:text-slate-200 leading-relaxed italic">“{teachBack}”</p>
        </div>
      )}
      {codeRefs && codeRefs.length > 0 && (
        <div className="rounded-lg bg-white/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5">
          <div className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <Code2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            <span>Bản đồ đối chiếu Source Code thực tế của chương</span>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {codeRefs.map((ref) => (
              <div
                key={ref.path}
                className="rounded-md border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-2.5 py-1.5"
              >
                <div className="font-mono text-[11px] font-semibold text-[#0f4c81] dark:text-sky-300 break-all">
                  {ref.path}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug mt-0.5">{ref.role}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      {nextStep && (
        <div className="rounded-lg bg-white/75 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800 px-3 py-2 text-slate-700 dark:text-slate-300">
          <strong className="text-[#0f4c81] dark:text-sky-400">Bước tiếp theo:</strong> {nextStep}
        </div>
      )}
    </div>
  );
}
