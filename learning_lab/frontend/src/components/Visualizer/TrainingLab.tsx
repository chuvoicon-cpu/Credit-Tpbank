import { useState } from "react";
import { KaTeXFormula } from "../Math/KaTeXFormula";

interface Example {
  index: number; x: number[]; y: number; logit: number; pd: number; loss: number;
}
export interface NewtonUpdate {
  samples: Example[];
  beta: number[];
  gradient: number[];
  hessian: number[][];
  delta: number[];
}

const signed = (v: number) => (v < 0 ? "−" : "+") + Math.abs(v).toFixed(4);
const pct = (v: number) => (100*v).toFixed(2)+"%";
const panel = "rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4";
const accent = "text-[#0f4c81] dark:text-sky-300";

function SampleButtons({ labels, active, select }: {labels:number[]; active:number; select:(i:number)=>void}) {
  return <div role="group" aria-label="Theo dõi mẫu huấn luyện" className="flex flex-wrap gap-1.5">
    {labels.map((y,i)=><button key={i} aria-pressed={active===i} onClick={()=>select(i)}
      className="rounded-md px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:border-sky-500 aria-pressed:bg-[#0f4c81] aria-pressed:text-white">
      Mẫu {i+1} · {y?"Bad":"Good"}
    </button>)}
  </div>;
}

function SigmoidGraph({z,p}:{z:number;p:number}) {
  const limit=Math.max(5,Math.ceil(Math.abs(z)));
  const x=(v:number)=>30+270*(v+limit)/(2*limit);
  const y=(v:number)=>126-108*v;
  const line=Array.from({length:121},(_,i)=>{
    const v=(i/60-1)*limit;
    return x(v)+","+y(1/(1+Math.exp(-v)));
  }).join(" ");
  return <svg className="w-full max-h-48" viewBox="0 0 320 154" role="img" aria-label={"Đường sigmoid tại z = "+z.toFixed(4)+" cho PD "+pct(p)}>
    {[0,.5,1].map(v=><g key={v}>
      <text x="22" y={y(v)+4} textAnchor="end" fontSize="11" fill="currentColor">{v}</text>
      <line x1="30" x2="300" y1={y(v)} y2={y(v)} stroke="currentColor" opacity=".2" strokeDasharray="3 3"/>
    </g>)}
    {[-limit,0,limit].map(v=><text x={x(v)} key={v} y="143" textAnchor="middle" fontSize="11" fill="currentColor">{v}</text>)}
    <text x="315" y="144" fontSize="12" fill="currentColor">z</text>
    <polyline points={line} stroke="#0284c7" strokeWidth="2.7" fill="none"/>
    <path d={`M 30 ${y(p)} H ${x(z)} V 126`} stroke="#d97706" strokeDasharray="4 3" fill="none"/>
    <circle r="5" fill="#d97706" cx={x(z)} cy={y(p)} stroke="white" strokeWidth="1.5"/>
    <text fontSize="12" fontWeight="bold" fill="currentColor" x={x(z)+(z>0?-10:10)} textAnchor={z>0?"end":"start"} y={y(p)-7}>{pct(p)}</text>
  </svg>;
}

