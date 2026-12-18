import { useEffect, useMemo, useState } from "react";
import { Play, Pause, RotateCcw, Sparkles } from "lucide-react";
import { DataSourceBadge } from "../Common/DataSourceBadge";
import { KaTeXFormula } from "../Math/KaTeXFormula";
import { ChartReadingGuide } from "../Charts/ChartReadingGuide";

interface SampleCustomer {
  id: string;
  x: number;
  bad: 0 | 1;
}

const SAMPLE_CUSTOMERS: SampleCustomer[] = [
  { id: "K01", x: 52, bad: 1 },
  { id: "K02", x: 55, bad: 1 },
  { id: "K03", x: 58, bad: 1 },
  { id: "K04", x: 60, bad: 1 },
  { id: "K05", x: 63, bad: 0 },
  { id: "K06", x: 65, bad: 1 },
  { id: "K07", x: 67, bad: 1 },
  { id: "K08", x: 69, bad: 0 },
  { id: "K09", x: 71, bad: 1 },
  { id: "K10", x: 73, bad: 0 },
  { id: "K11", x: 75, bad: 0 },
  { id: "K12", x: 78, bad: 1 },
  { id: "K13", x: 80, bad: 0 },
  { id: "K14", x: 83, bad: 0 },
  { id: "K15", x: 86, bad: 0 },
  { id: "K16", x: 90, bad: 0 },
];

function gini(p: number) {
  return 2 * p * (1 - p);
}

function entropy(p: number) {
  if (p <= 0 || p >= 1) return 0;
  return -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p));
}

