import { useEffect, useMemo, useState } from "react";
import { fetchOverviewBundle } from "../api/client";
import { DataTable, KpiTile, SectionCard } from "../components/Common/Card";
import { SentinelInlineBadge, SentinelLegendStrip } from "../components/Common/SentinelCodeInfo";
import { PlotlyChart } from "../components/Charts/PlotlyChart";
import { LessonFlow, type LessonFlowSpec } from "../components/Pedagogy/LessonFlow";
import { ChapterLearningHeader, ChapterSummaryCard } from "../components/Pedagogy/ChapterLearningBar";
import type { OverviewBundle } from "../types/lab";

function mapBusinessGroup(feature: string): string {
  if (feature === "ExternalRiskEstimate") return "Bureau score";
  if (feature.includes("Install")) return "Installment";
  if (feature.includes("Inq")) return "Inquiry";
  if (feature.includes("Delq") || feature.includes("Derog")) return "Delinquency";
  if (feature.includes("Revolving") || feature.includes("Utilization") || feature.includes("Balance")) return "Utilization";
  return "Credit history";
}

function unitForFeature(feature: string): string {
  if (feature.startsWith("Percent") || feature.startsWith("NetFraction")) return "% (0–100+)";
  if (feature.startsWith("MSince") || feature === "AverageMInFile") return "Tháng";
  if (feature.startsWith("Num")) return "Số tài khoản / lượt";
  if (feature === "ExternalRiskEstimate") return "Điểm Bureau (33–94)";
  return "Mã thứ bậc (0–7, 9)";
}

const LESSON_SPEC: LessonFlowSpec = {
  intuition:
    "Trước khi dạy mô hình học máy, ta phải hiểu ngôn ngữ của dữ liệu: mỗi cột số đại diện cho hành vi gì của người đi vay, và các giá trị âm kỳ lạ (-9, -8, -7) có phải là lỗi nhập liệu hay là thông tin nghiệp vụ ẩn?",
  realExample:
    "Trong FICO HELOC, có 557 khách hàng mang giá trị -9 ở toàn bộ 22 cột (nhóm Thin-File không có lịch sử tín dụng) và mã 9 ở MaxDelq2PublicRecLast12M có tỷ lệ vỡ nợ 66.67% vì đây là mã 'không rõ quá hạn', không phải tốt hơn mã 7 (35.93%).",
  definition:
    "Sentinel Codes là các giá trị số âm được quy ước để mã hóa trạng thái thiếu lịch sử/không áp dụng thay vì để trống NaN. Data Dictionary giải thích nghĩa nghiệp vụ, miền hợp lệ và chiều rủi ro kỳ vọng của từng biến.",
  formulaLatex: String.raw`\text{Valid Mask}_j = \mathbb{I}(x_{ij} \notin \{-9,-8,-7\}), \qquad \text{Bad Rate}_c = \frac{\sum_{i: x_{ij}=c} y_i}{\sum_{i: x_{ij}=c} 1}`,
  symbols: [
    { sym: "-9", desc: "NoBureauRecord — không có hồ sơ tín dụng tại Bureau (557 hàng toàn -9)." },
    { sym: "-8", desc: "NoUsableTrades — có hồ sơ nhưng không có tài khoản hợp lệ để tính biến này." },
    { sym: "-7", desc: "ConditionNotMet — chưa từng vi phạm điều kiện (vd: chưa từng quá hạn ở MSinceMostRecentDelq)." },
    { sym: String.raw`r_{jk}`, desc: "Hệ số tương quan Pearson trên phần giá trị hợp lệ (sau khi thay sentinel bằng NaN)." },
  ],
  manualCalc: [
    "Trên tập Train (6,000 hồ sơ): 344 dòng có tất cả 22 biến = -9.",
    "MSinceMostRecentDelq có 45.32% là -7 (chưa từng quá hạn) và 5.73% là -9.",
    "ExternalRiskEstimate nhóm >= 85 (5_Prime) có tỷ lệ vỡ nợ 14.56%, trong khi nhóm < 60 (1_VeryHighRisk) vỡ nợ tới 83.31%.",
  ],
  simulationRef: "Chọn từng biến trong Data Dictionary và trình khám phá phân phối Good/Bad bên dưới để xem Histogram, Boxplot và bảng Sentinel.",
  codePath: "src/credit_scorecard/data.py",
  codeStart: 109,
  codeEnd: 136,
  helocResult:
    "Toàn tập 10,000 × 22 có 0 ô NaN và 0 mã âm lạ ngoài {-9, -8, -7}. Tỷ lệ ô chứa mã đặc biệt trên Train là 11.23%.",
  businessMeaning:
    "Nếu xử lý -9, -8, -7 như số âm bình thường hay thay chung bằng median, mô hình mất ngay thông tin về nhóm chưa từng quá hạn (-7) hoặc nhóm trắng hồ sơ (-9).",
  commonPitfalls: [
    "Xem MaxDelq2PublicRecLast12M = 9 là tốt hơn 7 (thực chất 9 = unknown, bad rate 66.67%).",
    "Tính tương quan Pearson trực tiếp khi chưa loại -9/-8/-7 khiến mọi biến tương quan giả tạo với nhau ở góc -9.",
  ],
  quiz: {
    question: "Vì sao biến MSinceMostRecentDelq có tới ~45% giá trị bằng -7 trên tập Train?",
    options: [
      "Do lỗi thu thập dữ liệu mất 45% bản ghi",
      "Vì 45% khách hàng chưa từng bị quá hạn nên điều kiện 'thời gian từ lần quá hạn gần nhất' không áp dụng (-7)",
      "Vì các khách hàng này đều không có hồ sơ tín dụng",
      "Vì biến này bị chuẩn hóa Z-score âm",
    ],
    correctIndex: 1,
    explanation: "-7 (ConditionNotMet) ở MSinceMostRecentDelq có nghĩa là khách chưa từng quá hạn — đây là tín hiệu tích cực khác hoàn toàn với -9 (không có hồ sơ).",
  },
};