export function TrainingLab({update,names,n,iteration,last,real,losses}:{
  update:NewtonUpdate; names:string[]; n:number; iteration:number; last:boolean; real:boolean; losses:number[];
}) {
  const [active,setActive]=useState(0);
  const r=update.samples[active] ?? update.samples[0];
  const values=[1,...r.x];
  const residual=r.pd-r.y;
  return <div className="space-y-3 text-sm">
    <div className="flex flex-wrap justify-between items-center gap-2">
      <h3 className="text-xl font-semibold">Một lần dự đoán ở vòng {iteration}</h3>
      <SampleButtons labels={update.samples.map(x=>x.y)} active={active} select={setActive}/>
    </div>
    <div className="grid grid-cols-[1.3fr_1fr_1fr] gap-3">
      <div className={panel}>
        <b className={accent}>1 · Cộng từng đóng góp</b>
        <p className="my-2 text-xs">{real?"Hai biến WoE từ tập Train":"Hai biến mẫu đã chuẩn hóa"} · Dòng {r.index+1}/{n}</p>
        {values.map((v,j)=><div key={j} className="border-t border-slate-200 dark:border-slate-700 py-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-300 break-all">{j?names[j-1]:"Hệ số chặn"}</div>
          <div className="font-mono text-xs mt-1">{v.toFixed(3)} × ({update.beta[j].toFixed(4)}) ≈ <b>{signed(v*update.beta[j])}</b></div>
        </div>)}
        <p className="font-mono font-semibold mt-1">z ≈ {r.logit.toFixed(4)}</p>
      </div>
      <div className={panel}>
        <b className={accent}>2 · Đổi z thành xác suất</b>
        <SigmoidGraph z={r.logit} p={r.pd}/>
        <p className="text-xs font-mono">p = 1 / (1 + exp(−z))</p>
        <p className="mt-2">PD ≈ <b>{pct(r.pd)}</b></p>
      </div>
      <div className={panel}>
        <b className={accent}>3 · Đo sai số</b>
        <p className="mt-3">Nhãn {r.y?"Bad":"Good"} · y = {r.y}</p>
        <div className="my-2 text-xs">p − y ≈ <b className="font-mono">{signed(residual)}</b></div>
        <p className="mb-3 text-xs">Loss của mẫu ≈ {r.loss.toFixed(4)}<br/>{r.y?"−ln(p)":"−ln(1 − p)"}</p>
        <div className="flex items-end h-14 gap-1" aria-label="Loss trung bình theo vòng">
          {losses.map((loss,j)=><div key={j} className={"flex-1 rounded-t-sm "+(j===iteration?"bg-sky-600":j<iteration?"bg-slate-400":"invisible")}
            style={{height:100*loss/Math.max(...losses,1e-9)+"%"}} title={"Vòng "+j+" · "+loss}/>)}
        </div>
        <p className="text-xs mt-1">Loss toàn tập / {n} ≈ <b>{losses[iteration]?.toFixed(5)}</b></p>
      </div>
    </div>
    <details className={panel}>
      <summary className="cursor-pointer font-semibold">4 · {last?"Kiểm tra bước cuối":"Vì sao hệ số thay đổi ở vòng tiếp theo?"}</summary>
      <p className="mt-2">Mỗi hồ sơ góp (p − y) × x vào độ dốc. Độ cong dùng trọng số p(1 − p) ≈ {(r.pd*(1-r.pd)).toFixed(4)} cho hồ sơ đang xem. Cộng trên {n} hồ sơ và thêm phần phạt L2 nếu có.</p>
      <p className="my-2">Giải hệ H × Δ = g, sau đó lấy hệ số hiện tại trừ Δ. H là ma trận độ cong, g là độ dốc của hàm mất mát.</p>
      <table className="w-full text-right text-xs tabular-nums">
        <thead><tr>{["Hệ số","Mẫu này góp vào g","Tổng g","H theo hàng","Δ","β − Δ"].map(t=><th key={t}>{t}</th>)}</tr></thead>
        <tbody>{values.map((v,j)=><tr className="border-t border-slate-200 dark:border-slate-700" key={j}>
          <td className="py-2">β{j} = {update.beta[j].toFixed(4)}</td><td>{signed(residual*v)}</td><td>{signed(update.gradient[j])}</td>
          <td>[{update.hessian[j].map(x=>x.toFixed(2)).join(", ")}]</td><td>{signed(update.delta[j])}</td>
          <td className="font-semibold">{(update.beta[j]-update.delta[j]).toFixed(4)}</td>
        </tr>)}</tbody>
      </table>
      <p className="mt-2 text-xs">Các số hiển thị đã làm tròn. Mô phỏng tối ưu hai biến để dễ quan sát. Mô hình Champion dùng đủ 13 biến.</p>
    </details>
  </div>;
}

