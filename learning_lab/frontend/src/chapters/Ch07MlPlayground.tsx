import { BoostingLab, TrainingLab, type NewtonUpdate } from "../components/Visualizer/TrainingLab";
import { lazy, Suspense, useEffect, useState } from "react";
import {
  postVisualizeGbdt,
  postVisualizeNewtonRaphson,
  postVisualizeRegularization,
} from "../api/client";
import { SectionCard } from "../components/Common/Card";
import { PlotlyChart } from "../components/Charts/PlotlyChart";
import { ChapterLearningHeader, ChapterSummaryCard } from "../components/Pedagogy/ChapterLearningBar";
import { LessonFlow, type LessonFlowSpec } from "../components/Pedagogy/LessonFlow";
import { AlgorithmPlayer } from "../components/Visualizer/AlgorithmPlayer";
import type { AlgorithmStep, AlgorithmTraceResponse, DatasetMode } from "../types/lab";

const Surface3D = lazy(() =>
  import("../components/Charts/Surface3D").then((m) => ({ default: m.Surface3D }))
);

const LESSON_SPEC: LessonFlowSpec = {
  intuition:
    "Hồi quy Logistic tìm bộ trọng số để đường cong Sigmoid chuyển tổng điểm tuyến tính thành xác suất từ 0 đến 1 khớp dữ liệu nhất. Còn Gradient Boosting (XGBoost/LightGBM) giống một đội ngũ cây quyết định nối tiếp nhau: cây sau chuyên sửa sai cho các khách hàng mà cây trước đoán lệch.",
  realExample:
    "Trên FICO HELOC, Newton-Raphson IRLS được đối chiếu với statsmodels.Logit; trong khi LightGBM đạt Train AUC 0.8340 nhưng Val/Test chỉ 0.7791 / 0.7921 (overfit gap 0.0419).",
  definition:
    "MLE cực đại hóa Bernoulli Log-Likelihood bằng cập nhật Newton-Raphson dùng Gradient và ma trận Hessian. L1/L2 thêm hình phạt tránh overfit; L-BFGS-B giải tối ưu có biên β_j ≥ 0; GBDT cộng dồn nhiều cây nông theo gradient âm.",
  formulaLatex: String.raw`\sigma(z)=\frac{1}{1+e^{-z}}, \quad H = X^\top W X, \quad w_j^* = -\frac{G_j}{H_j+\lambda}, \quad \mathrm{Gain}=\frac{1}{2}\!\left[\frac{G_L^2}{H_L+\lambda}+\frac{G_R^2}{H_R+\lambda}-\frac{(G_L+G_R)^2}{H_L+H_R+\lambda}\right]-\gamma`,
  symbols: [
    { sym: "z", desc: "Log-odds z = β_0 + X·β (Logistic) hoặc F_t(x) = F_{t-1}(x) + η·f_t(x) (XGBoost/LightGBM)." },
    { sym: "g_i, h_i", desc: "Đạo hàm bậc 1 g_i = p_i − y_i và bậc 2 (Hessian) h_i = p_i(1−p_i) của Binary Log-Loss." },
    { sym: "w_j^*", desc: "Trọng số tối ưu của lá j trong XGBoost/LightGBM dưới phạt L2 λ (và L1 α)." },
    { sym: String.raw`\eta, \lambda, \gamma`, desc: "Tốc độ học learning_rate (η), phạt L2 reg_lambda (λ), và phạt thêm lá min_split_loss (γ)." },
  ],
  manualCalc: [
    "Khởi tạo β = [0, 0, ...] → p = σ(0) = 0.5 cho mọi khách hàng.",
    "Với mẫu có y=1, gradient đóng góp (p - y) = -0.5; trọng số Hessian w = 0.5×0.5 = 0.25.",
    "Giải hệ tuyến tính H·Δβ = ∇ℓ rồi cập nhật β_new = β - Δβ cho đến khi ||Δβ||_∞ < 1e-7 hoặc đạt giới hạn vòng lặp của phòng học.",
  ],
  simulationRef: "Khám phá 3 phòng thí nghiệm bên dưới: (1) Newton-Raphson IRLS + 3D Loss Surface, (2) L1/L2 & Non-Negative L-BFGS-B, (3) XGBoost/LightGBM Boosting.",
  codePath: "src/credit_scorecard/math_reference.py",
  codeStart: 104,
  codeEnd: 186,
  helocResult:
    "Newton-Raphson tự viết khớp statsmodels.Logit sai lệch max |coef diff| = 4.48e-5. Champion WoE Scorecard và Non-Neg Constrained WoE LR cùng đạt Val AUC 0.7825 & Test AUC 0.7950.",
  businessMeaning:
    "Hiểu cơ chế hội tụ giúp giải thích vì sao mô hình tuyến tính có thể tính ma trận hiệp phương sai chính xác để kiểm định Wald z, còn GBDT dễ overfit trên dữ liệu bureau chỉ có 6,000 mẫu Train.",
  commonPitfalls: [
    "Quên subsample_freq=1 trong LightGBM khiến tham số subsample < 1.0 hoàn toàn không kích hoạt bagging.",
    "Tính exp(z) trực tiếp không tách nhánh z >= 0 / z < 0 gây tràn số (overflow).",
  ],
  quiz: {
    question: "Tại sao trong hàm tune_and_train_lightgbm của repo phải truyền thêm `subsample_freq = 1` khi `subsample < 1.0`?",
    options: [
      "Để tăng số lượng cây lên gấp đôi",
      "Vì LightGBM mặc định subsample_freq = 0 (tức là KHÔNG thực hiện bagging dù subsample < 1.0)",
      "Để bắt buộc các cây đơn điệu",
      "Để tắt GPU",
    ],
    correctIndex: 1,
    explanation: "Trong LightGBM, subsample (bagging_fraction) chỉ thực sự có hiệu lực khi bagging_freq (subsample_freq) > 0.",
  },
};

