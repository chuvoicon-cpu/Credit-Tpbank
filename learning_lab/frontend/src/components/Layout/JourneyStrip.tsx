import { ChevronRight, RotateCcw } from "lucide-react";
import { useCustomerJourney } from "../../context/CustomerJourneyContext";

const signed = (x: number) => (x > 0 ? "+" : "") + x.toFixed(4);

export function JourneyStrip({ chapter, navigate }: { chapter:string; navigate:(id:string)=>void }) {
  const { presets, presetIdx, selectPreset, featureValues, resetPreset, scored, scoreError,
    retryScore, trackedFeature, setTrackedFeature } = useCustomerJourney();
  const preset = presets[presetIdx];
  const edited = preset && Object.entries(featureValues).some(([name, v]) => preset.features[name] !== v);
  const row = scored?.breakdown.find(r => r.feature === trackedFeature) ?? scored?.breakdown[0];
  const selectStyle = "rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 py-1 px-2";
  const stages = scored && row ? [
    ["ch02", "Giá trị gốc", String(row.raw_value), "Đây là giá trị của biến đang theo dõi. Nhãn trả nợ của hồ sơ không tham gia phép tính."],
    ["ch05", "Nhóm", row.bucket_label, "Nhóm của mô hình đã khóa trên Train. Phòng thử ngưỡng bên dưới có thể dùng cách chia khác."],
    ["ch06", "WoE", signed(row.woe), "Mô hình tra WoE đã học của nhóm này (Bad / Good, hệ số làm trơn 1). Chọn tra hồ sơ ghim để xem số đếm."],
    ["ch07", "β × WoE", signed(row.logit_contribution), row.coef.toFixed(4)+" × ("+row.woe.toFixed(4)+") ≈ "+signed(row.logit_contribution)+". Cộng các đóng góp và hệ số chặn để được z = "+scored.logit.toFixed(4)+"."],
    ["ch09", "Điểm biến", row.points+" điểm", "Cộng "+scored.breakdown.length+" điểm thành phần đã làm tròn được "+scored.credit_score+" điểm trên thang gốc. Chọn dòng biến để xem cách quy đổi."],
    ["ch10", "PD", (100*scored.pd).toFixed(2)+"%", "PD = 1 / (1 + exp(−z)). Thay đổi đơn vị điểm không làm thay đổi xác suất này."],
    ["ch11", "SHAP", signed(row.shap_log_odds), "SHAP của biến đo đóng góp so với mức nền. Mức nền "+scored.shap_base_log_odds.toFixed(4)+" cộng tổng SHAP của mọi biến cho z ≈ "+scored.logit.toFixed(4)+". Các ca có sẵn bên dưới là ví dụ độc lập."],
  ] : [];
  const explanation = stages.find(([id])=>id===chapter)?.[3];
  return <aside aria-label="Hành trình hồ sơ" className="border-b border-teal-200 dark:border-teal-900 bg-teal-50/60 dark:bg-teal-950/20 px-6 py-3 text-xs">
    <div className="mx-auto max-w-[1840px] w-full space-y-2.5">
      <div className="flex items-center flex-wrap gap-3">
        <b className="text-teal-800 dark:text-teal-300">Hồ sơ ghim · Champion</b>
        {!!presets.length && <select aria-label="Chọn hồ sơ mẫu đang ghim" className={selectStyle} value={presetIdx} onChange={e=>selectPreset(Number(e.target.value))}>
          {presets.map((x,j)=><option value={j} key={x.test_row_index}>Test #{x.test_row_index}</option>)}
        </select>}
        {edited && <button className="flex items-center gap-1 font-semibold" onClick={resetPreset}><RotateCcw size={14}/> Đã sửa · Khôi phục</button>}
        {row && <select className={selectStyle} aria-label="Biến đang theo dõi" value={row.feature} onChange={e=>setTrackedFeature(e.target.value)}>
          {scored?.breakdown.map(r=><option key={r.feature}>{r.feature}</option>)}
        </select>}
        {scoreError ? <div role="alert">{scoreError} <button onClick={retryScore} className="underline">Thử lại</button></div>
          : !scored ? <span role="status">Đang tính lại điểm…</span>
          : <b className="ml-auto">Thang gốc · {scored.credit_score} {scored.credit_score>=scored.active_cutoff?"≥":"<"} {scored.active_cutoff} · {scored.cutoff_decision}</b>}
      </div>
      {row && <>
        <div className="grid grid-cols-[1fr_1.5fr_1fr_1fr_1fr_1fr_1fr] gap-1">
          {stages.map(([id,label,value])=>
            <button key={id} onClick={()=>navigate(id)} aria-current={chapter===id?"step":undefined}
              className="relative text-left rounded-md px-3 py-1.5 bg-white dark:bg-slate-900 hover:ring-1 ring-teal-600 aria-current:bg-teal-800 aria-current:text-white">
              <span className="opacity-85">{label}</span>
              <span className="block font-mono font-bold break-words">{value}</span>
              <ChevronRight size={13} className="absolute top-2 right-1 opacity-60"/>
            </button>
          )}
        </div>
        <p>{explanation ?? "Chọn một bước để đi tới chương tương ứng. Dãy số này chỉ dùng hồ sơ ghim. Các ví dụ huấn luyện được tính riêng."}</p>
      </>}
    </div>
  </aside>;
}
