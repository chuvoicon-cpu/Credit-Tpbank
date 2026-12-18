import { useEffect, useMemo, useState } from "react";
import { scaleScore } from "./scoreScale";
import { ArrowLeftRight, RotateCcw, Search, Sliders } from "lucide-react";
import { fetchScorecardXaiBundle, postScoreApplicant } from "../api/client";
import { DataTable, KpiTile, SectionCard } from "../components/Common/Card";
import { ChartReadingGuide } from "../components/Charts/ChartReadingGuide";
import { DataSourceBadge } from "../components/Common/DataSourceBadge";
import { SentinelLegendStrip } from "../components/Common/SentinelCodeInfo";
import { KaTeXFormula } from "../components/Math/KaTeXFormula";
import { ChapterLearningHeader, ChapterSummaryCard } from "../components/Pedagogy/ChapterLearningBar";
import { LessonFlow, type LessonFlowSpec } from "../components/Pedagogy/LessonFlow";
import {
  ValueProvenanceDrawer,
  type ProvenanceLevel,
} from "../components/Visualizer/DataTransformationEngine";
import {
  useOptionalCustomerJourney,
  type ScoredApplicantState,
} from "../context/CustomerJourneyContext";
import type { ScorecardXaiBundle } from "../types/lab";

const LESSON_SPEC: LessonFlowSpec = {
  intuition:
    "Nhân viên tín dụng không thể đọc xác suất 0.1388 hay log-odds -1.825 cho khách hàng nghe. Thang điểm PDO biến log-odds thành một con số nguyên dễ hiểu (ví dụ 600–700 điểm), hễ tăng thêm đúng PDO điểm thì tỷ lệ An toàn / Vỡ nợ lại tăng gấp đôi.",
  realExample:
    "Trong configs/scorecard_config.yaml: PDO = 20, ref_score = 600, ref_odds = 1 (tức 1:1 = PD 50%). Khách ở 600 điểm có tỷ lệ Good:Bad = 1:1; lên 620 điểm là 2:1 (PD=33.3%); lên 640 điểm là 4:1 (PD=20.0%).",
  definition:
    "Factor = PDO / ln(2); Offset = ref_score - Factor·ln(ref_odds). Tổng điểm liên tục = Offset + Factor·ln((1-PD)/PD). Để tạo bảng điểm từng biến, Offset và Intercept β0 được chia đều cho n = 13 biến trước khi làm tròn thành số nguyên.",
  formulaLatex: String.raw`\mathrm{Factor}=\frac{\mathrm{PDO}}{\ln 2}, \quad \mathrm{Points}_{j,b}=\mathrm{round}\!\left(\frac{\mathrm{Offset}}{n} - \left(\beta_j \mathrm{WoE}_{j,b} + \frac{\beta_0}{n}\right)\cdot\mathrm{Factor}\right)`,
  symbols: [
    { sym: String.raw`\mathrm{PDO}`, desc: "Points to Double the Odds (= 20 điểm)." },
    { sym: String.raw`n`, desc: "Số biến của Scorecard (= 13)." },
    { sym: String.raw`\beta_0, \beta_j`, desc: "Hệ số chặn và độ dốc Logistic trên WoE." },
  ],
  manualCalc: [
    "Factor = 20 / ln(2) = 20 / 0.693147 = 28.8539.",
    "Offset = 600 - 28.8539 × ln(1) = 600.0.",
    "Nếu khách có PD = 20% → Odds(Good:Bad) = 0.8 / 0.2 = 4.0 → Score = 600 + 28.8539 × ln(4) = 600 + 40 = 640 điểm!",
    "Cận sai số làm tròn lý thuyết trên 13 biến = ±0.5 × 13 = ±6.5 điểm (thực tế trên Test chỉ max 2.90 điểm).",
  ],
  simulationRef:
    "Chọn một hồ sơ mẫu hoặc tự chỉnh 13 chỉ số ở Phòng Lab Chấm điểm Khách hàng bên dưới. Nhấn vào bất kỳ biến nào để truy ngược 7 cấp từ Điểm Cuối về Giá trị Gốc.",
  codePath: "src/skorecard/rescale/rescale.py",
  codeStart: 194,
  codeEnd: 241,
  helocResult:
    "Tương quan giữa điểm nguyên bảng Scorecard và điểm PDO liên tục đạt 0.999837 (Test), mean diff = -0.40 pts, max |diff| = 2.90 pts. Hàm ScoreCardPoints.transform() đã được vá lỗi khóa ordinal của WOEEncoder và báo lỗi ValueError nếu gặp bucket chưa ánh xạ.",
  businessMeaning:
    "Điểm cộng trừ từng biến cho phép giải thích tức thì: mỗi biến bị trừ bao nhiêu điểm so với giỏ tốt nhất của chính biến đó → chính là Adverse Reason Codes theo chuẩn ngân hàng.",
  commonPitfalls: [
    "Lệch khóa ordinal của category_encoders.WOEEncoder với bucket_id khiến bảng điểm gán sai WoE (đã được sửa trong repo).",
    "Âm thầm bỏ qua NaN khi tính tổng điểm (repo đã đặt skipna=False + raise ValueError).",
  ],
  quiz: {
    question:
      "Với PDO = 20, ref_score = 600 (tại Odds 1:1), nếu một khách hàng có điểm 660 thì tỷ lệ Good:Bad Odds và PD xấp xỉ là bao nhiêu?",
    options: [
      "Odds 4:1, PD = 20%",
      "Odds 8:1, PD = 1/9 ≈ 11.11%",
      "Odds 16:1, PD = 5.88%",
      "Odds 2:1, PD = 33.3%",
    ],
    correctIndex: 1,
    explanation:
      "660 = 600 + 3×20 → nhân đôi 3 lần từ 1:1 thành 2³:1 = 8:1 → PD = 1 / (1 + 8) = 11.11%.",
  },
};

