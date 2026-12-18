import { useEffect, useMemo, useState } from "react";
import { fetchModelingBundle, postEvaluateThreshold } from "../api/client";
import { DataTable, KpiTile, SectionCard } from "../components/Common/Card";
import { PlotlyChart } from "../components/Charts/PlotlyChart";
import { KaTeXFormula } from "../components/Math/KaTeXFormula";
import { ChapterLearningHeader, ChapterSummaryCard } from "../components/Pedagogy/ChapterLearningBar";
import { LessonFlow, type LessonFlowSpec } from "../components/Pedagogy/LessonFlow";
import type { ModelingBundle } from "../types/lab";

const LESSON_SPEC: LessonFlowSpec = {
  intuition:
    "Cùng xếp hạng 2.000 hồ sơ, hai mô hình có thể chỉ khác nhau ở vài cặp. Liệu chênh lệch AUC có đủ lớn so với dao động do lấy mẫu? Kiểm định DeLong bắt cặp xét cả hai dự đoán trên cùng mỗi hồ sơ.",
  realExample:
    "Trên tập Test (n=2,000), Raw L2 LR đạt AUC 0.7959, Champion WoE Scorecard đạt 0.7950, XGBoost 0.7933, LightGBM 0.7921. Cả 5 so sánh Champion với từng đối thủ đều có p DeLong > 0.36 và khoảng tin cậy DeLong 95% cho chênh lệch AUC chứa 0.",
  definition:
    "ROC-AUC đo xác suất mô hình xếp điểm 1 khách Bad cao hơn 1 khách Good, cộng nửa xác suất bằng điểm. Gini = 2·AUC - 1; KS là khoảng cách đứng lớn nhất giữa TPR và FPR; Average Precision tính tổng bậc thang khác với tích phân hình thang PR-Trapz.",
  formulaLatex: String.raw`\mathrm{AUC} = \frac{U}{n_+ n_-}, \quad \mathrm{Gini} = 2\mathrm{AUC}-1, \quad \mathrm{KS} = \max_t (\mathrm{TPR}(t) - \mathrm{FPR}(t))`,
  symbols: [
    { sym: String.raw`U`, desc: "Thống kê Mann-Whitney U xử lý đồng hạng (mid-rank)." },
    { sym: String.raw`\mathrm{TPR}, \mathrm{FPR}`, desc: "True Positive Rate (Recall) và False Positive Rate tại ngưỡng t." },
    { sym: String.raw`p_{\text{DeLong}}`, desc: "p-value kiểm định H0: AUC(A) = AUC(B) trên cùng tập Test." },
  ],
  manualCalc: [
    "Cho 4 khách hàng với xác suất dự đoán PD = [0.2, 0.4, 0.4, 0.8] và nhãn thực = [0, 0, 1, 1].",
    "Cặp đồng hạng (0.4, 0.4) nhận mid-rank = (2 + 3)/2 = 2.5. Tổng hạng của nhóm Bad = 2.5 + 4 = 6.5.",
    "U = 6.5 - 2×3/2 = 3.5 → AUC = 3.5 / (2×2) = 0.875 → Gini = 2(0.875) - 1 = 0.75.",
  ],
  simulationRef: "Kéo thanh PD Threshold bên dưới để quan sát Confusion Matrix (TP, FP, TN, FN), Precision, Recall và F1 thay đổi tức thì trên 2,000 hồ sơ Test.",
  codePath: "src/credit_scorecard/math_reference.py",
  codeStart: 192,
  codeEnd: 238,
  helocResult:
    "Trung bình và khoảng tin cậy bootstrap 95% của Champion (2.000 lượt) · AUC = 0.7947 [0.7737, 0.8146], KS = 0.4624 [0.4250, 0.5000]. Repeated 5×2 CV Mean AUC = 0.8022 ± 0.0129.",
  businessMeaning:
    "Champion có khoảng cách AUC giữa Train và Test nhỏ hơn các mô hình cây tăng cường (0.0147 so với 0.0304–0.0419). Bảng điểm cộng từng phần cũng giúp giải thích vì sao điểm thay đổi.",
  commonPitfalls: [
    "Nhìn AUC 0.7959 > 0.7950 rồi kết luận Raw LR 'đánh bại' Scorecard mà không chạy Paired DeLong test.",
    "Dùng hàm tích phân hình thang sklearn.auc(recall, precision) thay cho Average Precision làm kết quả PR-AUC bị lạc quan giả.",
  ],
  quiz: {
    question: "Nếu Paired DeLong test giữa Champion Scorecard (AUC 0.7950) và LightGBM (AUC 0.7921) cho p = 0.3674, ta kết luận gì?",
    options: [
      "Champion chắc chắn phân tách tốt hơn LightGBM ở mức ý nghĩa 5%",
      "Chưa đủ bằng chứng về khác biệt AUC ở mức 5%. Cần xét thêm độ ổn định và khả năng giải thích.",
      "LightGBM bị lỗi hội tụ",
      "Phải gộp 2 mô hình lại",
    ],
    correctIndex: 1,
    explanation: "Với p = 0.3674 > 0.05, ta chưa bác bỏ giả thuyết hai AUC bằng nhau. Muốn kết luận tương đương cần xác định biên sai khác chấp nhận được và kiểm định tương đương riêng.",
  },
};

