import { useEffect, useState } from "react";
import { KaTeXFormula } from "../Math/KaTeXFormula";

interface Row {
  row_idx:number; raw_value:number; y_true:number; is_special:boolean;
  decision_path:{threshold:number;left:boolean}[];
  prebucket_id:number|null; prebuckets:{id:number;label:string}[];
  bucket_id:number; bucket_label:string; bad:number; good:number; woe_value:number;
}
export interface TraceData {
  sample_row_trace: Row[];
  feature:string;
  method:string;
  row_context:{total_bad:number;total_good:number;smoothing:number;cuts:number[];min:number;max:number};
}
const steps=["Giá trị","Chia nhóm","Bucket","Tỷ trọng","WoE"];
const button="rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 text-xs hover:border-sky-500 disabled:opacity-40 aria-pressed:bg-[#0f4c81] aria-pressed:text-white";
const score=(r:Row)=> (r.woe_value>0?"+":"")+r.woe_value.toFixed(4);
const group=(r:Row)=>r.is_special?"Riêng":"B"+r.bucket_id;

export function RowTraceLab({data}:{data:TraceData}) {
  const {sample_row_trace:rows,row_context:c}=data;
  const [index,setIndex]=useState(()=>Math.max(0,rows.findIndex(x=>!x.is_special)));
  const [step,setStep]=useState(0);
  const [play,setPlay]=useState(false);
  const [compare,setCompare]=useState<number>();
  const [answer,setAnswer]=useState<boolean>();
  function jump(i:number){setPlay(false);setStep(i)}
  useEffect(()=>{
    if(!play)return;
    const timer=setTimeout(()=>{setStep(step+1);if(step===3)setPlay(false)},6500);
    return ()=>clearTimeout(timer);
  },[play,step]);
  const r=rows[index];
  if(!r)return <p>Chưa có hồ sơ mẫu.</p>;
  const others=rows.filter(x=>x!==r);
  const other=others.find(x=>x.row_idx===compare)??others.find(x=>x.bucket_id===r.bucket_id)??others[0];
  const same=other?.bucket_id===r.bucket_id;
  const s=c.smoothing;
  const pb=(r.bad+s)/(c.total_bad+2*s);
  const pg=(r.good+s)/(c.total_good+2*s);
  const pos=(x:number)=>100*(x-c.min)/(c.max-c.min||1)+"%";
  const pre=r.prebuckets.find(p=>p.id===r.prebucket_id);
  return <div className="text-sm leading-relaxed">
    <div className="grid gap-5 md:grid-cols-[16rem_minmax(0,1fr)]">
      <div>
        <div className="flex justify-between mb-3"><b>Chọn hồ sơ ({rows.length})</b><a href="#ch05-visualizer" className="underline">Đổi cấu hình</a></div>
        <div className="grid grid-cols-4 px-2 text-xs text-slate-600 dark:text-slate-300"><span>Mã</span><span>Raw</span><span>Nhóm</span><span className="text-right">WoE</span></div>
        {rows.map((x,i)=><button key={x.row_idx} aria-pressed={i===index}
          onClick={()=>{setIndex(i);jump(0);setCompare(undefined);setAnswer(undefined)}}
          className="grid grid-cols-4 w-full rounded-md text-left p-2.5 font-mono text-xs hover:bg-slate-100 dark:hover:bg-slate-800 aria-pressed:bg-[#0f4c81] aria-pressed:text-white">
          <span>#{x.row_idx}</span><b>{x.raw_value}</b><span>{group(x)}</span><span className="text-right">{score(x)}</span>
        </button>)}
      </div>
      <div className="min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden flex flex-col">
        <div className="flex flex-wrap justify-between gap-2 bg-slate-50 dark:bg-slate-900 p-3 text-xs break-all">
          <b>#{r.row_idx} · {data.feature}</b><span>{data.method}</span>
        </div>
        <div className="grid grid-cols-5">{steps.map((label,i)=><button key={label} onClick={()=>jump(i)} aria-current={i===step?"step":undefined}
          className={"text-xs border-b-2 py-2 "+(step===i?"bg-sky-50 dark:bg-sky-950 border-sky-600 font-bold":"border-transparent hover:border-sky-300")}>
          <span className="block font-mono">{i+1}</span>{label}</button>)}</div>
        <div className="flex-1 p-5 min-h-60 space-y-4" aria-live="polite">
          {step===0&&<>
            <h3 className="text-xl font-semibold">Giá trị {r.raw_value} nằm ở đâu?</h3>
            {r.is_special?<p>Mã trạng thái · {r.bucket_label}. Hệ thống tách mã này trước khi tìm ngưỡng.</p>:<>
              <div className="mx-4 mt-12 relative rounded h-3 bg-slate-200 dark:bg-slate-700">
                <div className="absolute inset-y-0 bg-sky-600 rounded" style={{left:pos(c.cuts[r.bucket_id-1]??c.min),right:"calc(100% - "+pos(c.cuts[r.bucket_id]??c.max)+")"}}/>
                {c.cuts.map((v,i)=><span key={i} title={String(v)} className="absolute -inset-y-1 w-px bg-slate-500" style={{left:pos(v)}}/>)}
                <b className="absolute -top-9 -translate-x-1/2 text-center leading-5" style={{left:pos(r.raw_value)}}>{r.raw_value}<br/>▼</b>
              </div>
              <div className="flex justify-between text-xs"><span>{c.min}</span><span>Khoảng xanh · {r.bucket_label}</span><span>{c.max}</span></div>
            </>}
            <p>Nhãn thực tế · <b>{r.y_true?"Bad (1)":"Good (0)"}</b>. Khi áp dụng quy tắc đã học, chỉ giá trị đầu vào quyết định nhóm của hồ sơ.</p>
          </>}
          {step===1&&<>
            <h3 className="text-xl font-semibold">{r.is_special?"Tách riêng mã đặc biệt":r.decision_path.length?"Đường đi trên cây đã huấn luyện":"Chia trực tiếp"}</h3>
            {r.decision_path.length>0?<ol className="flex flex-wrap gap-2">{r.decision_path.map((d,i)=>
              <li key={i} className="rounded-md bg-sky-50 dark:bg-sky-950 px-3 py-2">
                <b className="font-mono">{r.raw_value} {d.left?"≤":">"} {d.threshold}</b>
                <div className="text-xs">{i+1} · {d.left?"↙ Trái":"↘ Phải"}</div>
              </li>)}</ol>:<p>{r.is_special?"Bỏ qua các ngưỡng số học.":data.method==="equal_width"?"Các khoảng có độ rộng bằng nhau.":data.method==="equal_freq"?"Chia theo phân vị để các nhóm có số hồ sơ gần bằng nhau.":"Cây chỉ có lá gốc."}</p>}
            <p>{pre?"Nhóm sơ bộ P"+pre.id+" · "+pre.label:r.bucket_label}</p>
          </>}
          {step===2&&<>
            <h3 className="text-xl font-semibold">{group(r)} · {r.bucket_label}</h3>
            {pre?<><p>{r.prebuckets.length>1?"Các nhóm sơ bộ sau được gộp lại.":"Giữ nguyên nhóm sơ bộ."} Hồ sơ nằm trong P{pre.id}.</p>
              <div className="flex flex-wrap gap-1">{r.prebuckets.map(p=><div key={p.id} className={"rounded p-2 font-mono text-xs "+(p===pre?"bg-[#0f4c81] text-white":"bg-slate-100 dark:bg-slate-800")}>P{p.id}<br/>{p.label}</div>)}</div>
            </>:<p>Nhóm này không qua bước gộp.</p>}
            <p>{r.bad+r.good} hồ sơ trong nhóm nhận cùng WoE, gồm {r.bad} Bad và {r.good} Good.</p>
          </>}
          {step===3&&<>
            {(["bad","good"] as const).map(k=>{
              const bad=k==="bad", total=bad?c.total_bad:c.total_good;
              const width=((bad?pb:pg)*100).toFixed(2)+"%";
              return <div key={k}>
                <div className="flex flex-wrap items-center justify-between gap-2"><b>{bad?"Bad":"Good"}</b>
                  <KaTeXFormula latex={String.raw`\frac{${r[k]}+${s}}{${total}+2\times ${s}}`}/><b>{width}</b></div>
                <div className="mt-2 h-2 bg-slate-200 dark:bg-slate-700 rounded"><div style={{width}} className={"h-full rounded "+(bad?"bg-orange-500":"bg-teal-600")}/></div>
              </div>})}
            <p>Tỷ trọng dùng tổng của từng lớp trên toàn tập. Làm trơn với s = {s} để tránh log của 0.</p>
            <p>Tỷ lệ Bad trong nhóm dùng mẫu số khác · {r.bad} / {r.bad+r.good} = {(100*r.bad/(r.bad+r.good)).toFixed(2)}%.</p>
          </>}
          {step===4&&<>
            <KaTeXFormula block latex={String.raw`\mathrm{WoE}=\ln\left(\frac{p_{bad}}{p_{good}}\right)`}/>
            <KaTeXFormula block latex={String.raw`\ln\left(\frac{${pb.toFixed(6)}}{${pg.toFixed(6)}}\right)\approx ${score(r)}`}/>
            <p>Tỷ trọng của nhóm trong lớp Bad {pb>pg?"cao hơn lớp Good nên WoE dương":pb<pg?"thấp hơn lớp Good nên WoE âm":"bằng lớp Good nên WoE bằng 0"}. WoE không phải xác suất vỡ nợ cá nhân.</p>
            <small>Phép tính dùng tỷ trọng trước khi làm tròn.</small>
          </>}
        </div>
        <div className="flex flex-wrap gap-1 p-3 border-t border-slate-200 dark:border-slate-700">
          <button className={button+" mr-auto"} onClick={()=>jump(0)} aria-label="Về bước đầu">↺</button>
          <button className={button} disabled={!step} onClick={()=>jump(step-1)}>Trước</button>
          <button className={button} aria-pressed={play} onClick={()=>{if(step===4)setStep(0);setPlay(!play)}}>{play?"Dừng":step===4?"Phát lại":"Phát"}</button>
          <button className={button} disabled={step===4} onClick={()=>jump(step+1)}>Sau</button>
        </div>
      </div>
    </div>
    {other&&<div className="mt-6 space-y-3">
      <label className="font-semibold">So sánh với hồ sơ
        <select className="ml-2 border rounded p-1 dark:bg-slate-900" value={other.row_idx} onChange={e=>{setCompare(Number(e.target.value));setAnswer(undefined)}}>
          {others.map(x=><option key={x.row_idx} value={x.row_idx}>#{x.row_idx} · {x.raw_value}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">{[r,other].map(x=><div key={x.row_idx} className="bg-slate-50 dark:bg-slate-900 rounded-md p-3 break-words">
        <small>#{x.row_idx} · {x.bucket_label}</small><div className="font-mono">{x.raw_value} → {group(x)} → {score(x)}</div>
      </div>)}</div>
      <div className="flex flex-wrap gap-2 items-center">Hai hồ sơ có bắt buộc nhận cùng WoE theo bảng này?
        {[true,false].map(a=><button key={String(a)} className={button} aria-pressed={answer===a} onClick={()=>setAnswer(a)}>{a?"Có":"Không"}</button>)}
      </div>
      <p role="status">{answer!==undefined&&((answer===same?"Chính xác. ":"Xem lại nhóm. ")+(same?"Cùng bucket nên cả hai tra cùng một WoE.":"Hai bucket có phân phối riêng nên WoE có thể khác nhau."))}</p>
    </div>}
  </div>
}
