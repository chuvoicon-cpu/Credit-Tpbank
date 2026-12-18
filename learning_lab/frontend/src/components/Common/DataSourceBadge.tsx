import type { DataSourceTag } from "../../types/lab";

const TAG_META: Record<DataSourceTag, { label: string; cls: string }> = {
  real_experiment: {
    label: "Thực nghiệm FICO HELOC",
    cls: "bg-emerald-50/90 text-emerald-700 border-emerald-200/90 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/80",
  },
  toy_demo: {
    label: "Toy Dataset (Học tập)",
    cls: "bg-amber-50/90 text-amber-700 border-amber-200/90 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/80",
  },
  live_simulation: {
    label: "Mô phỏng trực tiếp (CPU)",
    cls: "bg-sky-50/90 text-[#0f4c81] border-sky-200/90 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/80",
  },
};

export function DataSourceBadge({ source }: { source: DataSourceTag }) {
  const meta = TAG_META[source];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium font-mono ${meta.cls}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {meta.label}
    </span>
  );
}