function thresholdPoint(x: number, y: number) {
  return {
    type: "scatter", mode: "markers", name: "Ngưỡng đã chọn", x: [x], y: [y], cliponaxis: false,
    marker: { size: 13, color: "#ea580c", line: { color: "white", width: 2 } },
  };
}

function curveLayout(title: string, x: string, y: string) {
  const axis = (name: string) => ({ title: { text: name }, range: [0, 1], tickformat: ".0%" });
  return { title: { text: title }, showlegend: false, xaxis: axis(x), yaxis: axis(y) };
}

export default function Ch08BenchmarkEval({ dark }: { dark: boolean }) {
  const [bundle, setBundle] = useState<ModelingBundle | null>(null);
  const [modelKey, setModelKey] = useState("Champion WoE Scorecard (Pruned)");
  const [threshold, setThreshold] = useState(0.5);
  const [threshRes, setThreshRes] = useState<Record<string, any> | null>(null);
  const [thresholdError, setThresholdError] = useState(false);
  const [pairCases, setPairCases] = useState([
    { id: "B1", label: 1, pd: 0.86 },
    { id: "B2", label: 1, pd: 0.68 },
    { id: "B3", label: 1, pd: 0.45 },
    { id: "B4", label: 1, pd: 0.30 },
    { id: "G1", label: 0, pd: 0.45 },
    { id: "G2", label: 0, pd: 0.36 },
    { id: "G3", label: 0, pd: 0.21 },
    { id: "G4", label: 0, pd: 0.12 },
  ]);

  const pairwiseAuc = useMemo(() => {
    const bads = pairCases.filter((c) => c.label === 1);
    const goods = pairCases.filter((c) => c.label === 0);
    let concordant = 0;
    let ties = 0;
    let discordant = 0;
    const pairs: { bad: string; good: string; bPd: number; gPd: number; score: number }[] = [];
    for (const b of bads) {
      for (const g of goods) {
        let sc = 0;
        if (b.pd > g.pd) {
          sc = 1;
          concordant += 1;
        } else if (Math.abs(b.pd - g.pd) < 1e-9) {
          sc = 0.5;
          ties += 1;
        } else {
          discordant += 1;
        }
        pairs.push({ bad: b.id, good: g.id, bPd: b.pd, gPd: g.pd, score: sc });
      }
    }
    const total = Math.max(1, bads.length * goods.length);
    const auc = (concordant + 0.5 * ties) / total;
    return { bads, goods, concordant, ties, discordant, total, auc, gini: 2 * auc - 1, pairs };
  }, [pairCases]);

  useEffect(() => {
    fetchModelingBundle().then(setBundle);
  }, []);

  useEffect(() => {
    let current = true;
    setThresholdError(false);
    setThreshRes(null);
    postEvaluateThreshold({ model_key: modelKey, threshold }).then(
      (result) => { if (current) setThreshRes(result); },
      () => { if (current) setThresholdError(true); },
    );
    return () => { current = false; };
  }, [modelKey, threshold]);

  if (!bundle) {
    return <div className="p-6 text-xs font-mono text-slate-500">Đang tải benchmark 6 mô hình & kiểm định DeLong...</div>;
  }

  const testRows = bundle.benchmark.metrics_table.filter((r) => r.split === "Test");
  const lc = bundle.diagnostics.learning_curve;
  const cm = threshRes?.confusion_matrix;
  const tm = threshRes?.metrics;
  const predictedBad = cm ? cm.tp + cm.fp : 0;
  const roc = bundle.benchmark.roc_curves[modelKey];
  const pr = bundle.benchmark.pr_curves[modelKey];

  return (
    <div className="space-y-12">
      <ChapterLearningHeader
        chapterId="ch08"
        objective="Hiểu chính xác Confusion Matrix (TP/FP/TN/FN), Approval Rate, Bad Capture Rate, bản chất xếp hạng cặp của ROC-AUC/Gini/KS, và lý do chọn Champion Scorecard dựa trên Paired DeLong, Bootstrap CI và Overfit Gap."
        dataContext="Thực nghiệm FICO HELOC Test Set (n=2,000, 6 mô hình) · Kết hợp mô phỏng Pairwise AUC trên 8 hồ sơ mẫu"
        source="real_experiment"
        firstSectionId="ch08-threshold"
        sections={[
          { id: "ch08-pedagogy", label: "Chuỗi giảng & Kiểm tra" },
          { id: "ch08-threshold", label: "Threshold & Confusion Matrix" },
          { id: "ch08-pairwise-auc", label: "Pairwise AUC (8 hồ sơ)" },
          { id: "ch08-benchmark", label: "Benchmark 6 mô hình & DeLong" },
          { id: "ch08-curves", label: "ROC, Learning Curve & 5×2 CV" },
        ]}
      />

      <SectionCard
        id="ch08-threshold"
        title="Ngưỡng nào sẽ bỏ sót khách Bad?"
        subtitle="Mô hình gắn cờ Bad nếu xác suất vỡ nợ (PD) ≥ ngưỡng. Thử nâng ngưỡng rồi đếm số khách bị gắn cờ nhầm và số khách Bad bị bỏ sót trong 2.000 hồ sơ Test."
        source="real_experiment"
      >
        <div className="grid gap-4 sm:grid-cols-2 mb-4 text-xs">
          <label className="block">
            <span className="font-semibold">Chọn mô hình</span>
            <select
              value={modelKey}
              onChange={(e) => setModelKey(e.target.value)}
              className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
            >
              {Object.keys(bundle.benchmark.roc_curves).map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="font-mono font-semibold">Ngưỡng phân loại PD Threshold: {threshold.toFixed(2)}</span>
            <input
              type="range"
              min={0.05}
              max={0.95}
              step={0.01}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full mt-2"
            />
          </label>
        </div>

        {thresholdError && <p role="alert">Không tải được kết quả. Hãy thử thay đổi ngưỡng.</p>}
        {!thresholdError && !cm && <p role="status">Đang tính lại theo ngưỡng…</p>}
        {cm && tm && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="grid grid-cols-2 gap-2.5 text-center">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-emerald-900 p-3">
                <div className="text-[11px] font-mono text-slate-500">TN (Good dự đoán Good)</div>
                <div className="text-xl font-bold font-mono text-emerald-700 dark:text-emerald-300">{cm.tn}</div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-900 p-3">
                <div className="text-[11px] font-mono text-slate-500">FP (Good bị gán Bad)</div>
                <div className="text-xl font-bold font-mono text-amber-700 dark:text-amber-300">{cm.fp}</div>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50/70 dark:bg-rose-950/30 dark:border-rose-900 p-3">
                <div className="text-[11px] font-mono text-slate-500">FN (Bad lọt lưới!)</div>
                <div className="text-xl font-bold font-mono text-rose-700 dark:text-rose-300">{cm.fn}</div>
              </div>
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 dark:bg-blue-950/30 dark:border-blue-900 p-3">
                <div className="text-[11px] font-mono text-slate-500">TP (Bad bắt trúng)</div>
                <div className="text-xl font-bold font-mono text-blue-700 dark:text-blue-300">{cm.tp}</div>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <KpiTile label="Accuracy" value={(tm.accuracy * 100).toFixed(2) + "%"} />
              <KpiTile label="Precision" value={predictedBad ? (tm.precision * 100).toFixed(2) + "%" : "—"} />
              <KpiTile label="Recall / Bad Capture" value={(tm.recall_tpr * 100).toFixed(2) + "%"} tone="accent" hint="TP / (TP+FN)" />
              <KpiTile label="Specificity (TNR)" value={((1 - tm.fpr) * 100).toFixed(2) + "%"} hint="TN / (TN+FP)" />
              <KpiTile label="FPR" value={(tm.fpr * 100).toFixed(2) + "%"} tone="warn" />
              <KpiTile label="F1 Score" value={tm.f1.toFixed(4)} />
              <KpiTile
                label="Approval Rate (PD < t)"
                value={(((cm.tn + cm.fn) / Math.max(1, cm.tn + cm.fp + cm.fn + cm.tp)) * 100).toFixed(2) + "%"}
                tone="good"
                hint={`${cm.tn + cm.fn} / ${cm.tn + cm.fp + cm.fn + cm.tp}`}
              />
              <KpiTile label="Pred Bad Rate" value={(tm.predicted_default_rate * 100).toFixed(1) + "%"} />
            </div>
            <div className="lg:col-span-2 grid gap-3 rounded-xl bg-slate-100 p-4 text-sm dark:bg-slate-800 lg:grid-cols-3" aria-live="polite">
              <div>
                <strong>Precision · Trong nhóm bị gắn cờ</strong>
                {predictedBad ? (
                  <p>{cm.tp} Bad / {predictedBad} hồ sơ = {(tm.precision * 100).toFixed(2)}%</p>
                ) : (
                  <p>Precision không xác định vì chưa có hồ sơ nào bị gắn cờ. API quy ước trả về 0 khi mẫu số bằng 0.</p>
                )}
              </div>
              <div><strong>Recall · Trong nhóm Bad</strong>
                <p>{cm.tp} phát hiện / {cm.tp + cm.fn} Bad = {(tm.recall_tpr * 100).toFixed(2)}%</p>
                <p>Bỏ sót {cm.fn} hồ sơ (FN).</p>
              </div>
              <div><strong>FPR · Trong nhóm Good</strong>
                <p>{cm.fp} gắn cờ nhầm / {cm.tn + cm.fp} Good = {(tm.fpr * 100).toFixed(2)}%</p>
                <p>Specificity = 1 − FPR = {((1 - tm.fpr) * 100).toFixed(2)}%</p>
              </div>
            </div>
          </div>
        )}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <PlotlyChart dark={dark} height={270}
            data={[
              { type: "scatter", mode: "lines", x: roc.fpr, y: roc.tpr, name: "ROC" },
              { type: "scatter", mode: "lines", x: [0, 1], y: [0, 1], line: { dash: "dot", color: "#94a3b8" } },
              ...(tm ? [thresholdPoint(tm.fpr, tm.recall_tpr)] : []),
            ]}
            layout={curveLayout("ROC · AUC = " + roc.auc, "FPR", "Recall")}
            guide={{
              howToRead: `Trục ngang là FPR (tỷ lệ bắt nhầm khách Good bị gắn nhãn xấu); trục dọc là Recall/TPR (tỷ lệ bắt đúng khách Bad). Đường đứt chéo là mô hình đoán mò (AUC = 0.5), chấm cam là vị trí của ngưỡng PD bạn đang kéo.`,
              whatToLookFor: `Đường cong càng vồng sát về góc trên bên trái (FPR thấp, Recall cao) thì diện tích dưới đường cong (AUC) càng gần 1. Khi kéo thanh trượt ngưỡng PD, chỉ chấm cam trượt dọc theo đường cong chứ hình dáng đường ROC không đổi.`,
              takeaway: `ROC-AUC đo sức mạnh xếp hạng rủi ro tổng thể trên mọi ngưỡng cắt — hoàn toàn độc lập với việc bạn chọn ngưỡng duyệt vay nào.`,
            }}
          />
          <PlotlyChart dark={dark} height={270}
            data={[
              { type: "scatter", mode: "lines", x: pr.recall, y: pr.precision, name: "Precision–Recall" },
              ...(tm && predictedBad ? [thresholdPoint(tm.recall_tpr, tm.precision)] : []),
            ]}
            layout={curveLayout("Precision–Recall · AP = " + pr.ap, "Recall", "Precision")}
            guide={{
              howToRead: `Trục ngang là Recall (tỷ lệ bắt được khách Bad); trục dọc là Precision (trong số hồ sơ bị gắn cờ Bad, bao nhiêu phần trăm thực sự vỡ nợ). Chấm cam đánh dấu ngưỡng PD hiện tại.`,
              whatToLookFor: `Quan sát sự đánh đổi khi kéo ngưỡng PD: muốn bắt nhiều nợ xấu hơn (đi sang phải, tăng Recall) thì Precision thường đi xuống do bắt nhầm thêm khách Good.`,
              takeaway: `Biểu đồ PR đặc biệt hữu ích trong thực tế ngân hàng khi tỷ lệ vỡ nợ thấp (mất cân bằng lớp), giúp thấy rõ cái giá phải trả về độ chính xác khi siết chặt điều kiện vay.`,
            }}
          />
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Chấm cam đánh dấu ngưỡng đã chọn. Đường cong nối các điểm lấy mẫu nên có thể lệch nhẹ so với chấm tính trực tiếp.
          Khi không có dự đoán Bad, chỉ ROC có chấm. Đổi ngưỡng giữ nguyên thứ tự xếp hạng, nên AUC và AP giữ nguyên.
        </p>
      </SectionCard>

      {/* Interactive Pairwise AUC Simulator (8 Customers) */}
      <SectionCard
        id="ch08-pairwise-auc"
        title="Mô phỏng Bản chất ROC-AUC bằng Đếm Cặp (Pairwise Concordance — 8 Hồ sơ Mẫu)"
        subtitle="ROC-AUC chính là tỷ lệ cặp (1 khách Bad, 1 khách Good) mà mô hình xếp PD(Bad) > PD(Good), cộng 0.5 cho mỗi cặp bằng điểm. Kéo PD của từng khách để thấy AUC cập nhật tức thì"
        source="toy_demo"
      >
        <div className="grid gap-4 lg:grid-cols-2 items-start">
          <div className="space-y-2">
            {pairCases.map((c, idx) => (
              <div
                key={c.id}
                className={`flex items-center gap-3 rounded-lg border px-3 py-1.5 text-xs font-mono ${
                  c.label === 1
                    ? "border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20"
                    : "border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20"
                }`}
              >
                <span className="w-16 font-bold">
                  {c.id} ({c.label === 1 ? "Bad" : "Good"})
                </span>
                <input
                  type="range"
                  aria-label={`PD hồ sơ ${c.id}`}
                  min={0.05}
                  max={0.95}
                  step={0.01}
                  value={c.pd}
                  onChange={(e) =>
                    setPairCases((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, pd: Number(e.target.value) } : x))
                    )
                  }
                  className="flex-1"
                />
                <span className="w-14 text-right font-semibold">{(c.pd * 100).toFixed(0)}%</span>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono">
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 p-2.5">
                <div className="text-slate-500">Xếp đúng (+1)</div>
                <div className="text-lg font-bold text-emerald-700 dark:text-emerald-400">{pairwiseAuc.concordant}</div>
              </div>
              <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30 p-2.5">
                <div className="text-slate-500">Bằng điểm (+0.5)</div>
                <div className="text-lg font-bold text-amber-700 dark:text-amber-400">{pairwiseAuc.ties}</div>
              </div>
              <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30 p-2.5">
                <div className="text-slate-500">Xếp ngược (0)</div>
                <div className="text-lg font-bold text-rose-700 dark:text-rose-400">{pairwiseAuc.discordant}</div>
              </div>
            </div>
            <table className="w-full border-separate border-spacing-1 text-center text-sm tabular-nums">
              <caption className="pb-2 text-left">Điểm của từng cặp · so Bad ở hàng với Good ở cột</caption>
              <thead><tr><th>PD</th>{pairwiseAuc.goods.map((g) => <th key={g.id} scope="col">{g.id} · {Math.round(g.pd * 100)}%</th>)}</tr></thead>
              <tbody>{pairwiseAuc.bads.map((bad) => (
                <tr key={bad.id}>
                  <th scope="row">{bad.id} · {Math.round(bad.pd * 100)}%</th>
                  {pairwiseAuc.pairs.filter((p) => p.bad === bad.id).map((pair) => (
                    <td key={pair.good} className={`rounded py-1.5 ${pair.score === 1
                      ? "bg-emerald-100 dark:bg-emerald-900" : pair.score === 0
                      ? "bg-rose-100 dark:bg-rose-900" : "bg-amber-100 dark:bg-amber-900"}`}>
                      {pair.score}
                    </td>
                  ))}
                </tr>
              ))}</tbody>
            </table>
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
              <KaTeXFormula
                block
                latex={String.raw`\mathrm{AUC} = \frac{${pairwiseAuc.concordant} + 0.5\times ${pairwiseAuc.ties}}{${pairwiseAuc.total}} = \mathbf{${pairwiseAuc.auc.toFixed(4)}}, \qquad \mathrm{Gini} = 2\mathrm{AUC} - 1 = \mathbf{${pairwiseAuc.gini.toFixed(4)}}`}
              />
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard id="ch08-pedagogy" title="Chuỗi giảng 12 bước: Đánh giá Phân biệt & Kiểm định So sánh" source="real_experiment">
        <LessonFlow spec={LESSON_SPEC} dark={dark} />
      </SectionCard>

      <SectionCard
        id="ch08-benchmark"
        title="Benchmark Thực nghiệm 6 Mô hình (Test n=2,000), Paired DeLong & Bootstrap B=2,000"
        source="real_experiment"
      >
        <div className="space-y-5">
          <DataTable
            rows={testRows}
            columns={["model", "roc_auc", "overfit_gap_auc", "gini", "ks", "average_precision", "pr_auc_trapezoidal", "brier_score", "ece", "cal_slope"]}
            highlightPredicate={(r) => (String(r.model).includes("Champion") ? "bg-blue-50/60 dark:bg-blue-950/30 font-semibold" : "")}
          />
          <div className="space-y-5">
            <div>
              <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">Paired DeLong & Paired Bootstrap (Champion vs Challengers)</h4>
              <DataTable rows={bundle.benchmark.paired_tests} />
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">Champion Test Bootstrap 95% CI (B = 2,000)</h4>
              <DataTable rows={bundle.benchmark.bootstrap_ci} />
            </div>
          </div>
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 text-xs leading-relaxed">
            <strong>Vì sao có thể chọn Champion dù Test AUC hiển thị là 0.7950 so với Raw L2 LR 0.7959?</strong>{" "}
            Chênh lệch tính trước khi làm tròn là −0.0008. Khoảng tin cậy DeLong 95% [−0.0076, 0.0059] chứa 0.
            Với p = 0.8047, chưa đủ bằng chứng để kết luận AUC khác nhau ở mức 5%. Kết quả này không chứng minh hai mô hình tương đương.
            Nhóm phát triển còn cân nhắc tính ổn định và khả năng giải thích từng điểm cộng trừ.
          </div>
        </div>
      </SectionCard>

      <SectionCard id="ch08-curves" title="So sánh ROC của 6 mô hình, đường học và kiểm định chéo" source="real_experiment" allowFullscreen>
        <div className="grid gap-4 lg:grid-cols-2">
          <PlotlyChart
            dark={dark}
            height={330}
            data={[
              ...Object.entries(bundle.benchmark.roc_curves).map(([name, c]) => ({
                type: "scatter",
                mode: "lines",
                name: `${name.split(" (")[0]} (${c.auc})`,
                x: c.fpr,
                y: c.tpr,
              })),
              { type: "scatter", mode: "lines", name: "Random (0.5)", x: [0, 1], y: [0, 1], line: { dash: "dash", color: "#94a3b8" } },
            ]}
            layout={{ title: "ROC Curve (Test Set — 6 Models)", xaxis: { title: "FPR" }, yaxis: { title: "TPR" } }}
            guide={{
              howToRead: `Cả 6 mô hình benchmark trên tập Test (n = 2,000) được vẽ chồng lên cùng một hệ trục ROC; đường chéo đứt là mốc đoán ngẫu nhiên (AUC = 0.5). Số trong ngoặc ở chú giải là Test AUC của từng mô hình.`,
              whatToLookFor: `Các đường cong của 6 mô hình gần như bám sát khít lấy nhau dọc toàn bộ đồ thị — khoảng chênh AUC giữa Champion WoE Scorecard (0.7950) và Raw L2 LR (0.7959) hay GBDT rất nhỏ (DeLong p > 0.36).`,
              takeaway: `Khi độ phân tách rủi ro gần như tương đương nhau, ngân hàng chọn Champion WoE Scorecard vì minh bạch, cộng điểm từng biến rõ ràng và giải thích được cho khách hàng lẫn cơ quan quản lý.`,
            }}
          />
          <PlotlyChart
            dark={dark}
            height={330}
            data={[
              { type: "scatter", mode: "lines+markers", name: "Scorecard Train", x: lc.map((r) => r.n_train), y: lc.map((r) => r.scorecard_train_auc), line: { color: "#2563eb", dash: "dot" } },
              { type: "scatter", mode: "lines+markers", name: "Scorecard Val", x: lc.map((r) => r.n_train), y: lc.map((r) => r.scorecard_val_auc), line: { color: "#2563eb", width: 3 } },
              { type: "scatter", mode: "lines+markers", name: "LightGBM Train", x: lc.map((r) => r.n_train), y: lc.map((r) => r.lgbm_train_auc), line: { color: "#f59e0b", dash: "dot" } },
              { type: "scatter", mode: "lines+markers", name: "LightGBM Val", x: lc.map((r) => r.n_train), y: lc.map((r) => r.lgbm_val_auc), line: { color: "#f59e0b", width: 3 } },
            ]}
            layout={{ title: "Bias–Variance Learning Curves (Scorecard vs LightGBM)", xaxis: { title: "Training Samples" }, yaxis: { title: "ROC-AUC" } }}
            guide={{
              howToRead: `Trục ngang là số lượng mẫu huấn luyện tăng dần; trục dọc là ROC-AUC. Đường chấm nhỏ là kết quả trên Train, đường liền đậm là kết quả trên Validation (xanh dương = Scorecard, cam = LightGBM).`,
              whatToLookFor: `So sánh khe hở giữa đường chấm (Train) và đường đậm (Val) của cùng một màu: khe hở của LightGBM (cam) rộng hơn rõ rệt so với Scorecard (xanh dương), trong khi đường Val đậm của hai mô hình lại rất sát nhau.`,
              takeaway: `Khe hở nhỏ chứng tỏ Champion Scorecard ít bị học thuộc lòng dữ liệu huấn luyện (low variance / overfit gap chỉ ~0.0147) nên tổng quát hóa ổn định hơn khi gặp khách hàng mới.`,
            }}
          />
        </div>

        <div className="mt-4">
          <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">
            Độ ổn định qua Repeated Stratified 5×2 CV (10 folds — fit lại toàn bộ pipeline trong mỗi fold)
          </h4>
          <DataTable rows={bundle.diagnostics.cv_stability} maxRows={16} />
        </div>
      </SectionCard>

      <ChapterSummaryCard
        takeaways={[
          "Kéo ngưỡng PD chỉ thay đổi Confusion Matrix (Approval Rate, Bad Capture Rate/Recall, Precision, Specificity), KHÔNG thay đổi thứ tự xếp hạng nên ROC-AUC và AP bất biến.",
          "Champion WoE Scorecard (Test AUC 0.7950, KS 0.4570) không có khác biệt có ý nghĩa thống kê trước Raw L2 LR (0.7959, DeLong p = 0.8047) hay LightGBM (0.7921, p = 0.3674) — lưu ý p > 0.05 là chưa bác bỏ H₀, không chứng minh bằng nhau tuyệt đối.",
          "Scorecard vượt trội về kiểm soát Overfit Gap (0.0147 vs 0.0304–0.0419 của GBDT), độ ổn định 5×2 CV (0.8022 ± 0.0129) và cấu trúc điểm cộng tính minh bạch.",
        ]}
        provenanceNote="Số liệu 6 mô hình, Paired DeLong, Bootstrap B=2,000 và 5×2 CV trích trực tiếp từ lab_bundle.json và src/credit_scorecard/math_reference.py (dòng 192–238)."
        tryYourself="Kéo thanh PD Threshold xuống 0.21 (gần Break-even PD* = 21.05%) để quan sát Approval Rate thu hẹp còn ~18% trong khi Bad Capture Rate vượt 93%."
        teachBack="Đánh giá mô hình tín dụng không chỉ nhìn Accuracy: ta đo ROC-AUC (khả năng xếp hạng đúng từng cặp Bad–Good, bất biến khi đổi ngưỡng) và KS (độ tách cực đại giữa 2 phân phối). Trên 2,000 hồ sơ Test, Champion WoE Scorecard đạt AUC 0.7950 và KS 0.4570 — không kém có ý nghĩa thống kê so với Raw L2 LR (0.7959, DeLong p = 0.8047) hay LightGBM (0.7921, p = 0.3674), trong khi Overfit Gap thấp nhất (0.0147) và hoàn toàn giải thích được từng điểm số."
        codeRefs={[
          { path: "src/credit_scorecard/math_reference.py:L192-L241", role: "roc_auc_gini_ks_reference(): tính ROC, AUC, Gini = 2·AUC−1 và KS thủ công" },
          { path: "src/credit_scorecard/math_reference.py:L459-L574", role: "delong_paired_auc_test() & paired_bootstrap_diff_reference(): kiểm định cặp giữa Champion và Challenger" },
          { path: "src/credit_scorecard/statistics.py:L233-L333", role: "compare_models_statistically() & repeated_cv_scorecard_stability(): kiểm định và 5×2 CV" },
          { path: "src/credit_scorecard/modeling.py:L696-L741", role: "compute_learning_curve_table(): vẽ đường học Bias–Variance Scorecard vs LightGBM" },
        ]}
        nextStep="Chương 09: Quy đổi Log-Odds của Champion thành bảng điểm nguyên Credit Scorecard (PDO 20 / Ref 600 / Odds 1:1) và so sánh 2 hồ sơ cạnh nhau."
      />
    </div>
  );
}
