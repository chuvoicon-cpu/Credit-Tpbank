import { useState } from "react";
import { ArrowUpRight, CheckCircle2, ChevronDown, ChevronRight, HelpCircle, PlayCircle } from "lucide-react";
import { KaTeXFormula } from "../Math/KaTeXFormula";
import { CodeViewer } from "../Code/CodeViewer";

const DEFAULT_SIM_TARGETS = [
  "ch01-arch",
  "ch02-dist",
  "ch03-before-after",
  "ch03-leakage-sim",
  "ch04-toy-calc",
  "ch05-tree-growth",
  "ch06-transform",
  "ch07-nr",
  "ch07-reg",
  "ch07-gbdt",
  "ch08-threshold",
  "ch09-lab",
  "ch10-sim",
  "ch11-local",
  "ch12-psi",
];

export interface LessonFlowSpec {
  intuition: string;
  realExample: string;
  definition: string;
  formulaLatex: string;
  symbols: { sym: string; desc: string }[];
  manualCalc: string[];
  simulationRef: string;
  simulationTargetId?: string;
  codePath: string;
  codeStart: number;
  codeEnd: number;
  helocResult: string;
  businessMeaning: string;
  commonPitfalls: string[];
  quiz: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  };
}

export function LessonFlow({ spec, dark = false }: { spec: LessonFlowSpec; dark?: boolean }) {
  const [openAll, setOpenAll] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [jumpedNote, setJumpedNote] = useState(false);

  const handleJumpToSimulation = () => {
    const candidates = spec.simulationTargetId
      ? [spec.simulationTargetId, ...DEFAULT_SIM_TARGETS]
      : DEFAULT_SIM_TARGETS;
    let targetEl: HTMLElement | null = null;
    for (const id of candidates) {
      const found = document.getElementById(id);
      if (found) {
        targetEl = found;
        break;
      }
    }
    if (!targetEl) {
      const sections = Array.from(document.querySelectorAll<HTMLElement>("section[id]"));
      targetEl = sections.find((s) => !s.id.endsWith("-pedagogy")) ?? null;
    }
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
      targetEl.classList.add("ring-2", "ring-[#0f4c81]", "dark:ring-sky-400", "ring-offset-2", "rounded-xl");
      setJumpedNote(true);
      window.setTimeout(() => {
        targetEl?.classList.remove("ring-2", "ring-[#0f4c81]", "dark:ring-sky-400", "ring-offset-2", "rounded-xl");
      }, 1800);
      window.setTimeout(() => setJumpedNote(false), 2600);
    }
  };

  const steps = [
    {
      num: 1,
      group: "Hiểu bản chất",
      label: "Trực giác đời thường",
      content: <p className="text-[15px] leading-relaxed text-slate-700 dark:text-slate-200">{spec.intuition}</p>,
    },
    {
      num: 2,
      group: "Hiểu bản chất",
      label: "Ví dụ thực tế",
      content: <p className="text-[15px] leading-relaxed text-slate-700 dark:text-slate-200">{spec.realExample}</p>,
    },
    {
      num: 3,
      group: "Hiểu bản chất",
      label: "Định nghĩa chuẩn",
      content: <p className="text-[15px] leading-relaxed text-slate-700 dark:text-slate-200">{spec.definition}</p>,
    },
    {
      num: 4,
      group: "Toán & Thực hành",
      label: "Công thức toán học",
      content: (
        <div className="rounded-lg bg-slate-50/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-4">
          <KaTeXFormula latex={spec.formulaLatex} block />
        </div>
      ),
    },
    {
      num: 5,
      group: "Toán & Thực hành",
      label: "Giải thích từng ký hiệu",
      content: (
        <ul className="space-y-2 text-[14px]">
          {spec.symbols.map((s, i) => (
            <li key={i} className="flex items-start gap-3">
              <code className="shrink-0 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-xs font-mono text-[#0f4c81] dark:text-sky-300">
                <KaTeXFormula latex={s.sym} />
              </code>
              <span className="text-slate-700 dark:text-slate-300 leading-relaxed">{s.desc}</span>
            </li>
          ))}
        </ul>
      ),
    },
    {
      num: 6,
      group: "Toán & Thực hành",
      label: "Tính tay từng bước",
      content: (
        <ol className="list-decimal pl-5 space-y-2 text-[13px] font-mono text-slate-800 dark:text-slate-200 leading-relaxed">
          {spec.manualCalc.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ol>
      ),
    },
    {
      num: 7,
      group: "Toán & Thực hành",
      label: "Mô phỏng tương tác",
      content: (
        <div className="rounded-xl border border-sky-200/90 dark:border-sky-800/80 bg-sky-50/55 dark:bg-sky-950/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm text-[#0f4c81] dark:text-sky-200 leading-relaxed">
            <PlayCircle className="h-4.5 w-4.5 shrink-0 mt-0.5 text-[#0f4c81] dark:text-sky-400" />
            <div>
              <p className="font-medium">{spec.simulationRef}</p>
              {jumpedNote && (
                <p role="status" className="mt-1 text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                  ✓ Đã cuộn tới khu vực mô phỏng trực tiếp trong chương này.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleJumpToSimulation}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0f4c81] hover:bg-[#0c3d68] dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 px-3.5 py-2 text-xs font-semibold shadow-2xs transition cursor-pointer"
          >
            Mở mô phỏng
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
    {
      num: 8,
      group: "Toán & Thực hành",
      label: "Source code thực tế (Chế độ nâng cao)",
      content: (
        <details className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
          <summary className="cursor-pointer select-none px-4 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0f4c81] dark:hover:text-sky-400">
            Xem mã nguồn Python thực tế ({spec.codePath}:{spec.codeStart}–{spec.codeEnd}) — không bắt buộc đọc code để hiểu bài
          </summary>
          <div className="p-3 pt-0">
            <CodeViewer path={spec.codePath} startLine={spec.codeStart} endLine={spec.codeEnd} dark={dark} height="240px" />
          </div>
        </details>
      ),
    },
    {
      num: 9,
      group: "Nghiệp vụ & Kiểm tra",
      label: "Kết quả trên FICO HELOC",
      content: (
        <p className="text-sm font-mono bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900 rounded-lg p-3.5 leading-relaxed">
          {spec.helocResult}
        </p>
      ),
    },
    {
      num: 10,
      group: "Nghiệp vụ & Kiểm tra",
      label: "Ý nghĩa nghiệp vụ",
      content: <p className="text-[15px] leading-relaxed text-slate-700 dark:text-slate-200">{spec.businessMeaning}</p>,
    },
    {
      num: 11,
      group: "Nghiệp vụ & Kiểm tra",
      label: "Lỗi thường gặp",
      content: (
        <ul className="list-disc pl-5 space-y-1.5 text-[14px] text-rose-700 dark:text-rose-300">
          {spec.commonPitfalls.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      ),
    },
    {
      num: 12,
      group: "Nghiệp vụ & Kiểm tra",
      label: "Câu hỏi kiểm tra",
      content: (
        <div className="space-y-3">
          <p className="text-[15px] font-medium flex items-start gap-2">
            <HelpCircle className="h-4 w-4 text-[#0f4c81] dark:text-sky-400 shrink-0 mt-1" />
            <span>{spec.quiz.question}</span>
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {spec.quiz.options.map((opt, idx) => {
              const isSelected = picked === idx;
              const isCorrect = idx === spec.quiz.correctIndex;
              let cls = "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800";
              if (picked !== null) {
                if (isCorrect) cls = "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200";
                else if (isSelected) cls = "border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200";
              }
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPicked(idx)}
                  className={`text-left rounded-lg border px-3.5 py-2.5 text-xs transition ${cls}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <div className="rounded-lg border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/40 p-3 text-xs text-slate-700 dark:text-slate-200 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{spec.quiz.explanation}</span>
            </div>
          )}
        </div>
      ),
    },
  ];

  const groups = Array.from(new Set(steps.map((s) => s.group)));
  const visibleSteps = openAll ? steps : steps.filter((s) => s.group === groups[activeTab]);

  return (
    <div className="space-y-5">
      {/* Header Row + Underline Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800">
        {!openAll ? (
          <div className="flex flex-wrap items-center gap-6 -mb-px">
            {groups.map((grp, idx) => {
              const active = activeTab === idx;
              return (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setActiveTab(idx)}
                  className={`border-b-2 pb-2.5 text-sm font-medium transition ${
                    active
                      ? "border-[#0f4c81] dark:border-sky-400 text-[#0f4c81] dark:text-sky-300"
                      : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  {grp}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="pb-2.5 text-sm text-slate-500 dark:text-slate-400">
            Hiển thị đầy đủ 12 bước theo trình tự sư phạm
          </span>
        )}

        <button
          type="button"
          onClick={() => setOpenAll((v) => !v)}
          className="mb-2 inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
        >
          {openAll ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          {openAll ? "Chế độ từng bước" : "Mở tất cả 12 bước"}
        </button>
      </div>

      {/* Document-style Stacked Blocks */}
      <div className="space-y-6">
        {visibleSteps.map((s) => (
          <div key={s.num} className="space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold tabular-nums text-[#0f4c81] dark:text-sky-300">
                {s.num}
              </span>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{s.label}</h3>
            </div>
            <div className="pl-8">{s.content}</div>
          </div>
        ))}
      </div>

      {/* Prev / Next Tab Navigation */}
      {!openAll && (
        <div className="flex items-center justify-between pt-3 border-t border-slate-200/70 dark:border-slate-800">
          <button
            type="button"
            disabled={activeTab === 0}
            onClick={() => setActiveTab((v) => Math.max(0, v - 1))}
            className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0f4c81] dark:hover:text-sky-400 disabled:opacity-35 transition"
          >
            {activeTab > 0 ? `← ${groups[activeTab - 1]}` : ""}
          </button>
          <button
            type="button"
            disabled={activeTab === groups.length - 1}
            onClick={() => setActiveTab((v) => Math.min(groups.length - 1, v + 1))}
            className="text-xs font-medium text-[#0f4c81] dark:text-sky-400 hover:underline disabled:opacity-35 transition"
          >
            {activeTab < groups.length - 1 ? `${groups[activeTab + 1]} →` : ""}
          </button>
        </div>
      )}
    </div>
  );
}