export function DistributionSplitSandbox() {
  const [customers, setCustomers] = useState<SampleCustomer[]>(SAMPLE_CUSTOMERS);
  const [cut, setCut] = useState<number>(68);
  const [scanning, setScanning] = useState<boolean>(false);

  const sortedX = useMemo(() => [...new Set(customers.map((c) => c.x))].sort((a, b) => a - b), [customers]);
  const midpoints = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i < sortedX.length - 1; i++) {
      out.push(Number(((sortedX[i] + sortedX[i + 1]) / 2).toFixed(1)));
    }
    return out;
  }, [sortedX]);

  const evalCut = (t: number) => {
    const left = customers.filter((c) => c.x <= t);
    const right = customers.filter((c) => c.x > t);
    const n = customers.length;
    const totalBad = customers.filter((c) => c.bad === 1).length;
    const pParent = totalBad / n;
    const gParent = gini(pParent);
    const hParent = entropy(pParent);

    const nL = left.length;
    const bL = left.filter((c) => c.bad === 1).length;
    const pL = nL > 0 ? bL / nL : 0;
    const gL = gini(pL);
    const hL = entropy(pL);

    const nR = right.length;
    const bR = right.filter((c) => c.bad === 1).length;
    const pR = nR > 0 ? bR / nR : 0;
    const gR = gini(pR);
    const hR = entropy(pR);

    const wGini = (nL / n) * gL + (nR / n) * gR;
    const wEnt = (nL / n) * hL + (nR / n) * hR;
    return {
      left,
      right,
      n,
      nL,
      bL,
      gLeftCount: nL - bL,
      pL,
      gL,
      hL,
      nR,
      bR,
      gRightCount: nR - bR,
      pR,
      gR,
      hR,
      pParent,
      gParent,
      hParent,
      wGini,
      wEnt,
      giniGain: gParent - wGini,
      infoGain: hParent - wEnt,
    };
  };

  const current = useMemo(() => evalCut(cut), [customers, cut]);

  const bestCandidate = useMemo(() => {
    let best = { t: midpoints[0] ?? 68, gain: -1 };
    for (const m of midpoints) {
      const r = evalCut(m);
      if (r.nL >= 2 && r.nR >= 2 && r.giniGain > best.gain) {
        best = { t: m, gain: r.giniGain };
      }
    }
    return best;
  }, [midpoints, customers]);

  useEffect(() => {
    if (!scanning) return;
    let idx = Math.max(0, midpoints.findIndex((m) => m >= cut));
    const timer = window.setInterval(() => {
      idx += 1;
      if (idx >= midpoints.length) {
        setCut(bestCandidate.t);
        setScanning(false);
        return;
      }
      setCut(midpoints[idx]);
    }, 450);
    return () => window.clearInterval(timer);
  }, [scanning, midpoints, bestCandidate.t]);

  const minX = 48;
  const maxX = 94;
  const xToPct = (x: number) => ((x - minX) / (maxX - minX)) * 100;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <DataSourceBadge source="toy_demo" />
          <span className="text-xs text-slate-600 dark:text-slate-300">
            Kéo thanh cắt màu xanh hoặc bấm vào từng chấm khách hàng để đổi <strong>Good ↔ Bad</strong> và xem Gini Gain / Info Gain đổi tức thì
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScanning((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c81] dark:bg-sky-500 text-white dark:text-slate-950 px-3 py-1.5 text-xs font-semibold"
          >
            {scanning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {scanning ? "Dừng quét" : "Quét tự động tìm điểm cắt tối ưu"}
          </button>
          <button
            type="button"
            onClick={() => {
              setScanning(false);
              setCut(bestCandidate.t);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Tối ưu: t = {bestCandidate.t}
          </button>
          <button
            type="button"
            onClick={() => {
              setScanning(false);
              setCustomers(SAMPLE_CUSTOMERS);
              setCut(68);
            }}
            aria-label="Khôi phục sandbox cắt"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Number Line with Customer Dots + Draggable Split Line */}
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-rose-700 dark:text-rose-400">
            ← Nhánh Trái (Điểm ≤ {cut}): {current.nL} hồ sơ ({current.bL} Bad · {current.gLeftCount} Good)
          </span>
          <span className="font-mono font-bold text-[#0f4c81] dark:text-sky-300">
            Ngưỡng cắt t = {cut} {Math.abs(cut - bestCandidate.t) < 0.05 ? "★ TỐI ƯU" : ""}
          </span>
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
            Nhánh Phải (Điểm &gt; {cut}): {current.nR} hồ sơ ({current.bR} Bad · {current.gRightCount} Good) →
          </span>
        </div>

        <div className="relative h-28 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 overflow-hidden select-none">
          {/* Left and Right shaded zones */}
          <div
            className="absolute inset-y-0 left-0 bg-rose-500/8 dark:bg-rose-500/12 transition-[width] duration-150"
            style={{ width: `${xToPct(cut)}%` }}
          />
          <div
            className="absolute inset-y-0 right-0 bg-emerald-500/8 dark:bg-emerald-500/12 transition-[width] duration-150"
            style={{ width: `${100 - xToPct(cut)}%` }}
          />
          {/* Cut Line */}
          <div
            className="absolute inset-y-0 w-0.5 bg-[#0f4c81] dark:bg-sky-400 transition-[left] duration-150 z-10"
            style={{ left: `${xToPct(cut)}%` }}
          >
            <span className="absolute top-1 -translate-x-1/2 rounded bg-[#0f4c81] dark:bg-sky-400 text-white dark:text-slate-950 px-1.5 py-0.5 font-mono text-[10px] font-bold">
              {cut}
            </span>
          </div>

          {/* Customer Points */}
          {customers.map((c, idx) => {
            const leftPct = xToPct(c.x);
            const rowTop = c.bad === 1 ? 34 : 68;
            return (
              <button
                key={c.id}
                type="button"
                title={`${c.id}: Điểm = ${c.x}, Nhãn = ${c.bad === 1 ? "Bad" : "Good"} (nhấn để đổi)`}
                onClick={() =>
                  setCustomers((prev) =>
                    prev.map((p, i) => (i === idx ? { ...p, bad: p.bad === 1 ? 0 : 1 } : p))
                  )
                }
                style={{ left: `${leftPct}%`, top: `${rowTop}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 h-6 w-6 rounded-full border-2 font-mono text-[9px] font-bold flex items-center justify-center shadow-xs transition hover:scale-115 ${
                  c.bad === 1
                    ? "bg-rose-600 border-white dark:border-slate-900 text-white"
                    : "bg-emerald-600 border-white dark:border-slate-900 text-white"
                }`}
              >
                {c.bad === 1 ? "✕" : "✓"}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-slate-500">50</span>
          <input
            type="range"
            aria-label="Kéo đường cắt ngưỡng"
            min={53}
            max={88}
            step={0.5}
            value={cut}
            onChange={(e) => {
              setScanning(false);
              setCut(Number(e.target.value));
            }}
            className="flex-1"
          />
          <span className="text-xs font-mono text-slate-500">90</span>
        </div>

        {/* Live Gini & Entropy Gain Cards */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/60 dark:bg-slate-900/40">
            <div className="text-slate-500">Gini Nhánh Trái (≤ {cut})</div>
            <div className="font-mono text-base font-bold mt-0.5">{current.gL.toFixed(4)}</div>
            <div className="text-[11px] font-mono text-rose-700 dark:text-rose-400">
              Bad Rate = {(current.pL * 100).toFixed(1)}%
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/60 dark:bg-slate-900/40">
            <div className="text-slate-500">Gini Nhánh Phải (&gt; {cut})</div>
            <div className="font-mono text-base font-bold mt-0.5">{current.gR.toFixed(4)}</div>
            <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
              Bad Rate = {(current.pR * 100).toFixed(1)}%
            </div>
          </div>
          <div className="rounded-lg border border-[#0f4c81]/30 dark:border-sky-500/30 p-3 bg-sky-50/50 dark:bg-sky-950/30">
            <div className="text-[#0f4c81] dark:text-sky-300 font-semibold">Gini Gain (ΔG)</div>
            <div className="font-mono text-base font-bold text-[#0f4c81] dark:text-sky-300 mt-0.5">
              +{current.giniGain.toFixed(4)}
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              Đỉnh tối ưu: +{bestCandidate.gain.toFixed(4)} tại t={bestCandidate.t}
            </div>
          </div>
          <div className="rounded-lg border border-amber-300/60 dark:border-amber-800/60 p-3 bg-amber-50/50 dark:bg-amber-950/30">
            <div className="text-amber-800 dark:text-amber-300 font-semibold">Information Gain (ΔH)</div>
            <div className="font-mono text-base font-bold text-amber-800 dark:text-amber-300 mt-0.5">
              +{current.infoGain.toFixed(4)} bit
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              Entropy cha {current.hParent.toFixed(3)} → {current.wEnt.toFixed(3)}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg bg-slate-50/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 px-3 py-2">
          <KaTeXFormula
            block
            latex={String.raw`\Delta G(${cut}) = G_{\text{cha}} - \left(\frac{${current.nL}}{${current.n}} G_L + \frac{${current.nR}}{${current.n}} G_R\right) = ${current.gParent.toFixed(4)} - \left(${(current.nL / current.n).toFixed(3)}\cdot ${current.gL.toFixed(4)} + ${(current.nR / current.n).toFixed(3)}\cdot ${current.gR.toFixed(4)}\right) = \mathbf{${current.giniGain.toFixed(4)}}`}
          />
        </div>

        <ChartReadingGuide
          guide={{
            howToRead: `Mỗi hình tròn là một khách hàng mẫu đặt theo điểm số trên trục ngang (50 → 90): vòng đỏ (✕) ở hàng trên là khách vỡ nợ (Bad), vòng xanh (✓) ở hàng dưới là khách trả tốt (Good). Vạch dọc xanh dương là đường cắt bạn đang kéo.`,
            whatToLookFor: `Kéo đường cắt qua lại để tìm vị trí sao cho bên trái đường cắt chứa nhiều chấm đỏ nhất và bên phải chứa nhiều chấm xanh nhất — lúc đó ô Gini Gain (ΔG) đạt đỉnh cao nhất.`,
            takeaway: `Bạn có thể bấm trực tiếp vào bất kỳ chấm tròn nào để đổi nhãn Good ↔ Bad rồi bấm "Tự quét ngưỡng tối ưu" để xem máy tính tự tìm lại đường cắt sạch nhất ra sao.`,
          }}
        />
      </div>
    </div>
  );
}