export default function Ch02DataUnderstanding({ dark }: { dark: boolean }) {
  const [bundle, setBundle] = useState<OverviewBundle | null>(null);
  const [domainFilter, setDomainFilter] = useState<string>("ALL");
  const [selectedFeat, setSelectedFeat] = useState<string>("ExternalRiskEstimate");
  const [band, setBand] = useState(0);
  const [custA, setCustA] = useState(0);
  const [custB, setCustB] = useState(1);

  useEffect(() => {
    fetchOverviewBundle().then(setBundle);
  }, []);

  const filteredDict = useMemo(() => {
    if (!bundle) return [];
    if (domainFilter === "ALL") return bundle.data_understanding.data_dictionary;
    return bundle.data_understanding.data_dictionary.filter((d) => mapBusinessGroup(d.feature) === domainFilter);
  }, [bundle, domainFilter]);

  if (!bundle) {
    return <div className="p-6 text-xs font-mono text-slate-500">Đang tải dữ liệu khám phá FICO HELOC...</div>;
  }

  const dist = bundle.data_understanding.feature_distributions[selectedFeat];
  const featMeta = bundle.data_understanding.data_dictionary.find((d) => d.feature === selectedFeat);
  // numpy.histogram includes the upper edge of the last bin.
  const intervals = dist?.bin_labels.map((label, i, all) =>
    i === all.length - 1 ? label.replace(/\)$/, "]") : label
  );
  const good = dist?.good_counts[band] ?? 0;
  const bad = dist?.bad_counts[band] ?? 0;
  const corr = bundle.data_understanding.correlation_matrix;

  return (
    <div className="space-y-12">
      <ChapterLearningHeader
        chapterId="ch02"
        objective="Hiểu cấu trúc 10,000 hồ sơ × 22 biến FICO HELOC theo 6 nhóm nghiệp vụ và phân biệt rõ 567 hồ sơ ExternalRiskEstimate=-9 với 557 hồ sơ toàn bộ 22 biến=-9."
        dataSourceNote="100% thống kê phân phối, trung vị Good/Bad và ma trận tương quan được tính trực tiếp trên tập Train (n = 6,000) để chống rò rỉ dữ liệu."
        source="real_experiment"
        firstSectionId="ch02-dict"
        sections={[
          { id: "ch02-dict", label: "Data Dictionary 6 nhóm" },
          { id: "ch02-dist", label: "Phân phối Good/Bad" },
          { id: "ch02-compare", label: "So sánh 2 hồ sơ" },
          { id: "ch02-corr", label: "Tương quan & Sentinel" },
        ]}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiTile label="Tổng mẫu FICO HELOC" value={Number(bundle.data_quality.full.n_rows ?? 10000).toLocaleString()} hint="6,000 Train / 2,000 Val / 2,000 Test" />
        <KpiTile label="ExternalRiskEstimate = -9 (Full)" value={Number(bundle.data_quality.full.ere_neg9_rows ?? 567)} hint={`Train: ${bundle.data_quality.train.ere_neg9_rows ?? 351} · Test: ${bundle.data_quality.test?.ere_neg9_rows ?? 113}`} tone="warn" />
        <KpiTile label="Toàn bộ 22 biến = -9 (Full)" value={Number(bundle.data_quality.full.all_neg9_no_bureau_rows ?? 557)} hint={`Train: ${bundle.data_quality.train.all_neg9_no_bureau_rows ?? 344} · Test: ${bundle.data_quality.test?.all_neg9_no_bureau_rows ?? 111}`} tone="bad" />
        <KpiTile label="Chênh lệch ERE=-9 vs Toàn -9" value="10 hồ sơ (Full)" hint="7 ở Train, 1 ở Val, 2 ở Test" tone="accent" />
      </div>

      <SectionCard id="ch02-pedagogy" title="Chuỗi giảng 12 bước: Khám phá Dữ liệu & Mã đặc biệt" source="real_experiment">
        <LessonFlow spec={LESSON_SPEC} dark={dark} />
      </SectionCard>

      {bundle.processing_preview.raw.length >= 2 && (
        <SectionCard
          id="ch02-compare"
          title="So sánh Trực tiếp 2 Hồ sơ Khách hàng FICO HELOC (Train)"
          subtitle="Quan sát sự khác biệt giữa hồ sơ chuẩn và hồ sơ có mã đặc biệt -9 / -8 / -7. Lưu ý: tương quan quan sát được không tự chứng minh quan hệ nhân quả."
          source="real_experiment"
        >
          {/* Purpose + Explicit -9 / -8 / -7 Sentinel Code Legend */}
          <div className="mb-4 space-y-3 text-xs">
            <div className="rounded-lg border border-sky-200/80 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/25 p-3 text-slate-700 dark:text-slate-200 leading-relaxed">
              <strong className="text-[#0f4c81] dark:text-sky-300">Bảng này để làm gì?</strong>{" "}
              Giúp người mới đặt <strong>2 khách hàng thật</strong> cạnh nhau để nhìn trực tiếp dữ liệu thô trước khi mô hình xử lý: thấy rõ khác biệt giữa một khách hàng <em>không có lịch sử tín dụng</em> (hồ sơ toàn <code>-9</code>) và một khách hàng có điểm/dư nợ thật, đồng thời hiểu vì sao <strong>không được coi <code>-9, -8, -7</code> là số âm thông thường</strong> khi tính trung bình hay chia ngưỡng.
            </div>
            <SentinelLegendStrip />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 mb-4 text-xs">
            <label className="block">
              <span className="font-semibold text-[#0f4c81] dark:text-sky-400">Hồ sơ A:</span>
              <select
                value={custA}
                onChange={(e) => setCustA(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
              >
                {bundle.processing_preview.raw.map((r, i) => (
                  <option key={i} value={i}>
                    Hồ sơ #{i + 1} · ExternalRiskEstimate={String(r.ExternalRiskEstimate)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">Hồ sơ B:</span>
              <select
                value={custB}
                onChange={(e) => setCustB(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
              >
                {bundle.processing_preview.raw.map((r, i) => (
                  <option key={i} value={i}>
                    Hồ sơ #{i + 1} · ExternalRiskEstimate={String(r.ExternalRiskEstimate)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs font-mono">
              <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 font-sans">
                <tr>
                  <th className="px-3 py-2 text-left">Thuộc tính (Biến đầu vào)</th>
                  <th className="px-3 py-2 text-right text-[#0f4c81] dark:text-sky-400">Hồ sơ A (#{custA + 1})</th>
                  <th className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">Hồ sơ B (#{custB + 1})</th>
                  <th className="px-3 py-2 text-left">Giải thích giá trị &amp; mã đặc biệt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {Object.keys(bundle.processing_preview.raw[custA] ?? {}).map((col) => {
                  const vA = bundle.processing_preview.raw[custA]?.[col];
                  const vB = bundle.processing_preview.raw[custB]?.[col];
                  const nA = Number(vA);
                  const nB = Number(vB);
                  const isSpecA = nA < 0;
                  const isSpecB = nB < 0;
                  const metaRow = bundle.data_understanding.data_dictionary.find((d) => d.feature === col);
                  const explainCode = (code: number) =>
                    code === -9
                      ? "-9: Không có hồ sơ tín dụng tại Bureau (Thin-file) — tách vào giỏ đặc biệt."
                      : code === -8
                        ? "-8: Không có tài khoản/truy vấn hợp lệ để tính chỉ số — tách riêng."
                        : code === -7
                          ? "-7: Điều kiện chưa từng xảy ra / không áp dụng — tách riêng."
                          : `Mã âm (${code}) — tách riêng khi tính thống kê.`;
                  const note =
                    col === "target_default"
                      ? "Nhãn kết quả thực tế (0 = Good trả tốt, 1 = Bad vỡ nợ). Chỉ dùng để huấn luyện/đánh giá, KHÔNG dùng để chấm điểm khách mới."
                      : isSpecA && isSpecB && nA === nB
                        ? `Cả 2 hồ sơ mang ${explainCode(nA)}`
                        : isSpecA && isSpecB
                          ? `A: ${explainCode(nA)} | B: ${explainCode(nB)}`
                          : isSpecA
                            ? `Hồ sơ A mang ${explainCode(nA)}`
                            : isSpecB
                              ? `Hồ sơ B mang ${explainCode(nB)}`
                              : "Cả 2 hồ sơ đều có giá trị đo hợp lệ (số thực tế để đưa vào chia giỏ).";
                  return (
                    <tr key={col} className={isSpecA || isSpecB ? "bg-amber-50/40 dark:bg-amber-950/20" : ""}>
                      <td className="px-3 py-1.5">
                        <div className="font-semibold">{col}</div>
                        {metaRow && (
                          <div className="font-sans text-[11px] font-normal text-slate-500 dark:text-slate-400">
                            {metaRow.vi_name}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-right whitespace-nowrap">
                        {isSpecA ? <SentinelInlineBadge value={vA} /> : String(vA)}
                      </td>
                      <td className="px-3 py-1.5 text-right whitespace-nowrap">
                        {isSpecB ? <SentinelInlineBadge value={vB} /> : String(vB)}
                      </td>
                      <td className="px-3 py-1.5 font-sans text-[11px] text-slate-600 dark:text-slate-300">
                        {note}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      <SectionCard
        id="ch02-dict"
        title="Data Dictionary Tương tác (22 Biến — Thống kê trên Train n = 6,000)"
        subtitle="Nhấp vào một dòng bất kỳ để cập nhật biểu đồ phân phối Good/Bad bên dưới"
        source="real_experiment"
        actions={
          <select
            aria-label="Nhóm nghiệp vụ"
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs"
          >
            <option value="ALL">Tất cả 6 nhóm nghiệp vụ (22 biến)</option>
            <option value="Bureau score">1. Bureau score</option>
            <option value="Credit history">2. Credit history</option>
            <option value="Delinquency">3. Delinquency</option>
            <option value="Utilization">4. Utilization</option>
            <option value="Inquiry">5. Inquiry</option>
            <option value="Installment">6. Installment</option>
          </select>
        }
      >
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 max-h-96 overflow-y-auto">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            <thead className="bg-slate-100 dark:bg-slate-800 sticky top-0">
              <tr>
                <th className="px-3 py-2 text-left font-mono">Feature</th>
                <th className="px-3 py-2 text-left">Tên & Ý nghĩa nghiệp vụ</th>
                <th className="px-3 py-2 text-right font-mono">Median Good / Bad</th>
                <th className="px-3 py-2 text-right font-mono">-9 / -8 / -7</th>
                <th className="px-3 py-2 text-right font-mono">Valid Min–Max</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {filteredDict.map((row) => (
                <tr
                  key={row.feature}
                  onClick={() => setSelectedFeat(row.feature)}
                  className={`cursor-pointer transition ${
                    selectedFeat === row.feature
                      ? "bg-blue-50 dark:bg-blue-950/50"
                      : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  }`}
                >
                  <td className="px-3 py-2 font-mono font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap">
                    <button type="button" aria-pressed={selectedFeat === row.feature}>{row.feature}</button>
                  </td>
                  <td className="px-3 py-2 max-w-md">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{row.vi_name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{row.vi_meaning}</div>
                  </td>
                  <td className="px-3 py-2 text-right font-mono whitespace-nowrap">
                    <span className="text-emerald-600 dark:text-emerald-400">{row.good_median}</span> /{" "}
                    <span className="text-rose-600 dark:text-rose-400">{row.bad_median}</span>
                  </td>
                  <td className="px-3 py-2 text-right font-mono whitespace-nowrap">
                    {row.neg9_cnt} / {row.neg8_cnt} / {row.neg7_cnt}
                  </td>
                  <td className="px-3 py-2 text-right font-mono whitespace-nowrap">
                    {row.valid_min} – {row.valid_max}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard
        id="ch02-dist"
        title={`Phân phối Good vs Bad & Sentinel: ${selectedFeat}`}
        subtitle={featMeta?.vi_meaning}
        source="real_experiment"
        allowFullscreen
        actions={
          <select
            aria-label="Biến cần khám phá"
            value={selectedFeat}
            onChange={(e) => setSelectedFeat(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-mono"
          >
            {bundle.data_understanding.data_dictionary.map((d) => (
              <option key={d.feature} value={d.feature}>
                {d.feature}
              </option>
            ))}
          </select>
        }
      >
        {dist && (
          <div className="space-y-4">
            {featMeta && (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5 text-xs">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-2.5">
                  <div className="text-[11px] text-slate-500">Nhóm &amp; Đơn vị</div>
                  <div className="font-semibold">{mapBusinessGroup(selectedFeat)}</div>
                  <div className="text-[11px] font-mono text-slate-500">{unitForFeature(selectedFeat)}</div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-2.5">
                  <div className="text-[11px] text-slate-500">Miền hợp lệ (Train)</div>
                  <div className="font-mono font-bold">{featMeta.valid_min} – {featMeta.valid_max}</div>
                  <div className="text-[11px] text-slate-500">n hợp lệ = {featMeta.valid_n}</div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-2.5">
                  <div className="text-[11px] text-slate-500">Mã đặc biệt (-9 / -8 / -7)</div>
                  <div className="font-mono font-bold text-amber-700 dark:text-amber-300">
                    {featMeta.neg9_cnt} / {featMeta.neg8_cnt} / {featMeta.neg7_cnt}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-2.5">
                  <div className="text-[11px] text-slate-500">Chiều rủi ro (Good / Bad Med)</div>
                  <div className="font-mono font-bold">
                    <span className="text-emerald-600">{featMeta.good_median}</span> vs{" "}
                    <span className="text-rose-600">{featMeta.bad_median}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{featMeta.risk_direction}</div>
                </div>
                <div className="rounded-lg border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/30 p-2.5">
                  <div className="text-[11px] text-[#0f4c81] dark:text-sky-400">Hồ sơ mẫu Train #1</div>
                  <div className="font-mono font-bold">
                    {selectedFeat in (bundle.processing_preview.raw[0] ?? {})
                      ? String(bundle.processing_preview.raw[0][selectedFeat])
                      : `Med=${featMeta.valid_median}`}
                  </div>
                  <div className="text-[11px] text-slate-500">Xem chi tiết ở bảng so sánh</div>
                </div>
              </div>
            )}
            <div className="grid items-center gap-4 rounded-xl bg-slate-100 p-4 text-sm dark:bg-slate-800 sm:grid-cols-2">
              <label>
                <strong>Khám phá khoảng {intervals[band]}</strong>
                <input className="mt-2 w-full" type="range" min={0} max={intervals.length - 1} step={1}
                  value={band} onChange={(e) => setBand(Number(e.target.value))} />
                Mốc đã làm tròn. Dấu ] ở khoảng cuối nghĩa là tính cả giá trị lớn nhất.
              </label>
              <div aria-live="polite">
                {good + bad ? <>
                  <p>{good} Good + {bad} Bad = {good + bad} hồ sơ</p>
                  <div className="my-2 flex h-3 overflow-hidden rounded-full" aria-hidden="true">
                    <div className="bg-emerald-500" style={{ width: 100 * good / (good + bad) + "%" }} />
                    <div className="flex-1 bg-rose-500" />
                  </div>
                  <p>Tỷ lệ Bad = {bad} / {good + bad} ≈ <strong>{(100 * bad / (good + bad)).toFixed(2)}%</strong></p>
                </> : <p>Khoảng này không có hồ sơ nên không xác định được tỷ lệ Bad.</p>}
              </div>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <PlotlyChart
                dark={dark}
                height={320}
                data={[
                  { type: "bar", name: "Good (Y=0)", x: intervals, y: dist.good_counts, marker: { color: "#10b981", opacity: intervals.map((_, i) => i === band ? 1 : 0.55) } },
                  { type: "bar", name: "Bad (Y=1)", x: intervals, y: dist.bad_counts, marker: { color: "#ef4444", opacity: intervals.map((_, i) => i === band ? 1 : 0.55) } },
                  {
                    type: "scatter",
                    mode: "lines+markers",
                    name: "Bad Rate",
                    x: intervals,
                    y: dist.bad_rates,
                    yaxis: "y2",
                    line: { color: "#f59e0b", width: 2.5 },
                  },
                ]}
                layout={{
                  barmode: "group",
                  title: `Histogram & Bad Rate (${selectedFeat} — Hợp lệ)`,
                  yaxis: { title: "Số hồ sơ" },
                  yaxis2: { title: "Bad Rate", overlaying: "y", side: "right", range: [0, 1] },
                }}
                guide={{
                  howToRead: `Trục ngang là các khoảng giá trị hợp lệ của ${selectedFeat} (đã tách mã âm -9/-8/-7). Cột xanh là số hồ sơ Good, cột đỏ là số hồ sơ Bad (trục trái). Đường màu cam là tỷ lệ vỡ nợ Bad Rate (trục phải, 0%–100%).`,
                  whatToLookFor: `Nhìn độ dốc của đường cam (Bad Rate): nếu đường cam đi xuống đều từ trái sang phải (hoặc đi lên đều), biến có khả năng phân tách rủi ro mạnh. Khoảng đang chọn ở thanh trượt phía trên được tô đậm hơn các khoảng còn lại.`,
                  takeaway: `Đừng chỉ nhìn chiều cao cột đỏ đơn lẻ mà phải nhìn đường cam (Bad Rate = Bad / Tổng): một khoảng ít hồ sơ vẫn có thể có tỷ lệ vỡ nợ rất cao nếu phần lớn hồ sơ trong đó là Bad.`,
                }}
              />

              <PlotlyChart
                dark={dark}
                height={320}
                data={[
                  ...(dist.good_box
                    ? [
                        {
                          type: "box",
                          name: "Good (Y=0)",
                          q1: [dist.good_box.q25],
                          median: [dist.good_box.median],
                          q3: [dist.good_box.q75],
                          lowerfence: [dist.good_box.min],
                          upperfence: [dist.good_box.max],
                          mean: [dist.good_box.mean],
                          marker: { color: "#10b981" },
                        },
                      ]
                    : []),
                  ...(dist.bad_box
                    ? [
                        {
                          type: "box",
                          name: "Bad (Y=1)",
                          q1: [dist.bad_box.q25],
                          median: [dist.bad_box.median],
                          q3: [dist.bad_box.q75],
                          lowerfence: [dist.bad_box.min],
                          upperfence: [dist.bad_box.max],
                          mean: [dist.bad_box.mean],
                          marker: { color: "#ef4444" },
                        },
                      ]
                    : []),
                ]}
                layout={{ title: `Boxplot 5-Number Summary (${selectedFeat})` }}
                guide={{
                  howToRead: `Mỗi hộp biểu diễn 50% hồ sơ nằm giữa (từ phân vị Q25 đến Q75). Vạch ngang bên trong hộp là Trung vị (Median), hai râu trên/dưới là giá trị nhỏ nhất và lớn nhất trong tập hợp lệ.`,
                  whatToLookFor: `So sánh vị trí 2 vạch Trung vị và mức độ chồng lấn giữa hộp Good (xanh) và hộp Bad (đỏ). Hai hộp càng lệch nhau rõ rệt thì biến càng dễ phân biệt người trả tốt với người vỡ nợ.`,
                  takeaway: `Nếu hộp lệch mạnh về một phía hoặc râu một bên kéo rất dài, phân phối bị lệch (skewed) — đó là lý do Chương 04 dùng kiểm định phi tham số Mann–Whitney U thay vì chỉ dùng trung bình cộng.`,
                }}
              />
            </div>

            {dist.special_breakdown.length > 0 && (
              <div>
                <div className="text-xs font-semibold mb-1.5">Phân tích riêng các mã đặc biệt (-9 / -8 / -7) của biến {selectedFeat}:</div>
                <DataTable rows={dist.special_breakdown} />
              </div>
            )}
          </div>
        )}
      </SectionCard>

      <SectionCard
        id="ch02-corr"
        title="Ma trận Tương quan 22×22 (Trên giá trị hợp lệ) & Mã Ordinal MaxDelq2PublicRecLast12M"
        source="real_experiment"
        allowFullscreen
      >
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <PlotlyChart
              dark={dark}
              height={480}
              data={[
                {
                  type: "heatmap",
                  z: corr.values,
                  x: corr.columns,
                  y: corr.columns,
                  colorscale: "RdBu",
                  zmin: -1,
                  zmax: 1,
                },
              ]}
              layout={{
                title: "Pearson Correlation Heatmap (Train, loại -9/-8/-7)",
                margin: { l: 165, b: 145, t: 40, r: 20 },
              }}
              guide={{
                howToRead: `Mỗi ô (hàng i, cột j) là hệ số tương quan Pearson r ∈ [-1, +1] giữa hai biến trên tập Train (đã bỏ mã đặc biệt). Màu xanh đậm gần +1 (cùng tăng), màu đỏ đậm gần -1 (ngược chiều), màu trắng gần 0 (ít liên hệ tuyến tính).`,
                whatToLookFor: `Đường chéo chính luôn bằng +1 (biến tự tương quan với chính nó). Hãy tìm các ô xanh đậm hoặc đỏ đậm ngoài đường chéo (|r| > 0.75) — đó là các cặp biến mang thông tin trùng lặp nhau.`,
                takeaway: `Ở Chương 06, hệ thống lọc bớt biến có |r| > 0.75 (ưu tiên giữ biến có IV cao hơn) để tránh đa cộng tuyến làm hệ số hồi quy Logistic bị nhảy dấu bất thường.`,
              }}
            />
          </div>
          <div className="space-y-3">
            <div className="text-xs font-semibold">MaxDelq2PublicRecLast12M: Bẫy mã thứ bậc 9</div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Mã 7 là sạch trong 12 tháng (Bad Rate ~35.9%), còn mã 9 (66.7%) là &quot;Unknown delinquency&quot;, không phải tốt hơn mã 7!
            </p>
            <DataTable rows={bundle.data_understanding.max_delq_codes} />
            <div className="grid grid-cols-2 gap-2 pt-1">
              <KpiTile label="All -9 Rows (Full)" value={String(bundle.data_quality.full.all_neg9_no_bureau_rows)} tone="warn" />
              <KpiTile label="All -9 Rows (Train)" value={String(bundle.data_quality.train.all_neg9_no_bureau_rows)} tone="warn" />
            </div>
          </div>
        </div>
      </SectionCard>

      <ChapterSummaryCard
        takeaways={[
          "FICO HELOC gồm 10,000 hồ sơ × 22 biến đầu vào (6 nhóm nghiệp vụ) + nhãn RiskPerformance được đảo về 1 = Bad/Default (50% Bad, 50% Good).",
          "Các số âm -9, -8, -7 KHÔNG phải giá trị âm toán học: -9 là không có hồ sơ Bureau (thin-file), -8 là không có tài khoản hợp lệ để tính, -7 là điều kiện chưa từng xảy ra — phải tách riêng trước khi tính trung vị hay chia giỏ.",
          "Phân biệt rạch ròi 567 hồ sơ có ExternalRiskEstimate = -9 và 557 hồ sơ có toàn bộ 22 biến bằng -9; đồng thời tránh bẫy mã 9 ('Unknown delinquency') ở MaxDelq2PublicRecLast12M.",
        ]}
        whereValuesComeFrom="Data Dictionary, phân phối Good/Bad, Boxplot và Heatmap tương quan tính hoàn toàn trên tập Train (n = 6,000) từ src/credit_scorecard/data.py."
        selfCalcHint="Chọn một hồ sơ có mã -9 ở Hồ sơ A và một hồ sơ hợp lệ ở Hồ sơ B trong bảng So sánh 2 hồ sơ, rồi kéo thanh trượt khoảng giá trị trên biểu đồ Histogram để kiểm chứng Bad Rate = Bad / (Good + Bad)."
        teachBack="Trước khi chạy bất kỳ mô hình nào, ta phải đọc hiểu 10,000 hồ sơ FICO HELOC giống như bác sĩ xem bệnh án. Điểm bẫy lớn nhất của bộ dữ liệu này là các số âm -9, -8, -7: đó là mã trạng thái (ví dụ -9 nghĩa là chưa có lịch sử tín dụng tại trung tâm CIC/Bureau) chứ không phải số nhỏ hơn 0. Nếu để nguyên tính trung bình hay đưa thẳng vào hồi quy, mô hình sẽ bị méo nặng; vì vậy ta cô lập riêng chúng vào các giỏ đặc biệt."
        codeRefs={[
          { path: "src/credit_scorecard/data.py:L26-L58", role: "load_dataset(): tải OpenML #45026, chuẩn hóa nhãn invert_target=True (1 = Bad)" },
          { path: "src/credit_scorecard/data.py:L88-L136", role: "build_specials_dict() & summarize_data_quality(): lập từ điển mã -9/-8/-7 và kiểm toán chất lượng" },
        ]}
        nextStep="Chương 03: Chia tập phân tầng 60/20/20, mô phỏng song song Data Leakage và phân tích DuckDB SQL (Weighted vs Unweighted Bad Rate)."
      />
    </div>
  );
}
