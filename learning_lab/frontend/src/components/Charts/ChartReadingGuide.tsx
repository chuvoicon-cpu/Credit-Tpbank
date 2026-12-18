import { useState } from "react";
import { ChevronDown, ChevronUp, Eye, Sparkles, Target } from "lucide-react";

export interface ChartGuide {
  /** Giải thích các trục, màu sắc, đường hoặc ký hiệu trên biểu đồ */
  howToRead: string;
  /** Vị trí / hình dạng / quy luật cụ thể người mới cần nhìn vào */
  whatToLookFor: string;
  /** Kết luận & ý nghĩa nghiệp vụ rút ra từ biểu đồ này */
  takeaway: string;
}

interface ChartReadingGuideProps {
  guide: ChartGuide;
  defaultOpen?: boolean;
  className?: string;
}

export function ChartReadingGuide({ guide, defaultOpen = true, className = "" }: ChartReadingGuideProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div
      className={`@container mt-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/75 dark:bg-slate-900/55 text-xs ${className}`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/50 rounded-xl transition-colors"
      >
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
          <Eye className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
          <span>Hướng dẫn cách đọc biểu đồ & Giải thích chi tiết</span>
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
          {open ? (
            <>
              <span>Thu gọn</span>
              <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              <span>Mở hướng dẫn</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </span>
      </button>

      {open && (
        <div className="grid gap-2.5 grid-cols-1 @2xl:grid-cols-3 px-3.5 pb-3 pt-1 border-t border-slate-200/70 dark:border-slate-800/70">
          <div className="rounded-lg bg-white/85 dark:bg-slate-950/60 border border-slate-200/60 dark:border-slate-800/60 p-2.5 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">
              <Eye className="h-3 w-3 shrink-0" />
              <span>1. Cách nhìn (Trục & Ký hiệu)</span>
            </div>
            <p className="text-[12px] leading-relaxed text-slate-700 dark:text-slate-300">{guide.howToRead}</p>
          </div>

          <div className="rounded-lg bg-white/85 dark:bg-slate-950/60 border border-slate-200/60 dark:border-slate-800/60 p-2.5 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
              <Target className="h-3 w-3 shrink-0" />
              <span>2. Điểm cần chú ý</span>
            </div>
            <p className="text-[12px] leading-relaxed text-slate-700 dark:text-slate-300">{guide.whatToLookFor}</p>
          </div>

          <div className="rounded-lg bg-white/85 dark:bg-slate-950/60 border border-slate-200/60 dark:border-slate-800/60 p-2.5 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              <Sparkles className="h-3 w-3 shrink-0" />
              <span>3. Ý nghĩa & Kết luận</span>
            </div>
            <p className="text-[12px] leading-relaxed text-slate-700 dark:text-slate-300">{guide.takeaway}</p>
          </div>
        </div>
      )}
    </div>
  );
}
