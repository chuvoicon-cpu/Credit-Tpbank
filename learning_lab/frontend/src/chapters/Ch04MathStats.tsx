import { quantileSorted } from "d3";
import { useEffect, useMemo, useState } from "react";
import { fetchModelingBundle, fetchOverviewBundle } from "../api/client";
import { DataTable, KpiTile, SectionCard } from "../components/Common/Card";
import { PlotlyChart } from "../components/Charts/PlotlyChart";
import { LessonFlow, type LessonFlowSpec } from "../components/Pedagogy/LessonFlow";
import { ChapterLearningHeader, ChapterSummaryCard } from "../components/Pedagogy/ChapterLearningBar";
import type { ModelingBundle, OverviewBundle } from "../types/lab";

const TEN_STAT_METRICS = [
  { name: "Mean (Trung bình)", q: "Giá trị kỳ vọng trung bình của nhóm khách hàng là bao nhiêu? (Nhạy với ngoại lai)", role: "Mô tả tổng thể" },
  { name: "Median (Trung vị)", q: "Khách hàng đứng chính giữa nhóm Good hay Bad có chỉ số bằng bao nhiêu? (Bền vững trước ngoại lai)", role: "So sánh lệch chuẩn" },
  { name: "Standard Deviation (Độ lệch chuẩn)", q: "Các hồ sơ phân tán quanh trung bình rộng hay hẹp?", role: "Đo biến động" },
  { name: "Mann-Whitney U", q: "Trong mọi cặp (1 khách Bad, 1 khách Good), có bao nhiêu cặp giá trị Bad vượt qua Good?", role: "Kiểm định phi tham số" },
  { name: "Rank-Biserial r", q: "Độ lớn hiệu ứng (Effect Size) từ −1 đến +1 tách biệt Bad và Good mạnh tới đâu?", role: "Đo sức mạnh phân tách" },
  { name: "2-Sample KS", q: "Khoảng cách cực đại giữa 2 đường tích lũy Good và Bad là bao nhiêu?", role: "Tách phân phối tối đa" },
  { name: "BH-FDR", q: "Khi test đồng thời cả 22 biến, làm sao kiểm soát tỷ lệ dương tính giả (False Discovery Rate)?", role: "Hiệu chỉnh đa kiểm định" },
  { name: "Bootstrap CI (B=2,000)", q: "Nếu rút lại mẫu dữ liệu nhiều lần có hoàn lại, chỉ số dao động trong khoảng tin cậy 95% nào?", role: "Đo bất định mẫu" },
  { name: "VIF (Variance Inflation Factor)", q: "Một biến WoE có bị trùng lặp thông tin mạnh với 12 biến còn lại không? (Mục tiêu < 5)", role: "Kiểm định đa cộng tuyến" },
  { name: "Paired DeLong Test", q: "Trên cùng 2,000 hồ sơ Test, khác biệt AUC giữa 2 mô hình có đủ bằng chứng thống kê để bác bỏ H₀ không?", role: "So sánh 2 mô hình" },
];

