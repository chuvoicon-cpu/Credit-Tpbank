export interface SentinelCodeMeta {
  code: -9 | -8 | -7;
  enName: string;
  viShort: string;
  viMeaning: string;
  example: string;
  handling: string;
  tone: "amber" | "sky" | "emerald";
}

export const SENTINEL_CODES: SentinelCodeMeta[] = [
  {
    code: -9,
    enName: "No Bureau Record (Thin-File)",
    viShort: "Không có hồ sơ Bureau",
    viMeaning:
      "Khách hàng không có hồ sơ hoặc không tìm thấy thông tin tại Cục tín dụng (hồ sơ trắng / chưa từng vay hoặc mở thẻ). Đây KHÔNG phải điểm âm!",
    example:
      "Hồ sơ có ExternalRiskEstimate = -9 (567 hồ sơ toàn tập, trong đó 557 hồ sơ có toàn bộ 22 biến bằng -9).",
    handling: "Tách riêng vào giỏ đặc biệt 'NoBureauRecord' để không làm méo thang điểm liên tục.",
    tone: "amber",
  },
  {
    code: -8,
    enName: "No Usable / Valid Trades or Inquiries",
    viShort: "Không có giao dịch hợp lệ",
    viMeaning:
      "Khách có hồ sơ tại Bureau, nhưng không có tài khoản hoặc lượt tra cứu hợp lệ để tính riêng chỉ số này.",
    example:
      "Khách chỉ có khoản vay trả góp mà không dùng thẻ tín dụng quay vòng → NetFractionRevolvingBurden = -8.",
    handling: "Tách riêng vào giỏ đặc biệt 'NoUsableTrades' trước khi chia ngưỡng số thực.",
    tone: "sky",
  },
  {
    code: -7,
    enName: "Condition Not Met (Không áp dụng)",
    viShort: "Sự kiện chưa từng xảy ra",
    viMeaning:
      "Điều kiện mà biến đó đo lường chưa từng xảy ra trong lịch sử khách hàng. Đôi khi đây lại là tín hiệu RẤT TỐT!",
    example:
      "MSinceMostRecentDelq = -7 (Số tháng từ lần trễ hạn gần nhất) nghĩa là khách chưa từng trễ hạn lần nào.",
    handling: "Tách riêng vào giỏ đặc biệt 'ConditionNotMet' vì không thể gán bằng 0 hay số dương tùy tiện.",
    tone: "emerald",
  },
];

export function getSentinelMeta(val: unknown): SentinelCodeMeta | null {
  const num = Number(val);
  if (!Number.isFinite(num)) return null;
  return SENTINEL_CODES.find((s) => s.code === num) ?? null;
}

export function SentinelInlineBadge({ value }: { value: unknown }) {
  const meta = getSentinelMeta(value);
  if (!meta) return <span>{String(value)}</span>;

  const badgeTone =
    meta.tone === "amber"
      ? "border-amber-300 dark:border-amber-800 bg-amber-100/80 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200"
      : meta.tone === "sky"
        ? "border-sky-300 dark:border-sky-800 bg-sky-100/80 dark:bg-sky-950/70 text-sky-900 dark:text-sky-200"
        : "border-emerald-300 dark:border-emerald-800 bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200";

  return (
    <span
      title={`${meta.code} (${meta.enName}): ${meta.viMeaning}`}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-bold ${badgeTone}`}
    >
      <span>{meta.code}</span>
      <span className="font-sans font-medium text-[10px]">· {meta.viShort}</span>
    </span>
  );
}

export function SentinelLegendStrip({
  compact = false,
  title = "Giải mã nhanh 3 số âm trong dữ liệu FICO HELOC (-9, -8, -7)",
}: {
  compact?: boolean;
  title?: string;
}) {
  return (
    <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/45 dark:bg-amber-950/20 p-3.5 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-bold text-amber-950 dark:text-amber-200">{title}</div>
        <span className="text-[11px] text-amber-800 dark:text-amber-300">
          Các số âm là <strong>mã trạng thái (Sentinel Codes)</strong> — KHÔNG phải giá trị đo âm!
        </span>
      </div>

      <div className="grid gap-2.5 md:grid-cols-3">
        {SENTINEL_CODES.map((s) => {
          const cardCls =
            s.tone === "amber"
              ? "border-amber-200 dark:border-amber-900/80 bg-white dark:bg-slate-950/80"
              : s.tone === "sky"
                ? "border-sky-200 dark:border-sky-900/80 bg-white dark:bg-slate-950/80"
                : "border-emerald-200 dark:border-emerald-900/80 bg-white dark:bg-slate-950/80";
          const pillCls =
            s.tone === "amber"
              ? "bg-amber-600 text-white"
              : s.tone === "sky"
                ? "bg-sky-700 text-white"
                : "bg-emerald-600 text-white";
          return (
            <div key={s.code} className={`rounded-lg border p-2.5 space-y-1 ${cardCls}`}>
              <div className="flex items-center gap-2">
                <span className={`inline-block rounded px-1.5 py-0.5 font-mono text-xs font-bold ${pillCls}`}>
                  {s.code}
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{s.viShort}</span>
              </div>
              <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">{s.enName}</div>
              <p className="text-[11.5px] text-slate-700 dark:text-slate-200 leading-relaxed">{s.viMeaning}</p>
              {!compact && (
                <>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    <strong>Ví dụ:</strong> {s.example}
                  </p>
                  <p className="text-[11px] text-[#0f4c81] dark:text-sky-300">
                    <strong>Cách xử lý:</strong> {s.handling}
                  </p>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
