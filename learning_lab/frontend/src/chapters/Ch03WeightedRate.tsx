import { useState } from "react";

export function WeightedRate() {
  const [groupA, setGroupA] = useState(100);
  const groupB = 1000 - groupA;
  const badA = groupA * 0.8;
  const badB = groupB * 0.2;

  return (
    <div className="space-y-3 text-sm">
      <label className="block">
        <strong>Số hồ sơ nhóm A trong 1.000 hồ sơ minh họa</strong>
        <input className="mt-2 w-full" type="range" min={50} max={950} step={50}
          value={groupA} onChange={(e) => setGroupA(Number(e.target.value))} />
      </label>
      <div className="flex h-3 overflow-hidden rounded-full" aria-hidden="true">
        <div className="bg-orange-500" style={{ width: groupA / 10 + "%" }} />
        <div className="flex-1 bg-sky-500" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <span className="border-l-4 border-orange-500 pl-2">A · {groupA} hồ sơ<br />80% → {badA} Bad</span>
        <span className="border-l-4 border-sky-500 pl-2">B · {groupB} hồ sơ<br />20% → {badB} Bad</span>
      </div>
      <div aria-live="polite" className="space-y-2">
        <p>Mỗi nhóm một phiếu · (80% + 20%) / 2 = <strong>50.0%</strong></p>
        <p>Mỗi hồ sơ một phiếu · ({badA} + {badB}) / 1.000 = <strong>{((badA + badB) / 10).toFixed(1)}%</strong></p>
        <p>{groupA === groupB ? "Hai kết quả trùng nhau vì mỗi nhóm có 500 hồ sơ." :
          "Tỷ lệ của danh mục gần tỷ lệ nhóm " + (groupA > groupB ? "A" : "B") + " hơn vì nhóm này có nhiều hồ sơ hơn."}</p>
      </div>
    </div>
  );
}