const LESSON_SPEC: LessonFlowSpec = {
  intuition:
    "Dữ liệu tài chính thường lệch mạnh và có nhiều số 0 (ví dụ số lần quá hạn phần lớn là 0). Kiểm định trung bình kiểu t-test truyền thống dễ bị kéo lệch bởi ngoại lai, nên ta dùng các phép đo dựa trên thứ hạng (rank) không phụ thuộc phân phối chuẩn.",
  realExample:
    "Với ExternalRiskEstimate trên Train: trung vị khách tốt là 78, trung vị khách vỡ nợ là 67. Phép đo Rank-Biserial r = -0.5411 và KS 2 mẫu = 0.4184. Sau hiệu chỉnh BH-FDR, p của Mann-Whitney là 1.52 × 10⁻²⁷⁰ và p của KS là 1.01 × 10⁻²²⁰.",
  definition:
    "Mann-Whitney U đếm số cặp (Bad, Good) mà giá trị Bad vượt qua Good, mỗi cặp bằng nhau tính nửa điểm. Rank-Biserial r chuẩn hóa U về [-1, 1]; KS 2 mẫu đo khoảng cách cực đại giữa hai hàm phân phối tích lũy; BH-FDR kiểm soát tỷ lệ phát hiện sai khi test 22 biến; VIF đo đa cộng tuyến; DeLong so sánh AUC hai mô hình trên cùng tập dữ liệu.",
  formulaLatex: String.raw`r_{\text{rb}} = \frac{2U}{n_1 n_0} - 1 \in [-1, 1], \qquad \mathrm{KS} = \max_x |F_1(x) - F_0(x)|, \qquad \mathrm{VIF}_j = \frac{1}{1 - R_j^2}`,
  symbols: [
    { sym: "U", desc: "Thống kê Mann-Whitney U tổng hạng của nhóm Bad trừ n1(n1+1)/2." },
    { sym: String.raw`r_{\text{rb}}`, desc: "Effect size: âm nghĩa là Bad có giá trị nhỏ hơn Good (như ExternalRiskEstimate)." },
    { sym: String.raw`\mathrm{KS}`, desc: "Độ tách tối đa giữa phân phối tích lũy Good và Bad." },
    { sym: String.raw`R_j^2`, desc: "Hệ số xác định khi hồi quy biến j theo toàn bộ các biến còn lại." },
  ],
  manualCalc: [
    "Giả sử có 3 Good = [80, 85, 90] và 3 Bad = [55, 65, 82].",
    "Đếm cặp (Bad > Good): 55 thắng 0; 65 thắng 0; 82 thắng 1 (hơn 80) → U = 1.",
    "Tổng cặp = 3 × 3 = 9 → Rank-Biserial r = (2×1)/9 - 1 = -0.778 (Bad thấp hơn Good rõ rệt).",
    "Nếu muốn tính VIF: hồi quy biến j lên các biến khác được R² = 0.7673 → VIF = 1 / (1 - 0.7673) = 4.297.",
  ],
  simulationRef: "Thử thay đổi các giá trị mẫu nhỏ (Toy) bên dưới để xem Mean, Median, SD, Mann-Whitney U và Rank-Biserial cập nhật ngay lập tức.",
  codePath: "src/credit_scorecard/statistics.py",
  codeStart: 24,
  codeEnd: 101,
  helocResult:
    "Cả 22 biến đều có p_fdr < 0.05 trên Train; dẫn đầu là ExternalRiskEstimate (r=-0.5411, KS=0.4184) và NetFractionRevolvingBurden (r=+0.4169, KS=0.3261). Max VIF trên 13 biến Scorecard = 4.297 (< 5).",
  businessMeaning:
    "Độ lớn mẫu n=6,000 khiến p-value rất dễ nhỏ (<0.05) ngay cả khi khác biệt yếu; do đó nhà khoa học dữ liệu ngân hàng luôn phải nhìn Effect Size (r, KS) chứ không chỉ nhìn p-value.",
  commonPitfalls: [
    "Nhầm lẫn p-value nhỏ nghĩa là biến dự báo mạnh (thực ra p nhỏ có thể chỉ do cỡ mẫu lớn).",
    "Không hiệu chỉnh đa kiểm định (BH-FDR) khi sàng lọc hàng chục biến cùng lúc.",
  ],
  quiz: {
    question: "Nếu một biến có p-value = 0.0001 trên n = 100,000 nhưng Rank-Biserial r = 0.02, bạn kết luận thế nào?",
    options: [
      "Biến này cực kỳ quan trọng vì p < 0.001",
      "Có ý nghĩa thống kê do mẫu quá lớn, nhưng sức mạnh phân tách thực tế (effect size) rất yếu",
      "Phải bỏ kiểm định Mann-Whitney U và dùng t-test",
      "Biến này bị đa cộng tuyến VIF > 10",
    ],
    correctIndex: 1,
    explanation: "Cỡ mẫu lớn thổi phồng ý nghĩa thống kê (p-value), trong khi Rank-Biserial r = 0.02 phản ánh sự tách biệt thực tế gần như bằng 0.",
  },
};