export default function Ch07MlPlayground({ dark }: { dark: boolean }) {
  const [tab, setTab] = useState<"nr" | "reg" | "gbdt">(
    location.hash === "#ch07-gbdt" ? "gbdt" : location.hash === "#ch07-reg" ? "reg" : "nr"
  );

  // NR state
  const [nrMode, setNrMode] = useState<DatasetMode>("toy");
  const [nrL2, setNrL2] = useState(0);

  // Reg state
  const [regMode, setRegMode] = useState<DatasetMode>("real");
  const [l1C, setL1C] = useState(0.1);
  const [l2C, setL2C] = useState(1.0);

  // GBDT state
  const [gbdtType, setGbdtType] = useState<"lightgbm" | "xgboost">("lightgbm");
  const [gbdtMode, setGbdtMode] = useState<DatasetMode>("real");
  const [lr, setLr] = useState(0.05);
  const [depth, setDepth] = useState(3);
  const [nTrees, setNTrees] = useState(35);

  const [trace, setTrace] = useState<AlgorithmTraceResponse | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setTrace(null);
    setError(false);
    const id = window.setTimeout(() => {
      const request = tab === "nr" ? postVisualizeNewtonRaphson({
        dataset_mode: nrMode, features: ["ExternalRiskEstimate", "NetFractionRevolvingBurden"],
        l2_reg: nrL2, max_iter: 12,
      }) : tab === "reg" ? postVisualizeRegularization({
        dataset_mode: regMode, l1_c: l1C, l2_c: l2C,
      }) : postVisualizeGbdt({
        model_type: gbdtType, dataset_mode: gbdtMode, learning_rate: lr, max_depth: depth, n_estimators: nTrees,
      });
      request.then(result => { if (active) setTrace(result); })
        .catch(() => { if (active) setError(true); });
    }, 180);
    return () => { active = false; window.clearTimeout(id); };
  }, [tab, nrMode, nrL2, regMode, l1C, l2C, gbdtType, gbdtMode, lr, depth, nTrees, retry]);

  const renderNrVisual = (step: AlgorithmStep, idx: number, full: AlgorithmTraceResponse) => {
    const scatter = full.summary.scatter_2d as { x1: number[]; x2: number[]; y: number[]; x1_label: string; x2_label: string } | null;
    const boundary = step.chart_data.boundary as { x1: number[]; x2: number[] } | null;
    const surf = full.surface_3d;
    const update = step.chart_data.update as NewtonUpdate | undefined;

    return (
      <div className="grid gap-4 lg:grid-cols-2">
        {update && <div className="lg:col-span-2"><TrainingLab update={update} names={full.summary.features as string[]}
          n={Number(full.summary.n_obs)} real={nrMode==="real"} iteration={idx} last={idx===full.steps.length-1}
          losses={full.steps.map(s=>Number(s.intermediates.mean_nll))}/></div>}
        {scatter && (
          <PlotlyChart
            dark={dark}
            height={360}
            data={[
              {
                type: "scatter",
                mode: "markers",
                name: "Good (Y=0)",
                x: scatter.x1.filter((_, i) => scatter.y[i] === 0),
                y: scatter.x2.filter((_, i) => scatter.y[i] === 0),
                marker: { color: "#10b981", size: 7, opacity: 0.7 },
              },
              {
                type: "scatter",
                mode: "markers",
                name: "Bad (Y=1)",
                x: scatter.x1.filter((_, i) => scatter.y[i] === 1),
                y: scatter.x2.filter((_, i) => scatter.y[i] === 1),
                marker: { color: "#ef4444", size: 7, opacity: 0.7 },
              },
              ...(boundary
                ? [
                    {
                      type: "scatter",
                      mode: "lines",
                      name: "Decision Boundary (p=0.5)",
                      x: boundary.x1,
                      y: boundary.x2,
                      line: { color: "#2563eb", width: 3 },
                    },
                  ]
                : []),
            ]}
            layout={{
              title: `2D Decision Boundary tại t = ${idx}`,
              xaxis: { title: scatter.x1_label },
              yaxis: { title: scatter.x2_label },
            }}
            guide={{
              howToRead: `Mỗi chấm tròn là một khách hàng (xanh = Good, đỏ = Bad) đặt theo 2 biến WoE trên trục ngang và dọc. Đường thẳng xanh dương là ranh giới quyết định (Decision Boundary) nơi mô hình dự đoán đúng PD = 50%.`,
              whatToLookFor: `Khi bấm Tiếp / Tự chạy từng vòng Newton-Raphson, hãy nhìn đường thẳng xanh xoay và trượt dần về vị trí tách cụm chấm đỏ sang một bên và cụm chấm xanh sang bên kia tốt nhất.`,
              takeaway: `Hồi quy Logistic trong không gian WoE tìm một đường thẳng tuyến tính (siêu phẳng khi có 13 biến) phân tách rủi ro — đơn giản, ổn định và không bị vẽ đường ngoằn ngoèo overfit.`,
            }}
          />
        )}

        {surf && (
          <Suspense fallback={<div className="h-[360px] flex items-center justify-center text-xs font-mono">Đang nạp mô phỏng 3D Three.js...</div>}>
            <Surface3D
              x={surf.x}
              y={surf.y}
              z={surf.z}
              xLabel={surf.x_label}
              yLabel={surf.y_label}
              zLabel={surf.z_label}
              trajectory={surf.trajectory}
              activeStep={idx}
              dark={dark}
              height={360}
              guide={{
                howToRead: `Bề mặt 3D dạng cái bát (hoặc bản đồ đồng mức 2D) biểu diễn hàm mất mát Log-Loss (${surf.z_label}, càng thấp càng tốt) theo cặp hệ số (${surf.x_label}, ${surf.y_label}). Chuỗi điểm đỏ là quỹ đạo Newton-Raphson đi qua từng vòng lặp.`,
                whatToLookFor: `Xoay nhẹ khối 3D để thấy bề mặt chỉ có đúng một đáy lõm duy nhất (hàm lồi — convex) và các bước nhảy Newton trượt thẳng vào tâm đáy rất nhanh chỉ sau vài vòng.`,
                takeaway: `Nhờ tính lồi toàn cục này, hồi quy Logistic của Champion Scorecard luôn tìm ra đúng nghiệm tối ưu duy nhất mà không lo bị kẹt ở cực tiểu địa phương.`,
              }}
            />
          </Suspense>
        )}
      </div>
    );
  };

  const renderRegVisual = (step: AlgorithmStep) => {
    const rows = (step.chart_data.rows as Record<string, any>[]) ?? [];
    if (!rows.length) return null;
    if ("l2_coef" in rows[0]) {
      return (
        <PlotlyChart
          dark={dark}
          height={320}
          data={[
            { type: "bar", name: `L2 (C=${l2C})`, x: rows.map((r) => r.feature), y: rows.map((r) => r.l2_coef), marker: { color: "#2563eb" } },
            { type: "bar", name: `L1 (C=${l1C})`, x: rows.map((r) => r.feature), y: rows.map((r) => r.l1_coef), marker: { color: "#f59e0b" } },
          ]}
          layout={{ barmode: "group", title: "So sánh Hệ số L2 vs L1 (Sparsity)" }}
          guide={{
            howToRead: `Trục ngang là tên các biến đầu vào; trục dọc là giá trị hệ số β học được. Cột xanh là chuẩn hóa L2 (Ridge), cột cam là chuẩn hóa L1 (Lasso).`,
            whatToLookFor: `Kéo thanh điều chỉnh C nhỏ xuống (phạt mạnh hơn) và quan sát: cột cam (L1) bị ép rụng thẳng về đúng 0 ở các biến yếu, trong khi cột xanh (L2) chỉ co ngắn lại nhưng hiếm khi bằng 0 tuyệt đối.`,
            takeaway: `L1 có khả năng tự lọc biến (sparsity) bằng cách đẩy hệ số thừa về 0, còn L2 giữ lại tất cả các biến và chia đều trọng số giữa các biến tương quan nhau.`,
          }}
        />
      );
    }
    return (
      <PlotlyChart
        dark={dark}
        height={320}
        data={[
          { type: "bar", name: "Unconstrained WoE LR", x: rows.map((r) => r.feature), y: rows.map((r) => r.unconstrained_coef), marker: { color: "#ef4444" } },
          { type: "bar", name: "L-BFGS-B (β ≥ 0)", x: rows.map((r) => r.feature), y: rows.map((r) => r.nonneg_lbfgsb_coef), marker: { color: "#10b981" } },
        ]}
        layout={{ barmode: "group", title: "Suppressor Negative Coefs vs Non-Negative L-BFGS-B" }}
        guide={{
          howToRead: `Cột đỏ là hệ số β của hồi quy Logistic không ràng buộc (Unconstrained); cột xanh lá là hệ số khi ép ràng buộc không âm β ≥ 0 bằng bộ giải L-BFGS-B.`,
          whatToLookFor: `Chú ý các cột đỏ cắm ngược xuống dưới trục 0 (β < 0) — đó là các biến Suppressor bị đảo dấu ngược logic rủi ro do đa cộng tuyến. Khi áp ràng buộc (cột xanh), các biến này bị kẹp chặt về 0.`,
          takeaway: `Trong Scorecard ngân hàng, mọi biến WoE phải có β > 0 để giữ nguyên chiều rủi ro; repo giải quyết bằng cách cắt tỉa 3 biến suppressor để còn 13 biến Champion dương tự nhiên.`,
        }}
      />
    );
  };

  const renderGbdtVisual = (step: AlgorithmStep) => {
    const hist = (step.chart_data.history as Record<string, any>[]) ?? [];
    return (
      <div className="space-y-3">
        <BoostingLab
          rows={step.table}
          iteration={step.step_index}
          modelType={gbdtType}
          learningRate={lr}
          maxDepth={depth}
          regLambda={2.0}
        />
      <PlotlyChart
        dark={dark}
        height={320}
        data={[
          { type: "scatter", mode: "lines+markers", name: "Train AUC", x: hist.map((h) => h.tree), y: hist.map((h) => h.train_auc), line: { color: "#2563eb" } },
          { type: "scatter", mode: "lines+markers", name: "Val AUC", x: hist.map((h) => h.tree), y: hist.map((h) => h.val_auc), line: { color: "#10b981" } },
          { type: "scatter", mode: "lines+markers", name: "Val LogLoss", x: hist.map((h) => h.tree), y: hist.map((h) => h.val_logloss), yaxis: "y2", line: { color: "#ef4444", dash: "dot" } },
        ]}
        layout={{
          title: `Quá trình hội tụ theo số cây (${gbdtType.toUpperCase()})`,
          xaxis: { title: "Số cây t" },
          yaxis: { title: "ROC-AUC" },
          yaxis2: { title: "Log-Loss", overlaying: "y", side: "right" },
        }}
        guide={{
          howToRead: `Trục ngang là số lượng cây cộng dồn (boosting rounds). Đường xanh dương là AUC trên Train, đường xanh lá là AUC trên Validation (trục trái); đường đứt đỏ là Val Log-Loss (trục phải — càng thấp càng tốt).`,
          whatToLookFor: `Quan sát khoảng hở giữa đường Train AUC (xanh dương) và Val AUC (xanh lá): khi thêm quá nhiều cây, Train AUC tiếp tục leo cao nhưng Val AUC đi ngang hoặc giảm, còn đường đỏ Log-Loss bắt đầu ngóc lên (dấu hiệu overfitting).`,
          takeaway: `Gradient Boosting sửa sai tuần tự qua từng cây — cần dừng sớm (early stopping) hoặc chỉnh learning rate tại điểm Val AUC đạt đỉnh và Val Log-Loss thấp nhất.`,
        }}
      />
      </div>
    );
  };

  return (
    <div className="space-y-12">
      <ChapterLearningHeader
        chapterId="ch07"
        objective="Quan sát trực tiếp cách mô hình học tham số qua 3 phòng thí nghiệm riêng biệt: (1) Newton-Raphson IRLS (β → logits → σ → Gradient → Hessian → Δβ → β mới → Loss), (2) Regularization L1/L2 & Non-Negative L-BFGS-B, và (3) Gradient Boosting (XGBoost/LightGBM từng vòng cây)."
        dataContext="Chuyển đổi linh hoạt giữa Toy Dataset và Real FICO HELOC (Train 6,000) · Mô hình thu nhỏ dùng để quan sát từng vòng lặp; bảng Benchmark 6 mô hình đầy đủ nằm ở Chương 08"
        source="live_simulation"
        firstSectionId="ch07-nr"
        sections={[
          { id: "ch07-nr", label: "Phòng 1: Newton-Raphson IRLS" },
          { id: "ch07-reg", label: "Phòng 2: Regularization & L-BFGS-B" },
          { id: "ch07-gbdt", label: "Phòng 3: XGBoost / LightGBM" },
          { id: "ch07-pedagogy", label: "Cơ chế toán học & Kiểm tra" },
        ]}
      />
      <p className="text-sm leading-relaxed">Chọn một phòng học rồi bấm <b>Tiếp</b> để theo dõi hệ số hoặc dự đoán cập nhật qua từng vòng lặp. Phòng học dùng cấu hình thu nhỏ để minh họa từng bước toán học; benchmark 6 mô hình đầy đủ trên Test (n=2,000) nằm ở Chương 08.</p>
      <div className="flex flex-wrap gap-2">
        {[
          { id: "nr", label: "1. Newton-Raphson IRLS & 3D Loss Surface" },
          { id: "reg", label: "2. L1/L2 Regularization & Non-Negative L-BFGS-B" },
          { id: "gbdt", label: "3. XGBoost / LightGBM từng cây" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              if (tab === t.id) return;
              setTrace(null);
              setTab(t.id as "nr" | "reg" | "gbdt");
              history.replaceState(null, "", "#ch07-"+t.id);
            }}
            className={`rounded-lg px-4 py-2 text-xs font-semibold border transition ${
              tab === t.id
                ? "bg-blue-600 text-white border-blue-600"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p role="alert">Chưa tải được mô phỏng. <button className="underline" onClick={()=>setRetry(v=>v+1)}>Thử lại</button></p>}
      {tab === "nr" && (
        <SectionCard
          id="ch07-nr"
          title="Hệ số thay đổi thế nào qua mỗi vòng Newton?"
          source={nrMode === "toy" ? "toy_demo" : "real_experiment"}
          allowFullscreen
        >
          <AlgorithmPlayer
            trace={trace}
            loading={!trace && !error}
            dark={dark}
            renderVisual={renderNrVisual}
            controlsSlot={
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <label className="block">
                  <span className="font-semibold">Dữ liệu</span>
                  <select
                    value={nrMode}
                    onChange={(e) => setNrMode(e.target.value as DatasetMode)}
                    className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                  >
                    <option value="toy">Toy Dataset (2D Decision Boundary rõ nét)</option>
                    <option value="real">Real FICO HELOC (WoE features)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-mono">L2 Regularization λ: {nrL2}</span>
                  <input type="range" min={0} max={20} step={1} value={nrL2} onChange={(e) => setNrL2(Number(e.target.value))} className="w-full mt-1" />
                </label>
              </div>
            }
          />
        </SectionCard>
      )}

      {tab === "reg" && (
        <SectionCard
          id="ch07-reg"
          title="So sánh L1 (Sparsity), L2 (Shrinkage) & L-BFGS-B Non-Negative WoE LR"
          source={regMode === "toy" ? "toy_demo" : "real_experiment"}
          allowFullscreen
        >
          <AlgorithmPlayer
            trace={trace}
            loading={!trace && !error}
            dark={dark}
            renderVisual={renderRegVisual}
            controlsSlot={
              <div className="grid gap-3 sm:grid-cols-3 text-xs">
                <label className="block">
                  <span className="font-semibold">Dữ liệu</span>
                  <select
                    value={regMode}
                    onChange={(e) => setRegMode(e.target.value as DatasetMode)}
                    className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                  >
                    <option value="real">Real FICO HELOC (Train)</option>
                    <option value="toy">Toy Dataset (+ biến nhiễu đa cộng tuyến)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-mono">L1 C (càng nhỏ càng thưa): {l1C}</span>
                  <input type="range" min={0.01} max={2} step={0.05} value={l1C} onChange={(e) => setL1C(Number(e.target.value))} className="w-full mt-1" />
                </label>
                <label className="block">
                  <span className="font-mono">L2 C: {l2C}</span>
                  <input type="range" min={0.05} max={5} step={0.1} value={l2C} onChange={(e) => setL2C(Number(e.target.value))} className="w-full mt-1" />
                </label>
              </div>
            }
          />
        </SectionCard>
      )}

      {tab === "gbdt" && (
        <SectionCard
          id="ch07-gbdt"
          title="Gradient Boosting · Theo dõi từng cây"
          source={gbdtMode === "toy" ? "toy_demo" : "real_experiment"}
          allowFullscreen
        >
          <AlgorithmPlayer
            trace={trace}
            loading={!trace && !error}
            dark={dark}
            renderVisual={renderGbdtVisual}
            controlsSlot={
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
                <label className="block">
                  <span className="font-semibold">Thuật toán</span>
                  <select
                    value={gbdtType}
                    onChange={(e) => setGbdtType(e.target.value as "lightgbm" | "xgboost")}
                    className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                  >
                    <option value="lightgbm">LightGBM (active bagging)</option>
                    <option value="xgboost">XGBoost (depth-wise)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold">Dữ liệu</span>
                  <select
                    value={gbdtMode}
                    onChange={(e) => setGbdtMode(e.target.value as DatasetMode)}
                    className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                  >
                    <option value="real">Real HELOC (2k Train / 1k Val)</option>
                    <option value="toy">Toy Dataset</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-mono">learning_rate η: {lr}</span>
                  <input type="range" min={0.01} max={0.3} step={0.01} value={lr} onChange={(e) => setLr(Number(e.target.value))} className="w-full mt-1" />
                </label>
                <label className="block">
                  <span className="font-mono">max_depth: {depth}</span>
                  <input type="range" min={2} max={6} step={1} value={depth} onChange={(e) => setDepth(Number(e.target.value))} className="w-full mt-1" />
                </label>
                <label className="block">
                  <span className="font-mono">n_estimators: {nTrees}</span>
                  <input type="range" min={10} max={70} step={5} value={nTrees} onChange={(e) => setNTrees(Number(e.target.value))} className="w-full mt-1" />
                </label>
              </div>
            }
          />
        </SectionCard>
      )}
      <SectionCard id="ch07-pedagogy" title="Vì sao các thuật toán học khác nhau?" source="real_experiment">
        <p className="mb-4 text-sm">Phòng học dùng Newton hai biến. Champion dùng hồi quy logistic với 13 biến. LightGBM chọn lá có độ lợi cao nhất, còn XGBoost trong ví dụ này phát triển theo tầng (depthwise) và cũng hỗ trợ lossguide.</p>
        <LessonFlow spec={LESSON_SPEC} dark={dark} />
      </SectionCard>

      <ChapterSummaryCard
        takeaways={[
          "Newton-Raphson IRLS tính đồng thời Gradient ∇ℓ = Xᵀ(p − y) và Hessian H = XᵀWX để nhảy tới nghiệm cực đại Log-Likelihood chỉ sau ~5–7 vòng (khớp statsmodels.Logit sai lệch max 4.48e-5).",
          "L2 co đều hệ số chống đa cộng tuyến, L1 đưa biến thừa về 0, còn L-BFGS-B với biên β ≥ 0 ngăn hệ số đảo dấu (khớp Champion 13 biến Val AUC 0.7825 / Test AUC 0.7950).",
          "XGBoost/LightGBM cộng dồn nhiều cây sửa sai trên log-odds (Initial margin → Tree 1 → Δ → Updated PD → Tree 2...), dễ overfit hơn trên 6,000 mẫu bureau (Overfit gap 0.0304–0.0419 vs 0.0147 của Scorecard).",
        ]}
        provenanceNote="Trace Newton-Raphson, Regularization và GBDT được backend thực thi trực tiếp từ src/credit_scorecard/math_reference.py (dòng 104–186) và modeling.py."
        tryYourself="Trong Phòng 1 (Newton-Raphson), tăng thanh L2 Regularization λ từ 0 lên 20 để thấy hệ số β co lại; ở Phòng 3, chuyển qua lại giữa XGBoost và LightGBM rồi bấm qua từng cây để xem công thức Gradient g_i, Hessian h_i và Split Gain."
        teachBack="Logistic Regression tìm bộ trọng số β trên 13 biến WoE bằng thuật toán Newton-Raphson dùng cả độ dốc (Gradient) lẫn độ cong (Hessian), nên chỉ cần 5–7 vòng là chạm đúng đáy toàn cục của hàm Log-Loss lồi. Trong khi đó, XGBoost và LightGBM dùng xấp xỉ Taylor bậc 2 để xây từng cây nối tiếp nhau sửa sai log-odds (trọng số lá w* = −G/(H+λ)): XGBoost mọc theo tầng (depth-wise, dừng bằng tổng Hessian min_child_weight), còn LightGBM mọc theo lá tốt nhất (leaf-wise, dùng Histogram 255 thùng và bật bagging bằng subsample_freq=1)."
        codeRefs={[
          { path: "src/credit_scorecard/math_reference.py:L93-L189", role: "stable_sigmoid(), logistic_gradient_and_hessian() & logistic_regression_mle_reference() (IRLS)" },
          { path: "src/credit_scorecard/modeling.py:L385-L488", role: "train_nonneg_constrained_woe_lr() (L-BFGS-B β ≥ 0) & tune_regularized_logistic() (L1/L2)" },
          { path: "src/credit_scorecard/modeling.py:L490-L540", role: "tune_and_train_lightgbm(): Optuna 5-Fold CV trên Train + active bagging subsample_freq=1" },
          { path: "src/credit_scorecard/modeling.py:L542-L582", role: "tune_and_train_xgboost(): Optuna 5-Fold CV với max_depth ∈ [2,5] & min_child_weight ∈ [5,40]" },
        ]}
        nextStep="Chương 08: Benchmark 6 mô hình trên Test (n=2,000), Confusion Matrix theo ngưỡng, Pairwise AUC và kiểm định Paired DeLong."
      />
    </div>
  );
}