export default function Ch09CreditScorecard({ dark }: { dark: boolean }) {
  const journey = useOptionalCustomerJourney();
  const [bundle, setBundle] = useState<ScorecardXaiBundle | null>(null);
  const [localInputs, setLocalInputs] = useState<Record<string, number>>({});
  const [localScored, setLocalScored] = useState<ScoredApplicantState | null>(null);
  const [filterFeat, setFilterFeat] = useState<string>("ALL");

  // What-if PDO Scaling parameters (repo defaults: 20 / 600 / 1)
  const [pdo, setPdo] = useState<number>(20);
  const [refScore, setRefScore] = useState<number>(600);
  const [refOdds, setRefOdds] = useState<number>(1);

  // Provenance Drawer state for clicking any feature's points
  const [selectedFeature, setSelectedFeature] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [request, setRequest] = useState(0);
  const [failedScore, setFailedScore] = useState(false);

  // Side-by-side 2-Applicant Comparison Mode (opt-in to keep default scoring crisp)
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareIdxA, setCompareIdxA] = useState(0);
  const [compareIdxB, setCompareIdxB] = useState(1);
  const [compareResA, setCompareResA] = useState<ScoredApplicantState | null>(null);
  const [compareResB, setCompareResB] = useState<ScoredApplicantState | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoadError(false);
    fetchScorecardXaiBundle().then((b) => {
      if (!alive) return;
      setBundle(b);
      if (b.scorecard.preset_applicants.length > 0 && Object.keys(localInputs).length === 0) {
        setLocalInputs(b.scorecard.preset_applicants[0].features);
      }
    }).catch(() => { if (alive) setLoadError(true); });
    return () => { alive = false; };
  }, [request]);

  const inputs =
    journey && Object.keys(journey.featureValues).length > 0 ? journey.featureValues : localInputs;

  const setInputVal = (col: string, val: number) => {
    if (journey) journey.updateFeatureValue(col, val);
    else setLocalInputs((prev) => ({ ...prev, [col]: val }));
  };

  useEffect(() => {
    if (journey) return;
    if (!bundle || Object.keys(localInputs).length === 0) return;
    let alive = true;
    setLocalScored(null);
    setFailedScore(false);
    postScoreApplicant({
      feature_values: localInputs,
      active_cutoff: bundle.meta.active_cutoff,
    }).then(data => {
      if (alive) setLocalScored(data as ScoredApplicantState);
    }).catch(() => { if (alive) setFailedScore(true); });
    return () => { alive = false; };
  }, [journey, localInputs, bundle, request]);

  const scored = journey ? journey.scored : localScored;

  useEffect(() => {
    if (!compareOpen || !bundle) return;
    const presets = bundle.scorecard.preset_applicants ?? [];
    const pA = presets[compareIdxA];
    const pB = presets[compareIdxB];
    if (!pA || !pB) return;
    let alive = true;
    setCompareLoading(true);
    Promise.all([
      postScoreApplicant({ feature_values: pA.features, active_cutoff: bundle.meta.active_cutoff }),
      postScoreApplicant({ feature_values: pB.features, active_cutoff: bundle.meta.active_cutoff }),
    ])
      .then(([resA, resB]) => {
        if (!alive) return;
        setCompareResA(resA as ScoredApplicantState);
        setCompareResB(resB as ScoredApplicantState);
        setCompareLoading(false);
      })
      .catch(() => {
        if (alive) setCompareLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [compareOpen, compareIdxA, compareIdxB, bundle]);

  // Live What-if PDO recalculation (never mutating backend artifacts)
  const isDefaultPdo = pdo === 20 && refScore === 600 && refOdds === 1;
  const whatIfPdo = useMemo(() =>
    scored?.breakdown?.length && bundle && Number.isFinite(scored.credit_score)
      ? scaleScore(scored, bundle.scorecard.points_table, pdo, refScore, refOdds)
      : null,
    [scored, bundle, pdo, refScore, refOdds]);
  const selectedRow = whatIfPdo?.rows.find(r => r.feature === selectedFeature);

  // Build 7-Level Value Provenance chain when user clicks a feature row
  const provenanceLevels: ProvenanceLevel[] = useMemo(() => {
    if (!selectedRow || !scored || !whatIfPdo || !bundle) return [];
    const bt = bundle.scorecard.bucket_tables?.[selectedRow.feature] ?? [];
    const matchedBucket = bt.find((b) => Number(b.bucket) === Number(selectedRow.bucket_id));
    const bBad = matchedBucket ? Math.round(Number(matchedBucket.Event ?? 0)) : null;
    const bGood = matchedBucket ? Math.round(Number(matchedBucket["Non-event"] ?? 0)) : null;
    const { exactPts, points: shownPts } = selectedRow;

    const simWarn = isDefaultPdo
      ? undefined
      : "Đang xem chế độ live_simulation (đã đổi tham số PDO / Base Score / Ref Odds so với cấu hình gốc 20 / 600 / 1).";

    return [
      {
        stage: "Cấp 7 · Tổng điểm Credit Score",
        label: isDefaultPdo ? "Tổng điểm Champion Scorecard" : "Tổng điểm Mô phỏng What-if PDO",
        value: `${isDefaultPdo ? scored.credit_score : whatIfPdo.totalIntScore} điểm`,
        formulaLatex: String.raw`\mathrm{Score} = \sum_{j=1}^{${whatIfPdo.nFeats}} \mathrm{Points}_j = ${isDefaultPdo ? scored.credit_score : whatIfPdo.totalIntScore}`,
        detail: isDefaultPdo
          ? `Điểm gốc ${scored.credit_score} so với ngưỡng ${scored.active_cutoff} → ${scored.cutoff_decision}.`
          : "Điểm mô phỏng chỉ minh họa cách đổi đơn vị. Quyết định và hạng rủi ro dùng điểm gốc.",
        inputs: {
          n_features: whatIfPdo.nFeats,
          exact_continuous_score: Number(whatIfPdo.exactScore.toFixed(2)),
          rounding_diff_pts: Number(whatIfPdo.roundingDiff.toFixed(2)),
        },
        sourceFile: "src/skorecard/rescale/rescale.py",
        functionName: "ScoreCardPoints.transform",
        lineRange: "L194-L241",
        datasetSplit: "Inference (Customer Profile)",
        sourceWarning: simWarn,
      },
      {
        stage: "Cấp 6 · Điểm thành phần của biến",
        label: `Điểm làm tròn của ${selectedRow.feature}`,
        value: `${shownPts} điểm`,
        formulaLatex: String.raw`\mathrm{Points}_j = \mathrm{round}\!\left(\frac{${whatIfPdo.offset.toFixed(2)}}{${whatIfPdo.nFeats}} - \left(${selectedRow.logit_contribution.toFixed(4)} + \frac{${whatIfPdo.intercept.toFixed(4)}}{${whatIfPdo.nFeats}}\right)\cdot ${whatIfPdo.factor.toFixed(4)}\right) = \mathrm{round}(${exactPts.toFixed(5)}) = ${shownPts}`,
        detail: `Điểm cao nhất của biến trên cùng thang trừ điểm hiện tại. Hụt ${selectedRow.max_possible_points} − ${shownPts} = ${selectedRow.point_deficit} điểm.`,
        nextUsage: `Cộng vào tổng trước đó → ${selectedRow.before} + ${shownPts} = ${selectedRow.after}`,
        inputs: {
          exact_points: Number(exactPts.toFixed(5)),
          max_possible_points: selectedRow.max_possible_points,
          point_deficit: selectedRow.point_deficit,
        },
        sourceFile: "src/skorecard/rescale/rescale.py",
        functionName: "ScoreCardPoints._build_points_table",
        lineRange: "L165-L193",
        datasetSplit: "Fitted on Train (n=6,000)",
        sourceWarning: simWarn,
      },
      {
        stage: "Cấp 5 · Tham số Quy đổi PDO",
        label: `PDO = ${pdo} · Ref Score = ${refScore} · Ref Odds = ${refOdds}:1`,
        value: `Factor = ${whatIfPdo.factor.toFixed(4)}`,
        formulaLatex: String.raw`\mathrm{Factor} = \frac{${pdo}}{\ln 2} = ${whatIfPdo.factor.toFixed(4)}, \qquad \mathrm{Offset} = ${refScore} - ${whatIfPdo.factor.toFixed(4)}\ln(${refOdds}) = ${whatIfPdo.offset.toFixed(2)}`,
        detail: `Mỗi khi điểm liên tục tăng thêm ${pdo} điểm, tỷ lệ Good:Bad Odds nhân đôi (×2).`,
        nextUsage: "Quy đổi đóng góp Log-Odds thành đơn vị điểm số",
        inputs: { pdo, ref_score: refScore, ref_odds: refOdds },
        sourceFile: "configs/scorecard_config.yaml",
        functionName: "scorecard_scaling",
        lineRange: "L25-L30",
        datasetSplit: "Policy Config",
        sourceWarning: simWarn,
      },
      {
        stage: "Cấp 4 · Đóng góp vào Log-Odds (β × WoE)",
        label: `Hệ số hồi quy β = ${selectedRow.coef.toFixed(4)}`,
        value: `${selectedRow.logit_contribution >= 0 ? "+" : ""}${selectedRow.logit_contribution.toFixed(4)}`,
        formulaLatex: String.raw`\beta_j \cdot \mathrm{WoE}_j = ${selectedRow.coef.toFixed(4)} \times (${selectedRow.woe.toFixed(4)}) = ${selectedRow.logit_contribution.toFixed(4)}`,
        detail: `Trong Logistic Regression trên WoE (ln(p_Bad/p_Good)), β > 0 đảm bảo WoE càng cao (rủi ro cao) → Log-Odds vỡ nợ càng tăng → điểm bị trừ càng nhiều.`,
        nextUsage: "Cộng vào phương trình tuyến tính Log-Odds z = β_0 + Σ β_j·WoE_j",
        inputs: { beta_j: Number(selectedRow.coef.toFixed(4)), woe_j: Number(selectedRow.woe.toFixed(4)) },
        sourceFile: "src/credit_scorecard/modeling.py",
        functionName: "train_champion_scorecard",
        lineRange: "L210-L275",
        datasetSplit: "Train (n=6,000)",
      },
      {
        stage: "Cấp 3 · Trọng số bằng chứng WoE (WOEEncoder)",
        label: `WoE đã khớp từ tập Train (không fit lại trên khách hàng mới)`,
        value: `${selectedRow.woe >= 0 ? "+" : ""}${selectedRow.woe.toFixed(4)}`,
        formulaLatex: String.raw`\mathrm{WoE} = \ln\!\left(\frac{p_{\text{Bad}}}{p_{\text{Good}}}\right) = ${selectedRow.woe.toFixed(4)}`,
        detail: `Mã hóa từ category_encoders.WOEEncoder (regularization=1.0) đã được học cố định trên 6,000 hồ sơ Train.`,
        nextUsage: "Nhân với hệ số β của mô hình Logistic Regression",
        inputs: { bucket_id: selectedRow.bucket_id, regularization: 1.0 },
        sourceFile: "src/credit_scorecard/modeling.py",
        functionName: "ChampionScorecard.woe_encoder_",
        lineRange: "L225-L248",
        datasetSplit: "Train (n=6,000)",
      },
      {
        stage: "Cấp 2 · Số lượng Good / Bad của giỏ trên tập Train",
        label: `Giỏ #${selectedRow.bucket_id}: ${selectedRow.bucket_label}`,
        value: bBad !== null && bGood !== null ? `${bBad} Bad · ${bGood} Good` : `Bucket #${selectedRow.bucket_id}`,
        detail:
          bBad !== null && bGood !== null
            ? `Trên 6,000 hồ sơ Train, có ${bBad} hồ sơ vỡ nợ và ${bGood} hồ sơ trả tốt rơi vào giỏ này (Bad Rate = ${((bBad / Math.max(1, bBad + bGood)) * 100).toFixed(2)}%).`
            : "Giỏ đặc biệt hoặc chưa có quan sát trên Train.",
        nextUsage: "Tra bảng WoE cố định của giỏ",
        inputs: bBad !== null && bGood !== null ? { train_bad: bBad, train_good: bGood, train_total: bBad + bGood } : undefined,
        sourceFile: "src/skorecard/pipeline/bucketing_process.py",
        functionName: "BucketingProcess.transform",
        lineRange: "L140-L185",
        datasetSplit: "Train (n=6,000)",
      },
      {
        stage: "Cấp 1 · Giá trị gốc của Khách hàng (Raw Value)",
        label: selectedRow.feature,
        value: String(selectedRow.raw_value),
        detail: `Hồ sơ khách hàng có giá trị thô ${selectedRow.feature} = ${selectedRow.raw_value} → rơi vào khoảng ${selectedRow.bucket_label}. Không hề dùng nhãn thực tế của khách hàng để tính điểm.`,
        nextUsage: "Ánh xạ qua bộ chia giỏ (BucketingProcess) đã khóa từ Train",
        inputs: { feature: selectedRow.feature, raw_value: selectedRow.raw_value, bucket: selectedRow.bucket_label },
        sourceFile: "learning_lab/backend/visualizers.py",
        functionName: "score_applicant",
        lineRange: "L590-L650",
        datasetSplit: "Inference (No Target Label)",
      },
    ];
  }, [selectedRow, scored, whatIfPdo, bundle, pdo, refScore, refOdds, isDefaultPdo]);

  if (loadError) return (
    <p role="alert">Không tải được bảng điểm. <button type="button" className="underline" onClick={() => setRequest(n => n + 1)}>Thử lại</button></p>
  );
  if (!bundle) {
    return <div className="p-6 text-xs font-mono text-slate-500">Đang tải bảng điểm Credit Scorecard...</div>;
  }

  const ptsRows =
    filterFeat === "ALL"
      ? bundle.scorecard.points_table
      : bundle.scorecard.points_table.filter((r) => r.feature === filterFeat);

  const uniqueFeats = Array.from(new Set(bundle.scorecard.points_table.map((r) => String(r.feature))));
  const scoreError = journey?.scoreError || (failedScore || (scored && !whatIfPdo) ? "Chưa có điểm cho hồ sơ này." : null);
  const approveFlag = scored && String(scored.cutoff_decision).toUpperCase() === "APPROVE";

  return (
    <div className="space-y-12">
      <ChapterLearningHeader
        chapterId="ch09"
        objective="Nắm trọn chuỗi chuyển đổi Raw Feature → Bucket → WoE → β×WoE → Log-Odds → PD → PDO Scaling → Credit Score nguyên, truy ngược 7 cấp mọi điểm thành phần và so sánh trực tiếp 2 khách hàng cạnh nhau."
        dataContext="Champion Scorecard thực tế (13 biến, PDO=20, Ref=600, Odds=1:1) · Hỗ trợ mô phỏng đổi thang PDO và so sánh 2 hồ sơ"
        source={isDefaultPdo ? "real_experiment" : "live_simulation"}
        firstSectionId="ch09-lab"
        sections={[
          { id: "ch09-lab", label: "Chấm điểm & Truy ngược 7 cấp" },
          { id: "ch09-compare", label: "So sánh 2 hồ sơ cạnh nhau" },
          { id: "ch09-pedagogy", label: "Chuỗi giảng PDO & Kiểm tra" },
          { id: "ch09-table", label: "Bảng điểm 13 biến & Kiểm toán làm tròn" },
        ]}
      />

      <SectionCard
        id="ch09-lab"
        title="Từ hồ sơ đến điểm tín dụng"
        subtitle="Thử đổi một chỉ số để xem rủi ro thay đổi. Sau đó kéo thanh PDO để đổi thang đo và quan sát xác suất vỡ nợ."
        source={isDefaultPdo ? "real_experiment" : "live_simulation"}
        allowFullscreen
      >
        {/* Preset Selector + Pinned Journey Sync */}
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <label htmlFor="score-preset" className="block text-xs font-semibold mb-1.5">
              Chọn hồ sơ mẫu từ tập Test
            </label>
            <select
              id="score-preset"
              value={journey ? journey.presetIdx : undefined}
              onChange={(e) => {
                const idx = Number(e.target.value);
                if (journey) journey.selectPreset(idx);
                else {
                  const found = bundle.scorecard.preset_applicants[idx];
                  if (found) setLocalInputs(found.features);
                }
              }}
              className="w-full max-w-full sm:w-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono"
            >
              {bundle.scorecard.preset_applicants.map((p, idx) => (
                <option key={p.test_row_index} value={idx}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Áp dụng quy tắc đã fit từ Train · Không dùng nhãn thực tế để chấm điểm
          </div>
        </div>

        {/* 13 Editable Customer Features */}
        <details className="mb-4 text-sm">
          <summary className="cursor-pointer font-semibold">Chỉnh các chỉ số của khách hàng ({Object.keys(inputs).length})</summary>
          <div className="my-2.5">
            <SentinelLegendStrip compact title="Ý nghĩa 3 nút mã âm (-9, -8, -7) bên dưới mỗi biến" />
          </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 mb-5">
          {Object.entries(inputs).map(([col, val]) => (
            <div
              key={col}
              className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 bg-slate-50/70 dark:bg-slate-800/30"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                <span className="font-semibold truncate" title={col}>
                  {col}
                </span>
                <input
                  aria-label={col}
                  type="number"
                  value={val}
                  onChange={(e) => setInputVal(col, Number(e.target.value))}
                  className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-right font-mono text-xs"
                />
              </div>
              <div className="mt-1 flex gap-1">
                {[-9, -8, -7].map((code) => (
                  <button
                    key={code}
                    aria-label={`${col} = ${code}`}
                    title={
                      code === -9
                        ? "-9: Không có hồ sơ tín dụng tại Bureau (Thin-file)"
                        : code === -8
                          ? "-8: Không có tài khoản/truy vấn hợp lệ để tính"
                          : "-7: Sự kiện chưa từng xảy ra / Không áp dụng"
                    }
                    type="button"
                    onClick={() => setInputVal(col, code)}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-mono border ${
                      val === code
                        ? "bg-amber-500 text-white border-amber-500"
                        : "border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-200/60"
                    }`}
                  >
                    {code}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        </details>

        {scoreError ? (
          <p role="alert" className="mb-4 text-sm">{scoreError} <button type="button" className="underline" onClick={journey?.retryScore ?? (() => setRequest(n => n + 1))}>Thử lại</button></p>
        ) : !whatIfPdo ? <p role="status">Đang chấm điểm hồ sơ…</p> : null}
        {scored && whatIfPdo && (
          <section aria-label="Chính sách trên thang gốc" className="space-y-2 mb-5">
            <h3 className="font-semibold">1. Chính sách trên thang gốc · PDO 20, mốc 600 tại tỷ lệ 1:1</h3>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <KpiTile label="Điểm gốc" value={scored.credit_score} tone="accent" />
              <KpiTile label="Xác suất vỡ nợ (PD)" value={(scored.pd * 100).toFixed(2) + "%"} hint={`Log-odds = ${scored.logit.toFixed(4)}`} />
              <KpiTile label="Theo ngưỡng kinh tế" value={scored.cutoff_decision} tone={approveFlag ? "good" : "bad"}
                hint={`${scored.credit_score} ${approveFlag ? "≥" : "<"} ${scored.active_cutoff}`} />
              <KpiTile label="Theo hạng rủi ro" value={`${scored.risk_grade} (${scored.risk_grade_policy})`} />
            </div>
            {scored.top_reason_codes && <details className="text-sm">
              <summary className="cursor-pointer">Biến hụt điểm nhiều nhất trên thang gốc</summary>
              <p className="break-words">{scored.top_reason_codes}</p>
            </details>}
          </section>
        )}

        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 mb-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0f4c81] dark:text-sky-400">
              <Sliders className="h-3.5 w-3.5" />
              2. Thử đổi thang điểm
              <DataSourceBadge source={isDefaultPdo ? "real_experiment" : "live_simulation"} />
            </div>
            {!isDefaultPdo && (
              <button
                type="button"
                onClick={() => {
                  setPdo(20);
                  setRefScore(600);
                  setRefOdds(1);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-[11px] font-medium"
              >
                <RotateCcw className="h-3 w-3" />
                Về cấu hình Repo (20 / 600 / 1)
              </button>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-3 text-xs font-mono">
            <label className="space-y-1 block">
              <div className="flex justify-between">
                <span>PDO (điểm nhân đôi Odds):</span>
                <strong>{pdo}</strong>
              </div>
              <input
                type="range"
                min={10}
                max={50}
                step={5}
                value={pdo}
                onChange={(e) => setPdo(Number(e.target.value))}
                className="w-full"
              />
            </label>
            <label className="space-y-1 block">
              <div className="flex justify-between">
                <span>Base Score (ref_score):</span>
                <strong>{refScore}</strong>
              </div>
              <input
                type="range"
                min={500}
                max={700}
                step={20}
                value={refScore}
                onChange={(e) => setRefScore(Number(e.target.value))}
                className="w-full"
              />
            </label>
            <label className="space-y-1 block">
              <div className="flex justify-between">
                <span>Ref Odds (Good:Bad):</span>
                <strong>{refOdds}:1</strong>
              </div>
              <input
                type="range"
                min={0.5}
                max={4}
                step={0.5}
                value={refOdds}
                onChange={(e) => setRefOdds(Number(e.target.value))}
                className="w-full"
              />
            </label>
          </div>
          {whatIfPdo && (
            <div className="overflow-x-auto rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 px-3 py-2 text-xs">
              <KaTeXFormula
                block
                latex={String.raw`\mathrm{Factor}=\frac{${pdo}}{\ln 2}=${whatIfPdo.factor.toFixed(4)}, \quad \mathrm{Offset}=${refScore}-${whatIfPdo.factor.toFixed(4)}\ln(${refOdds})=${whatIfPdo.offset.toFixed(2)}, \quad \mathrm{Score}_{\text{exact}}=${whatIfPdo.exactScore.toFixed(2)}`}
              />
            </div>
          )}
        </div>

        {scored && whatIfPdo && (
          <div className="space-y-5">
            <section aria-label={isDefaultPdo ? "Thang gốc" : "Thang mô phỏng"} className="rounded-xl border border-sky-200 dark:border-sky-800 p-4 text-sm space-y-2">
              <h3 className="text-lg font-semibold">{isDefaultPdo ? "Thang gốc" : "Thang mô phỏng"} · {whatIfPdo.totalIntScore} điểm</h3>
              {!isDefaultPdo && <p>Vẫn là hồ sơ có PD {(scored.pd * 100).toFixed(2)}%. Không áp ngưỡng hay xếp hạng cho thang mô phỏng.</p>}
              <p>Điểm liên tục ≈ {whatIfPdo.offset.toFixed(2)} − {whatIfPdo.factor.toFixed(4)} × ({scored.logit.toFixed(4)}) ≈ {whatIfPdo.exactScore.toFixed(2)}.</p>
              <p>Chia đều phần điểm nền và hệ số chặn cho {whatIfPdo.nFeats} biến. Làm tròn từng biến rồi cộng nên tổng lệch {whatIfPdo.roundingDiff.toFixed(2)} điểm so với điểm liên tục.</p>
              <details>
                <summary className="cursor-pointer font-semibold">Tính thử điểm của biến đầu tiên</summary>
                <ol className="mt-2 list-decimal pl-5 space-y-1">
                  <li>{whatIfPdo.rows[0].feature} = {whatIfPdo.rows[0].raw_value} thuộc giỏ {whatIfPdo.rows[0].bucket_label}.</li>
                  <li>Nhân hệ số với WoE → {whatIfPdo.rows[0].coef.toFixed(4)} × ({whatIfPdo.rows[0].woe.toFixed(4)}) ≈ {whatIfPdo.rows[0].logit_contribution.toFixed(4)}.</li>
                  <li>Quy đổi → {whatIfPdo.offset.toFixed(2)} / {whatIfPdo.nFeats} − ({whatIfPdo.rows[0].logit_contribution.toFixed(4)} + ({whatIfPdo.intercept.toFixed(4)}) / {whatIfPdo.nFeats}) × {whatIfPdo.factor.toFixed(4)} ≈ {whatIfPdo.rows[0].exactPts.toFixed(4)}.</li>
                  <li>Làm tròn thành {whatIfPdo.rows[0].points} điểm rồi cộng với các biến còn lại.</li>
                </ol>
              </details>
              <p className="font-mono text-sm">{whatIfPdo.rows.map(r => r.points < 0 ? `(${r.points})` : r.points).join(" + ")} = <strong>{whatIfPdo.totalIntScore}</strong></p>
            </section>

            {/* 13-Feature Score Contribution Waterfall (Clickable for 7-Level Provenance) */}
            <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    3. Cộng dồn từng biến · {isDefaultPdo ? "thang gốc" : "thang mô phỏng"}
                  </div>
                  <p className="text-sm">Mỗi thanh bắt đầu ở tổng trước đó. Điểm dương đi sang phải, điểm âm sang trái. Chọn một dòng để xem phép tính từ giá trị gốc đến điểm.</p>
                </div>
              </div>
              <div className="grid grid-cols-[minmax(0,2fr)_3fr_4rem] sm:grid-cols-[minmax(0,2fr)_3fr_5rem_5rem] gap-x-3 px-2 text-xs font-semibold">
                <span>Biến</span><span>Điểm cộng dồn</span><span className="text-right">Tổng</span><span className="hidden sm:block text-right">Hụt</span>
              </div>
              {whatIfPdo.rows.map(r => (
                <button
                  type="button"
                  key={r.feature}
                  aria-label={`Truy ngược ${r.feature}`}
                  onClick={() => {
                    setSelectedFeature(r.feature);
                    journey?.setTrackedFeature(r.feature);
                  }}
                  className="w-full grid grid-cols-[minmax(0,2fr)_3fr_4rem] sm:grid-cols-[minmax(0,2fr)_3fr_5rem_5rem] items-center gap-x-3 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-950 text-left px-2 py-1.5 text-xs sm:text-sm tabular-nums"
                >
                  <span className="flex items-center gap-1 break-all text-sky-800 dark:text-sky-300"><Search className="h-3 w-3 shrink-0" />{r.feature}</span>
                  <span className="relative h-5 bg-slate-100 dark:bg-slate-800 rounded">
                    <span className={`absolute h-full rounded-sm ${r.points < 0 ? "bg-rose-600" : "bg-sky-700 dark:bg-sky-500"}`} style={{
                      left: `${r.left}%`,
                      width: `${r.width}%`,
                    }} />
                    <span className="absolute font-semibold text-xs leading-5" style={r.left + r.width < 75
                      ? { left: `calc(${r.left + r.width}% + 4px)` }
                      : { right: `calc(${100 - r.left}% + 4px)` }}>{r.points > 0 ? "+" : ""}{r.points}</span>
                  </span>
                  <strong className="text-right">{r.after}</strong>
                  <span className="hidden sm:block text-right">{r.point_deficit}</span>
                </button>
              ))}
              <p className="text-xs">Hụt = điểm của giỏ cao nhất − điểm của giỏ hiện tại, tính riêng cho từng biến trên cùng thang.</p>
              <ChartReadingGuide
                guide={{
                  howToRead: `Biểu đồ thác nước ngang cộng dồn điểm từng biến từ trên xuống dưới. Mỗi thanh xanh dương nối tiếp từ tổng tích lũy của dòng trên đi sang phải (cộng điểm); cột "Tổng" là điểm tích lũy sau khi cộng xong biến đó; cột "Hụt" là khoảng cách so với giỏ điểm tốt nhất của riêng biến ấy.`,
                  whatToLookFor: `Tìm các dòng có cột "Hụt" lớn nhất (đây chính là các Adverse Reason Codes giải thích vì sao khách hàng không đạt điểm tối đa). Bấm trực tiếp vào bất kỳ dòng biến nào để mở ngăn Truy ngược 7 cấp từ Điểm → PDO → β×WoE → Giỏ → Giá trị thô.`,
                  takeaway: `Thay vì mô hình hộp đen, toàn bộ điểm tín dụng chỉ là phép cộng 13 số nguyên mà nhân viên tín dụng có thể kiểm tra lại bằng máy tính bỏ túi trong vài giây.`,
                }}
              />
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard id="ch09-pedagogy" title="Chuỗi giảng 12 bước: Thang điểm PDO & Giải mã Điểm số" source="real_experiment">
        <LessonFlow spec={LESSON_SPEC} dark={dark} />
      </SectionCard>

      <SectionCard
        id="ch09-table"
        title="Bảng điểm gốc PDO 20 (13 Biến + Intercept) & Kiểm toán Làm tròn"
        source="real_experiment"
        actions={
          <select
            value={filterFeat}
            onChange={(e) => setFilterFeat(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-mono"
          >
            <option value="ALL">Tất cả biến ({bundle.scorecard.points_table.length} dòng)</option>
            {uniqueFeats.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        }
      >
        <div className="grid gap-3 sm:grid-cols-4 mb-4">
          <KpiTile label="Test Score–Exact Corr" value={bundle.scorecard.rounding_test.score_exact_corr} tone="good" />
          <KpiTile
            label="Test Max |Diff|"
            value={`${bundle.scorecard.rounding_test.max_abs_diff_pts} pts`}
            hint="Cận lý thuyết ±6.5 pts"
          />
          <KpiTile label="Val Max |Diff|" value={`${bundle.scorecard.rounding_val.max_abs_diff_pts} pts`} />
          <KpiTile label="Mean Diff (Test)" value={`${bundle.scorecard.rounding_test.mean_diff_pts} pts`} />
        </div>
        <DataTable rows={ptsRows} maxRows={80} />
      </SectionCard>

      {/* Side-by-Side 2-Applicant Comparison Mode */}
      {(bundle.scorecard.preset_applicants?.length ?? 0) >= 2 && (
        <SectionCard
          id="ch09-compare"
          title="So sánh 2 Hồ sơ Khách hàng Cạnh nhau (Side-by-Side Applicant Comparison)"
          subtitle="Chọn 2 hồ sơ Test bất kỳ để đối chiếu trực tiếp Raw Value, điểm từng biến, tổng Credit Score, PD, Risk Grade và quyết định Cutoff ≥ 640"
          source="real_experiment"
          actions={
            <button
              type="button"
              onClick={() => setCompareOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0f4c81] dark:border-sky-400 bg-[#0f4c81] dark:bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-950"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              {compareOpen ? "Thu gọn so sánh" : "Mở chế độ so sánh 2 khách hàng"}
            </button>
          }
        >
          {!compareOpen ? (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Nhấn <strong>&ldquo;Mở chế độ so sánh 2 khách hàng&rdquo;</strong> để chấm song song hai hồ sơ (ví dụ: Prime Approval vs High-Risk Reject hoặc Thin-File) và thấy rõ biến nào tạo ra chênh lệch điểm lớn nhất.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <label className="block">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">Khách hàng A</span>
                  <select
                    value={compareIdxA}
                    onChange={(e) => setCompareIdxA(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
                  >
                    {bundle.scorecard.preset_applicants.map((p, idx) => (
                      <option key={`cmpA-${p.test_row_index}`} value={idx}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-rose-700 dark:text-rose-300">Khách hàng B</span>
                  <select
                    value={compareIdxB}
                    onChange={(e) => setCompareIdxB(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
                  >
                    {bundle.scorecard.preset_applicants.map((p, idx) => (
                      <option key={`cmpB-${p.test_row_index}`} value={idx}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {compareLoading || !compareResA || !compareResB ? (
                <p role="status" className="text-xs font-mono text-slate-500">Đang chấm điểm song song 2 hồ sơ...</p>
              ) : (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[
                      { tag: "Hồ sơ A", data: compareResA, accent: "border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20" },
                      { tag: "Hồ sơ B", data: compareResB, accent: "border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20" },
                    ].map(({ tag, data, accent }) => (
                      <div key={tag} className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${accent}`}>
                        <div className="flex items-center justify-between">
                          <span className="font-bold">{tag}</span>
                          <span className="font-mono font-bold text-base">{data.credit_score} điểm</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                          <div>PD: <strong>{(data.pd * 100).toFixed(2)}%</strong></div>
                          <div>Grade: <strong>{data.risk_grade}</strong></div>
                          <div>Cutoff: <strong>{data.cutoff_decision}</strong></div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 px-3 py-2 text-xs font-mono">
                    Chênh lệch tổng (A − B): <strong>{compareResA.credit_score - compareResB.credit_score >= 0 ? "+" : ""}{compareResA.credit_score - compareResB.credit_score} điểm</strong>{" "}
                    · Chênh lệch PD: <strong>{((compareResA.pd - compareResB.pd) * 100).toFixed(2)} điểm %</strong>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-xs font-mono border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-[11px] font-sans text-slate-500">
                          <th className="px-2.5 py-2 text-left">Biến (13 Champion)</th>
                          <th className="px-2 py-2 text-right">Raw A</th>
                          <th className="px-2 py-2 text-right">Điểm A</th>
                          <th className="px-2 py-2 text-right">Raw B</th>
                          <th className="px-2 py-2 text-right">Điểm B</th>
                          <th className="px-2.5 py-2 text-right">Δ Điểm (A − B)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {compareResA.breakdown.map((rowA) => {
                          const rowB = compareResB.breakdown.find((x) => x.feature === rowA.feature);
                          const diff = rowA.points - (rowB?.points ?? 0);
                          return (
                            <tr key={rowA.feature} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                              <td className="px-2.5 py-1.5 font-semibold">{rowA.feature}</td>
                              <td className="px-2 py-1.5 text-right">{rowA.raw_value}</td>
                              <td className="px-2 py-1.5 text-right">{rowA.points}</td>
                              <td className="px-2 py-1.5 text-right">{rowB?.raw_value ?? "—"}</td>
                              <td className="px-2 py-1.5 text-right">{rowB?.points ?? "—"}</td>
                              <td className={`px-2.5 py-1.5 text-right font-bold ${diff > 0 ? "text-emerald-600 dark:text-emerald-400" : diff < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-400"}`}>
                                {diff > 0 ? `+${diff}` : diff}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </SectionCard>
      )}

      <ChapterSummaryCard
        takeaways={[
          "Thang PDO biến Log-Odds thành điểm nguyên cộng tính: tăng thêm 20 điểm liên tục = nhân đôi tỷ lệ Good:Bad Odds (600 → 1:1, 620 → 2:1, 640 → 4:1).",
          "Đổi PDO / Base Score / Ref Odds chỉ đổi đơn vị hiển thị, KHÔNG thay đổi PD hay thứ tự rủi ro của khách hàng — chính sách gốc luôn bám theo thang chuẩn 20/600/1.",
          "Sai số làm tròn điểm nguyên so với điểm liên tục rất nhỏ (Test corr = 0.999837, max |diff| = 2.90 pts < cận lý thuyết ±6.5 pts), nhưng vẫn có thể dịch 6 hồ sơ sát biên 640 (giải thích ở Chương 10).",
        ]}
        provenanceNote="Click vào bất kỳ biến nào trong biểu đồ Cộng dồn từng biến để mở ValueProvenanceDrawer truy ngược 7 cấp kèm file/hàm/dòng code thực tế."
        tryYourself="Mở chế độ So sánh 2 hồ sơ hoặc chỉnh ExternalRiskEstimate sang -9 để xem hồ sơ chuyển ngay sang giỏ Thin-File và bị trừ điểm ra sao."
        teachBack="Thay vì nói khách hàng có log-odds = −1.39, ngân hàng quy đổi sang thang điểm quen thuộc bằng PDO (Points to Double the Odds): với chuẩn repo (PDO = 20, điểm gốc 600 ứng với tỷ lệ Good:Bad = 1:1), cứ tăng thêm 20 điểm liên tục thì tỷ lệ Good:Bad nhân đôi (620 là 2:1, 640 là 4:1 tức PD = 20%). Điểm từng biến được làm tròn nguyên để nhân viên tín dụng chỉ cần cộng 13 số nguyên lại là ra Credit Score — sai số làm tròn rất nhỏ (tương quan 0.999837 với điểm liên tục)."
        codeRefs={[
          { path: "src/skorecard/rescale/rescale.py:L63-L241", role: "ScoreCardPoints & _scale_scorecard(): chia đều Offset/Intercept cho 13 biến và làm tròn nguyên" },
          { path: "src/credit_scorecard/math_reference.py:L382-L402", role: "pdo_scaling_reference(): kiểm chứng công thức Factor = PDO/ln(2) và Offset" },
          { path: "configs/scorecard_config.yaml:L25-L31", role: "Cấu hình pdo=20, ref_score=600, ref_odds=1" },
        ]}
        nextStep="Chương 10: Hiệu chuẩn PD (Calibration), dịch chuyển Prior (50% → 5%) và đồng bộ hóa bài toán Kinh tế Học trên điểm nguyên."
      />

      {/* 7-Level Score Provenance Drawer */}
      <ValueProvenanceDrawer
        open={Boolean(selectedRow)}
        title={selectedRow ? `Truy ngược Điểm: ${selectedRow.feature}` : ""}
        subtitle={
          selectedRow
            ? `Raw = ${selectedRow.raw_value} → ${selectedRow.bucket_label} → ${selectedRow.points} điểm`
            : undefined
        }
        levels={provenanceLevels}
        onClose={() => setSelectedFeature(null)}
      />
    </div>
  );
}