function computeToyStats(goodStr: string, badStr: string) {
  const parse = (s: string) => s.split(",").map((x) => x.trim() ? Number(x) : NaN);
  const g = parse(goodStr);
  const b = parse(badStr);
  if ([g, b].some((arr) => arr.length < 2 || arr.length > 100 || !arr.every(Number.isFinite))) return null;
  const mean = (arr: number[]) => (arr.length ? arr.reduce((a, c) => a + c, 0) / arr.length : 0);
  const median = (arr: number[]) => {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, c) => a - c);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  };
  const sd = (arr: number[]) => {
    if (arr.length < 2) return 0;
    const m = mean(arr);
    return Math.sqrt(arr.reduce((acc, v) => acc + (v - m) ** 2, 0) / (arr.length - 1));
  };

  let wins = 0;
  let ties = 0;
  for (const bv of b) {
    for (const gv of g) {
      if (bv > gv) wins++;
      else if (bv === gv) ties++;
    }
  }
  const u = wins + 0.5 * ties;
  const denom = g.length * b.length;
  const rRb = (2 * u) / denom - 1;

  // Empirical CDF KS
  const pts = Array.from(new Set([...g, ...b])).sort((a, c) => a - c);
  let maxKs = 0;
  for (const x of pts) {
    const fg = g.filter((v) => v <= x).length / Math.max(g.length, 1);
    const fb = b.filter((v) => v <= x).length / Math.max(b.length, 1);
    maxKs = Math.max(maxKs, Math.abs(fb - fg));
  }

  return {
    g,
    b,
    meanG: mean(g),
    meanB: mean(b),
    medG: median(g),
    medB: median(b),
    sdG: sd(g),
    sdB: sd(b),
    wins, ties, denom, u,
    rRb,
    ks: maxKs,
  };
}

