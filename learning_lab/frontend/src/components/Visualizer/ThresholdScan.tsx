import { useState } from "react";
import type { CandidateThreshold } from "./DecisionTreeSplitLab";

export function ThresholdScan({ rows, index, select }: {
  rows: CandidateThreshold[]; index: number; select: (i:number)=>void;
}) {
  const [metric,setMetric] = useState("Cả hai");
  const [hover,setHover] = useState<number|null>(null);
  const selected = rows[index];
  const best = rows.findIndex(r=>r.is_winner);
  const active = hover ?? index;
  const point = rows[active] ?? selected;
  const first = rows[0].threshold;
  const last = rows[rows.length-1].threshold;
  const x = (r:CandidateThreshold)=>first===last?245:52+388*(r.threshold-first)/(last-first);
  const series = [
    {label:"Gini", key:"gini_gain", color:"#0284c7"},
    {label:"Entropy", key:"info_gain_entropy", color:"#d97706"},
  ] as const;
  const visible = series.filter(v=>metric==="Cả hai"||metric===v.label);
  const max = Math.max(.001,...visible.flatMap(v=>rows.map(r=>r[v.key])))*1.08;
  const y = (value:number)=>190-160*value/max;
  const btn="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 hover:border-sky-500 aria-pressed:bg-[#0f4c81] aria-pressed:text-white disabled:opacity-40";
  return <div className="space-y-3 text-xs">
    <div className="flex flex-wrap justify-between gap-2 items-center">
      <b className="text-lg">Ngưỡng t = {selected.threshold}</b>
      <div className="flex gap-1">{["Cả hai","Gini","Entropy"].map(m=>
        <button key={m} className={btn} aria-pressed={metric===m} onClick={()=>setMetric(m)}>{m}</button>)}</div>
    </div>
    <div className="flex flex-wrap gap-3 items-center" aria-live="polite">
      <b>{hover===null?"Đang chọn":"Xem thử"} · {point.threshold}</b>
      {series.map(v=><span key={v.key} className="flex gap-1 items-center">
        <i className="w-5 border-t-2" style={{borderColor:v.color,borderStyle:v.label==="Gini"?"solid":"dashed"}}/>
        {v.label} Gain <b className="font-mono">{point[v.key].toFixed(5)}</b>
      </span>)}
    </div>
    <svg viewBox="0 0 460 225" className="w-full touch-pan-y select-none" role="img" aria-label="Mức giảm độ bất thuần theo giá trị ngưỡng"
      onPointerLeave={()=>setHover(null)} onPointerCancel={()=>setHover(null)}
      onPointerMove={e=>{
        const box=e.currentTarget.getBoundingClientRect();
        const px=(e.clientX-box.left)*460/box.width;
        const nearest=rows.reduce((a,r,i)=>Math.abs(x(r)-px)<Math.abs(x(rows[a])-px)?i:a,0);
        setHover(nearest);
        if(e.buttons===1)select(nearest);
      }}
      onPointerDown={e=>{
        const box=e.currentTarget.getBoundingClientRect();
        const px=(e.clientX-box.left)*460/box.width;
        select(rows.reduce((a,r,i)=>Math.abs(x(r)-px)<Math.abs(x(rows[a])-px)?i:a,0));
      }}>
      {[0,1,2,3,4].map(i=><g key={i}>
        <line x1="52" x2="440" y1={190-i*40} y2={190-i*40} stroke="currentColor" opacity=".14" strokeDasharray="4 4"/>
        <text x="45" y={194-i*40} textAnchor="end" fill="currentColor" fontSize="11">{(max*i/4).toFixed(3)}</text>
      </g>)}
      {best>=0&&<line x1={x(rows[best])} x2={x(rows[best])} y1="25" y2="190" stroke="#059669" strokeWidth="2" strokeDasharray="4 3"/>}
      <line x1={x(point)} x2={x(point)} y1="22" y2="190" stroke="currentColor" opacity=".5"/>
      <text x={x(point)} y="15" textAnchor="middle" fill="currentColor" fontWeight="bold">{point.threshold}</text>
      {visible.map(v=><g key={v.key} stroke={v.color}>
        <polyline fill="none" strokeWidth="2.7" strokeDasharray={v.label==="Gini"?undefined:"6 4"} points={rows.map(r=>x(r)+","+y(r[v.key])).join(" ")}/>
        {rows.map((r,i)=><circle key={i} cx={x(r)} cy={y(r[v.key])} r={i===index?6:i===active?5:3}
          fill={i===index?v.color:"white"} strokeWidth="2" className="cursor-pointer"/>)}
      </g>)}
      {[...new Set([first,last])].map(t=><text key={t} x={t===first?52:440} y="212" fill="currentColor" textAnchor="middle">{t}</text>)}
      <text x="245" y="212" textAnchor="middle" fill="currentColor">Ngưỡng cắt</text>
    </svg>
    <div className="flex items-center gap-3">
      <button aria-label="Ngưỡng trước" disabled={!index} className={btn} onClick={()=>select(index-1)}>←</button>
      <input aria-label="Chọn ngưỡng cắt" aria-valuetext={String(selected.threshold)} className="min-w-0 flex-1" type="range" min={0} max={rows.length-1} value={index} onChange={e=>select(Number(e.target.value))}/>
      <button aria-label="Ngưỡng sau" disabled={index===rows.length-1} className={btn} onClick={()=>select(index+1)}>→</button>
    </div>
    <p className="text-slate-600 dark:text-slate-300">Mốc {index+1}/{rows.length} hiển thị · Kéo trên đồ thị hoặc dùng phím mũi tên trên thanh trượt.</p>
    {best>=0&&<div className="bg-emerald-50 dark:bg-emerald-950/50 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
      <strong>{index===best?"Đang ở ngưỡng cây chọn":"Gini Gain giảm "+(rows[best].gini_gain-selected.gini_gain).toFixed(5)}</strong>
      <button className="rounded-md bg-emerald-700 text-white px-3 py-2" onClick={()=>select(best)}>Về t* = {rows[best].threshold}</button>
    </div>}
  </div>
}