export function BoostingLab({
  rows,
  iteration,
  modelType = "lightgbm",
  learningRate = 0.05,
  maxDepth = 3,
  regLambda = 2.0,
}: {
  rows: Record<string, unknown>[];
  iteration: number;
  modelType?: "xgboost" | "lightgbm";
  learningRate?: number;
  maxDepth?: number;
  regLambda?: number;
}) {
  const [selected, setSelected] = useState(0);
  const r = rows[selected] ?? rows[0];
  if (typeof r?.margin !== "number") return null;
  const delta = r.tree_delta;
  const pd = Number(r.pred_pd);
  const yTrue = Number(r.y_true);
  const residual = Number(r.residual_y_minus_p);
  const gVal = pd - yTrue; // first derivative of binary log-loss w.r.t. raw margin z
  const hVal = pd * (1 - pd); // second derivative (Hessian) w.r.t. raw margin z
  const prevMargin = typeof delta === "number" ? r.margin - delta : null;
  const isXgb = modelType === "xgboost";

  return (
    <div className="space-y-4 text-sm">
      {/* 1. Full Mathematical Formulas for XGBoost & LightGBM */}
      <div className={panel + " space-y-4"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              01 · Công thức Toán học Cốt lõi: XGBoost &amp; LightGBM (Xấp xỉ Taylor bậc 2)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cả XGBoost và LightGBM đều tối ưu cùng một hàm mục tiêu có chuẩn hóa L1/L2 bằng đạo hàm bậc 1 (Gradient) và bậc 2 (Hessian), nhưng khác nhau ở cách mở rộng cây và ràng buộc lá.
            </p>
          </div>
          <span className="rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#0f4c81] dark:text-sky-300">
            Đang chạy: {isXgb ? "XGBoost" : "LightGBM"} · η={learningRate} · λ={regLambda.toFixed(1)} · depth={maxDepth}
          </span>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          {/* Block A: Objective + Gradient & Hessian */}
          <div className="min-w-0 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2">
            <div className="text-xs font-semibold text-[#0f4c81] dark:text-sky-300">
              Bước A · Hàm mục tiêu &amp; Đạo hàm bậc 1, bậc 2 (Binary Log-Loss)
            </div>
            <div className="overflow-x-auto rounded border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2">
              <KaTeXFormula
                latex={String.raw`\mathcal{L}^{(t)} = \sum_{i=1}^{n}\ell\!\left(y_i,\, F_{t-1}(x_i)+f_t(x_i)\right) + \gamma T + \frac{1}{2}\lambda\sum_{j=1}^{T}w_j^2 + \alpha\sum_{j=1}^{T}|w_j|`}
                block
              />
            </div>
            <div className="overflow-x-auto rounded border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2">
              <KaTeXFormula
                latex={String.raw`g_i = \frac{\partial \ell}{\partial z_i} = p_i - y_i, \qquad h_i = \frac{\partial^2 \ell}{\partial z_i^2} = p_i(1 - p_i)`}
                block
              />
            </div>
            <p className="text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300">
              Với mỗi lá <span className="font-mono">j</span> chứa tập hồ sơ <span className="font-mono">I_j</span>, ta gom tổng độ dốc{" "}
              <span className="font-mono font-semibold">G_j = ∑g_i</span> và tổng độ cong{" "}
              <span className="font-mono font-semibold">H_j = ∑h_i</span>. Phạt <span className="font-mono">λ</span> (reg_lambda) và{" "}
              <span className="font-mono">α</span> (reg_alpha) kìm trọng số lá không phình to; <span className="font-mono">γ</span> phạt số lượng lá <span className="font-mono">T</span>.
            </p>
          </div>

          {/* Block B: Optimal Leaf Weight + Split Gain + Update */}
          <div className="min-w-0 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2">
            <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Bước B · Trọng số Lá tối ưu (w*), Điểm cắt (Split Gain) &amp; Cập nhật
            </div>
            <div className="overflow-x-auto rounded border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2">
              <KaTeXFormula
                latex={String.raw`w_j^* = -\frac{G_j}{H_j + \lambda} \quad \Big(\text{có L1: }\; w_j^* = -\frac{\operatorname{sgn}(G_j)\max(|G_j|-\alpha,\,0)}{H_j + \lambda}\Big)`}
                block
              />
            </div>
            <div className="overflow-x-auto rounded border border-emerald-200/80 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 px-2.5 py-2">
              <KaTeXFormula
                latex={String.raw`\mathrm{Gain} = \frac{1}{2}\!\left[\frac{G_L^2}{H_L+\lambda} + \frac{G_R^2}{H_R+\lambda} - \frac{(G_L+G_R)^2}{H_L+H_R+\lambda}\right] - \gamma`}
                block
              />
            </div>
            <div className="overflow-x-auto rounded border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5">
              <KaTeXFormula
                latex={String.raw`F_t(x) = F_{t-1}(x) + \eta \cdot f_t(x), \qquad \mathrm{PD}_t(x) = \sigma\!\big(F_t(x)\big) = \frac{1}{1+e^{-F_t(x)}}`}
                block
              />
            </div>
          </div>
        </div>

        {/* XGBoost vs LightGBM Architectural & Formula Differences in this Repo */}
        <div className="grid gap-3 md:grid-cols-2 text-xs">
          <div
            className={`rounded-lg border p-3 space-y-1.5 transition ${
              isXgb
                ? "border-[#0f4c81] dark:border-sky-400 bg-sky-50/60 dark:bg-sky-950/30 ring-1 ring-[#0f4c81]/20"
                : "border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/40"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-slate-100">XGBoost (cấu hình trong repo)</span>
              <span className="font-mono text-[10px] text-slate-500">modeling.py:542–581</span>
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[11.5px] text-slate-600 dark:text-slate-300">
              <li>
                <b>Mở rộng theo tầng (depth-wise mặc định):</b> tách đồng loạt các nút ở cùng độ sâu tới <span className="font-mono">max_depth</span> (Optuna tìm trong <span className="font-mono">[2, 5]</span>).
              </li>
              <li>
                <b>Điều kiện dừng lá theo tổng Hessian:</b> yêu cầu{" "}
                <span className="font-mono font-semibold">H_j = ∑p_i(1−p_i) ≥ min_child_weight</span> (<span className="font-mono">[5, 40]</span>; phòng lab dùng <span className="font-mono">10.0</span>).
              </li>
              <li>
                <b>L1/L2 &amp; Subsample:</b> <span className="font-mono">reg_alpha</span>, <span className="font-mono">reg_lambda</span>, <span className="font-mono">subsample</span>, <span className="font-mono">colsample_bytree</span>.
              </li>
            </ul>
          </div>

          <div
            className={`rounded-lg border p-3 space-y-1.5 transition ${
              !isXgb
                ? "border-[#0f4c81] dark:border-sky-400 bg-sky-50/60 dark:bg-sky-950/30 ring-1 ring-[#0f4c81]/20"
                : "border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/40"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-slate-100">LightGBM (cấu hình trong repo)</span>
              <span className="font-mono text-[10px] text-slate-500">modeling.py:490–539</span>
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[11.5px] text-slate-600 dark:text-slate-300">
              <li>
                <b>Mở rộng theo lá tốt nhất (leaf-wise / best-first):</b> luôn tách lá có <span className="font-mono">Gain</span> lớn nhất trước, khống chế số lá bằng{" "}
                <span className="font-mono">num_leaves ∈ [7, 31]</span> và <span className="font-mono">max_depth ∈ [3, 6]</span>.
              </li>
              <li>
                <b>Histogram Binning &amp; dừng theo số mẫu:</b> gom giá trị vào 255 thùng nguyên để tính <span className="font-mono">G_L, H_L</span> cực nhanh; yêu cầu{" "}
                <span className="font-mono font-semibold">|I_j| ≥ min_child_samples</span> (<span className="font-mono">[30, 120]</span>; phòng lab dùng <span className="font-mono">30</span>).
              </li>
              <li>
                <b>Active Bagging:</b> bắt buộc truyền <span className="font-mono">subsample_freq = 1</span> khi <span className="font-mono">subsample &lt; 1.0</span> để thực sự lấy mẫu lại mỗi vòng cây.
              </li>
            </ul>
          </div>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Lưu ý chính xác: XGBoost cũng hỗ trợ tùy chọn <span className="font-mono">grow_policy=&quot;lossguide&quot;</span> (leaf-wise), nhưng với cấu hình mặc định trong repository này XGBoost chạy <span className="font-mono">depthwise</span> còn LightGBM chạy <span className="font-mono">leaf-wise</span>.
        </p>
      </div>

      {/* 2. Per-Sample Live Substitution at Current Tree */}
      <div className={panel + " space-y-3"}>
        <div className="flex justify-between flex-wrap gap-2 items-center">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            02 · Thay số trực tiếp ở Cây {iteration + 1} (Mẫu {selected + 1} · {yTrue ? "Bad y=1" : "Good y=0"})
          </h3>
          <SampleButtons labels={rows.map((x) => Number(x.y_true))} active={selected} select={setSelected} />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 text-xs">
          {[
            [prevMargin !== null ? "Trước cây này F_(t-1)" : "Bắt đầu", prevMargin !== null ? prevMargin.toFixed(4) : "Mức nền + cây 1"],
            ["Thay đổi η·f_t(x)", typeof delta === "number" ? signed(delta) : "Gộp trong vòng đầu"],
            ["Log-odds F_t(x)", r.margin.toFixed(4)],
            ["PD = σ(F_t)", pct(pd)],
            ["Gradient g = p − y", signed(gVal)],
            ["Hessian h = p(1−p)", hVal.toFixed(4)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-md bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 p-2.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">{label}</span>
              <b className="block font-mono text-sm mt-1 text-slate-900 dark:text-slate-100">{value}</b>
            </div>
          ))}
        </div>
        <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2">
          <KaTeXFormula
            latex={
              prevMargin !== null && typeof delta === "number"
                ? String.raw`F_{${iteration + 1}} = ${prevMargin.toFixed(4)} ${delta >= 0 ? "+" : "-"} ${Math.abs(delta).toFixed(4)} = ${r.margin.toFixed(4)} \implies p = \sigma(${r.margin.toFixed(4)}) = ${pd.toFixed(4)}, \quad g_i = ${pd.toFixed(4)} - ${yTrue} = ${gVal.toFixed(4)}, \quad h_i = ${hVal.toFixed(4)}`
                : String.raw`F_1 = ${r.margin.toFixed(4)} \implies p = \sigma(${r.margin.toFixed(4)}) = ${pd.toFixed(4)}, \quad g_i = ${pd.toFixed(4)} - ${yTrue} = ${gVal.toFixed(4)}, \quad h_i = ${hVal.toFixed(4)}`
            }
            block
          />
        </div>
        <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          Phần dư <span className="font-mono">y − p = −g_i ≈ <b>{signed(residual)}</b></span>.{" "}
          {residual > 0 ? "Xác suất hiện còn thấp hơn nhãn 1 → cây kế tiếp sẽ có xu hướng kéo log-odds tăng lên." : "Xác suất hiện còn cao hơn nhãn 0 → cây kế tiếp sẽ có xu hướng kéo log-odds giảm xuống."}{" "}
          Giá trị thay đổi đo từ hai vòng liên tiếp đã bao gồm tốc độ học <span className="font-mono">η = {learningRate}</span>.
        </p>
      </div>
    </div>
  );
}