export default function Ch04MathStats({ dark }: { dark: boolean }) {
  const [overview, setOverview] = useState<OverviewBundle | null>(null);
  const [modeling, setModeling] = useState<ModelingBundle | null>(null);
  const [goodInput, setGoodInput] = useState("74, 78, 81, 85, 89");
  const [badInput, setBadInput] = useState("52, 59, 64, 68, 76");
  const [bootSamples, setBootSamples] = useState<number[]>([]);
  const [lastBootDraw, setLastBootDraw] = useState<{ good: number[]; bad: number[]; diff: number } | null>(null);

  useEffect(() => {
    fetchOverviewBundle().then(setOverview);
    fetchModelingBundle().then(setModeling);
  }, []);

  const toy = useMemo(() => computeToyStats(goodInput, badInput), [goodInput, badInput]);

  const resetBootstrap = () => {
    setBootSamples([]);
    setLastBootDraw(null);
  };

  const drawBootstrap = (count: number) => {
    if (!toy) return;
    const resampleMean = (arr: number[]) => {
      const drawn: number[] = [];
      for (let i = 0; i < arr.length; i++) {
        drawn.push(arr[Math.floor(Math.random() * arr.length)]);
      }
      const m = drawn.reduce((a, c) => a + c, 0) / drawn.length;
      return { drawn, m };
    };
    const nextVals: number[] = [];
    let latest: { good: number[]; bad: number[]; diff: number } | null = null;
    for (let k = 0; k < count; k++) {
      const rg = resampleMean(toy.g);
      const rb = resampleMean(toy.b);
      const diff = rg.m - rb.m;
      nextVals.push(diff);
      latest = { good: rg.drawn, bad: rb.drawn, diff };
    }
    setLastBootDraw(latest);
    setBootSamples((prev) => [...prev, ...nextVals].slice(-1000));
  };

  const bootSummary = useMemo(() => {
    if (bootSamples.length === 0) return null;
    const sorted = [...bootSamples].sort((a, b) => a - b);
    const lo = quantileSorted(sorted, 0.025)!;
    const hi = quantileSorted(sorted, 0.975)!;
    const avg = sorted.reduce((a, c) => a + c, 0) / sorted.length;
    return { lo, hi, avg, n: sorted.length, sorted };
  }, [bootSamples]);

  return (
    <div className="space-y-12">
      <ChapterLearningHeader
        chapterId="ch04"
        objective="Phân biệt 10 thước đo toán học & thống kê cốt lõi (Mean, Median, SD, Mann-Whitney U, Rank-Biserial, KS, BH-FDR, Bootstrap, VIF, DeLong) và câu hỏi nghiệp vụ mỗi chỉ số trả lời."
        dataSourceNote="Phòng tính tay và Bootstrap phía trên dùng mẫu nhỏ chỉnh sửa trực tiếp (toy_demo); bảng kiểm định 22 biến BH-FDR và VIF 13 biến phía dưới là kết quả thực nghiệm trên Train (n = 6,000)."
        source="real_experiment"
        firstSectionId="ch04-metrics-map"
        sections={[
          { id: "ch04-metrics-map", label: "10 thước đo & câu hỏi" },
          { id: "ch04-toy-calc", label: "Tính tay & Bootstrap" },
          { id: "ch04-real-ht", label: "BH-FDR & VIF (Train)" },
        ]}
      />

      <SectionCard
        id="ch04-metrics-map"
        title="Bản đồ 10 Thước đo Thống kê & Câu hỏi Nghiệp vụ Ngân hàng Tương ứng"
        subtitle="Mỗi thước đo ra đời để trả lời đúng một câu hỏi kiểm định — không dùng p-value đơn độc thay cho Effect Size"
        source="real_experiment"
      >
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          {TEN_STAT_METRICS.map((m) => (
            <div key={m.name} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-3 space-y-1">
              <div className="font-bold text-[#0f4c81] dark:text-sky-300">{m.name}</div>
              <div className="text-[10.5px] font-mono text-slate-500">{m.role}</div>
              <p className="text-[11.5px] text-slate-700 dark:text-slate-200 leading-relaxed">{m.q}</p>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        id="ch04-toy-calc"
        title="Phòng Tính tay Toán & Thống kê trên Dữ liệu Nhỏ (Toy)"
        subtitle="Chỉnh sửa danh sách điểm của nhóm Good và Bad để kiểm tra Mean, Median, SD, Mann-Whitney U, Rank-Biserial và KS"
        source="toy_demo"
      >
        <div className="grid gap-4 sm:grid-cols-2 mb-4">
          <label className="block text-xs">
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">Mẫu Good (Y=0, cách nhau dấu phẩy):</span>
            <input
              type="text"
              value={goodInput}
              onChange={(e) => { setGoodInput(e.target.value); resetBootstrap(); }}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono text-xs"
            />
          </label>
          <label className="block text-xs">
            <span className="font-semibold text-rose-700 dark:text-rose-400">Mẫu Bad (Y=1, cách nhau dấu phẩy):</span>
            <input
              type="text"
              value={badInput}
              onChange={(e) => { setBadInput(e.target.value); resetBootstrap(); }}
              className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono text-xs"
            />
          </label>
        </div>

        {!toy ? (
          <p className="text-sm text-rose-700 dark:text-rose-300" role="alert">
            Nhập từ 2 đến 100 số cho mỗi nhóm, ngăn cách bằng dấu phẩy. Không để trống giữa hai dấu phẩy.
          </p>
        ) : <>
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3">
          <KpiTile label="Mean G / B" value={`${toy.meanG.toFixed(1)} / ${toy.meanB.toFixed(1)}`} />
          <KpiTile label="Median G / B" value={`${toy.medG.toFixed(1)} / ${toy.medB.toFixed(1)}`} />
          <KpiTile label="StdDev G / B" value={`${toy.sdG.toFixed(1)} / ${toy.sdB.toFixed(1)}`} />
          <KpiTile label="Mann-Whitney U" value={toy.u.toFixed(1)} tone="accent" />
          <KpiTile label="Rank-Biserial r" value={toy.rRb.toFixed(4)} tone="accent" />
          <KpiTile label="2-Sample KS" value={toy.ks.toFixed(4)} tone="accent" />
        </div>

        <div className="mt-3 space-y-2 rounded-lg bg-slate-100 p-4 text-sm dark:bg-slate-800" aria-live="polite">
          <strong>So từng điểm Bad với từng điểm Good · {toy.b.length} × {toy.g.length} = {toy.denom} cặp</strong>
          <div className="flex h-3 overflow-hidden rounded-full" aria-hidden="true">
            <div className="bg-sky-500" style={{ width: 100 * toy.wins / toy.denom + "%" }} />
            <div className="bg-amber-500" style={{ width: 100 * toy.ties / toy.denom + "%" }} />
            <div className="flex-1 bg-slate-400" />
          </div>
          <div className="flex flex-wrap gap-4">
            <span className="border-l-4 border-sky-500 pl-2">Bad cao hơn · {toy.wins}</span>
            <span className="border-l-4 border-amber-500 pl-2">Bằng nhau · {toy.ties}</span>
            <span className="border-l-4 border-slate-400 pl-2">Bad thấp hơn · {toy.denom - toy.wins - toy.ties}</span>
          </div>
          <p>U = {toy.wins} + ½ × {toy.ties} = {toy.u} → r = 2 × {toy.u} / {toy.denom} − 1 ≈ <strong>{toy.rRb.toFixed(4)}</strong></p>
        </div>
        </>}

        {/* Interactive Bootstrap Resampling Simulator */}
        <div className="mt-5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Phòng Mô phỏng Bootstrap lấy mẫu có hoàn lại (Mean Good − Mean Bad)
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rút từng điểm rồi trả lại vào nhóm gốc. Một điểm có thể xuất hiện nhiều lần.
                Mỗi lượt giữ nguyên cỡ hai nhóm và cho một hiệu trung bình. Sửa dữ liệu sẽ xóa các lượt cũ.
                Biểu đồ dùng tối đa 1.000 lượt gần nhất.
              </p>
              {toy && <p className="mt-2 text-sm font-semibold">
                Mẫu gốc · {toy.meanG.toFixed(2)} − {toy.meanB.toFixed(2)} ≈ {(toy.meanG - toy.meanB).toFixed(2)} điểm
              </p>}
              <p className="mt-1 text-xs">
                Thử rút một lượt, rồi thêm 200 lượt để ước tính khoảng tin cậy 95% từ các phân vị 2,5% và 97,5%.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                disabled={!toy}
                onClick={() => drawBootstrap(1)}
                className="rounded-lg bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950 px-3 py-1.5 font-semibold"
              >
                +1 mẫu Bootstrap
              </button>
              <button
                type="button"
                disabled={!toy}
                onClick={() => drawBootstrap(200)}
                className="rounded-lg border border-[#0f4c81] dark:border-sky-400 text-[#0f4c81] dark:text-sky-300 bg-white dark:bg-slate-950 px-3 py-1.5 font-semibold"
              >
                +200 mẫu nhanh
              </button>
              <button
                type="button"
                onClick={resetBootstrap}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
              >
                Xóa
              </button>
            </div>
          </div>

          {lastBootDraw && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 text-xs font-mono space-y-1">
              <div>
                <span className="text-emerald-700 dark:text-emerald-400">Mẫu Good rút lại:</span> [{lastBootDraw.good.join(", ")}]
              </div>
              <div>
                <span className="text-rose-700 dark:text-rose-400">Mẫu Bad rút lại:</span> [{lastBootDraw.bad.join(", ")}]
              </div>
              <div className="font-bold text-[#0f4c81] dark:text-sky-300">
                → Hiệu Mean(Good) − Mean(Bad) của lượt này = {lastBootDraw.diff.toFixed(2)} điểm
              </div>
            </div>
          )}

          {bootSummary && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-3 text-xs font-mono">
                <span className="rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 px-2.5 py-1">
                  Số lượt B = <strong>{bootSummary.n}</strong>
                </span>
                {bootSummary.n >= 200 && <span className="rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 px-2.5 py-1 text-emerald-800 dark:text-emerald-300">
                  95% CI: <strong>[{bootSummary.lo.toFixed(2)}, {bootSummary.hi.toFixed(2)}]</strong>
                </span>}
                <span className="rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 px-2.5 py-1">
                  Trung bình Bootstrap: <strong>{bootSummary.avg.toFixed(2)}</strong>
                </span>
              </div>
              <PlotlyChart
                dark={dark}
                height={210}
                data={[
                  {
                    type: "histogram",
                    x: bootSummary.sorted,
                    nbinsx: 24,
                    marker: { color: "#0f4c81", opacity: 0.8 },
                    name: "Bootstrap Replicates",
                  },
                ]}
                layout={{
                  title: `Phân phối Bootstrap (B = ${bootSummary.n})`,
                  xaxis: { title: "Mean(Good) − Mean(Bad)" },
                  yaxis: { title: "Tần suất" },
                  shapes: bootSummary.n < 200 ? [] : [
                    { type: "line", x0: bootSummary.lo, x1: bootSummary.lo, y0: 0, y1: 1, yref: "paper", line: { color: "#10b981", width: 2, dash: "dash" } },
                    { type: "line", x0: bootSummary.hi, x1: bootSummary.hi, y0: 0, y1: 1, yref: "paper", line: { color: "#10b981", width: 2, dash: "dash" } },
                  ],
                }}
                guide={{
                  howToRead: `Trục ngang là hiệu số Mean(Good) − Mean(Bad) đo được qua từng lần bốc mẫu lặp lại có hoàn lại; trục dọc là số lần xuất hiện (tần suất). Hai vạch đứt màu xanh lá đánh dấu phân vị 2.5% và 97.5% (khoảng tin cậy 95% CI).`,
                  whatToLookFor: `Kiểm tra xem khoảng nằm giữa hai vạch đứt xanh lá có chứa số 0 hay không và độ rộng của hình chuông có hẹp hay loe rộng.`,
                  takeaway: `Nếu toàn bộ khoảng tin cậy 95% nằm hẳn một phía so với 0 (không chứa 0), sự chênh lệch giữa nhóm Good và Bad có ý nghĩa thống kê ổn định chứ không phải do ăn may khi lấy mẫu.`,
                }}
              />
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard id="ch04-pedagogy" title="Chuỗi giảng 12 bước: Thống kê Suy luận & Đa cộng tuyến" source="real_experiment">
        <LessonFlow spec={LESSON_SPEC} dark={dark} />
      </SectionCard>

      <SectionCard id="ch04-real-ht" title="Kết quả Kiểm định Giả thuyết (Train) & VIF 13 Biến Champion" source="real_experiment">
        {overview && modeling ? (
          <div className="space-y-6">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Mann-Whitney U + Rank-Biserial + 2-Sample KS (BH-FDR Corrected, Train n=6,000)
              </h4>
              <DataTable rows={overview.hypothesis_tests} maxRows={22} />
            </div>

            <div className="space-y-6">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                  Kiểm định Đa cộng tuyến VIF (OLS Auxiliary vs Statsmodels)
                </h4>
                <DataTable rows={modeling.diagnostics.vif} />
              </div>
              <PlotlyChart
                dark={dark}
                height={370}
                data={[
                  {
                    type: "bar",
                    orientation: "h",
                    x: [...modeling.diagnostics.vif].reverse().map((v) => v.vif),
                    y: [...modeling.diagnostics.vif].reverse().map((v) => v.feature),
                    marker: { color: "#3b82f6" },
                    name: "VIF",
                  },
                ]}
                layout={{
                  title: "VIF trên 13 Biến WoE (Mốc tham khảo 5)",
                  yaxis: { automargin: true },
                  margin: { l: 230, r: 24, t: 48, b: 40 },
                  shapes: [{ type: "line", x0: 5, x1: 5, y0: -0.5, y1: 12.5, line: { color: "#ef4444", dash: "dash" } }],
                }}
                guide={{
                  howToRead: `Mỗi thanh ngang là chỉ số phóng đại phương sai VIF = 1 / (1 − R²) của một biến WoE khi dự đoán nó từ 12 biến còn lại. Vạch đứt đỏ ở mức VIF = 5 là ngưỡng cảnh báo đa cộng tuyến phổ biến.`,
                  whatToLookFor: `So sánh độ dài từng thanh xanh với đường đứt đỏ tại x = 5. Thanh dài nhất (ExternalRiskEstimate ≈ 4.30) vẫn nằm bên trái đường đỏ.`,
                  takeaway: `Cả 13 biến Champion đều có VIF < 5, chứng tỏ không biến nào bị "bóng đè" bởi tổ hợp các biến khác — giúp trọng số hồi quy Logistic ổn định và dễ giải thích.`,
                }}
              />
            </div>
          </div>
        ) : (
          <div className="text-xs font-mono text-slate-500">Đang tải bảng kiểm định thống kê...</div>
        )}
      </SectionCard>

      <ChapterSummaryCard
        takeaways={[
          "Trên dữ liệu tài chính lệch mạnh, ưu tiên Median, Mann-Whitney U, Rank-Biserial r và 2-Sample KS thay vì chỉ nhìn Mean/t-test.",
          "Khi kiểm định 22 biến cùng lúc, BH-FDR kiểm soát tỷ lệ phát hiện sai; với 13 biến Champion, max VIF = 4.297 (< 5) xác nhận không bị đa cộng tuyến nghiêm trọng.",
          "Bootstrap (B=2,000) đo độ bất định thống kê của chỉ số mà không cần giả định phân phối chuẩn.",
        ]}
        whereValuesComeFrom="Bảng kiểm định 22 biến và VIF 13 biến tính trực tiếp từ src/credit_scorecard/statistics.py trên Train (n=6,000)."
        selfCalcHint="Thử sửa dãy số Good/Bad ở phòng tính tay Toy, rồi bấm +200 mẫu Bootstrap để tự quan sát khoảng tin cậy 95% co giãn theo độ phân tán."
        teachBack="Dữ liệu tài chính thường lệch mạnh và có nhiều giá trị ngoại lai nên không nên chỉ nhìn trung bình cộng hay t-test. Ở repo này, ta dùng Mann–Whitney U và KS 2 mẫu để kiểm định xem phân phối Good và Bad có thật sự tách biệt không, dùng BH-FDR để tránh ăn may khi kiểm định cùng lúc 22 biến, dùng Bootstrap (2,000 lượt) đo khoảng tin cậy không cần giả định phân phối chuẩn, và kiểm tra VIF < 5 (max = 4.30) để đảm bảo 13 biến không trùng lặp thông tin."
        codeRefs={[
          { path: "src/credit_scorecard/statistics.py:L24-L87", role: "univariate_hypothesis_tests(): Mann–Whitney U, Rank-Biserial r, KS 2 mẫu và BH-FDR" },
          { path: "src/credit_scorecard/statistics.py:L89-L101", role: "compute_vif_table(): tính VIF 13 biến WoE đối chiếu với OLS tự viết" },
          { path: "src/credit_scorecard/math_reference.py:L295-L321", role: "vif_reference(): công thức OLS phụ trợ 1/(1−R²) không phụ thuộc statsmodels" },
          { path: "src/credit_scorecard/statistics.py:L176-L231", role: "bootstrap_metric_cis(): Bootstrap B=2,000 tạo khoảng tin cậy 95% cho AUC, Gini, KS, Brier" },
        ]}
        nextStep="Chương 05: Phân giỏ (Binning) 2 giai đoạn — Cây Quyết định tìm nhát cắt tối ưu (Gini Gain) và CP-SAT gộp giỏ đơn điệu."
      />
    </div>
  );
}
