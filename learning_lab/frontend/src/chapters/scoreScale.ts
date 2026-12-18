import type { ScoredApplicantState } from "../context/CustomerJourneyContext";

// Python round(x, 0) in _scale_scorecard resolves ties to the even integer.
function roundPoints(value: number) {
  const lower = Math.floor(value);
  return value - lower === 0.5 && lower % 2 === 0 ? lower : Math.round(value);
}

export function scaleScore(
  scored: ScoredApplicantState,
  table: Record<string, unknown>[],
  pdo: number, refScore: number, refOdds: number,
) {
  const fitted = pdo === 20 && refScore === 600 && refOdds === 1;
  const factor = pdo / Math.LN2;
  const offset = refScore - factor * Math.log(refOdds);
  const nFeats = scored.breakdown.length;
  const { intercept } = scored;
  const convert = (contribution: number) =>
    offset / nFeats - (contribution + intercept / nFeats) * factor;
  let totalIntScore = 0;
  const rows = scored.breakdown.map((r) => {
    const exactPts = convert(r.logit_contribution);
    const points = fitted ? r.points : roundPoints(exactPts);
    const maximum = fitted ? r.max_possible_points : Math.max(
      points,
      ...table.filter(b => b.feature === r.feature).map(b => roundPoints(convert(Number(b.contribution)))),
    );
    const before = totalIntScore;
    totalIntScore += points;
    return {
      ...r, points, exactPts, before, after: totalIntScore,
      max_possible_points: maximum, point_deficit: maximum - points,
    };
  });
  const totals = rows.map(row => row.after);
  const min = Math.min(0, ...totals);
  const span = Math.max(1, Math.max(0, ...totals) - min);
  const exactScore = fitted ? scored.exact_continuous_score : offset - scored.logit * factor;
  return {
    factor, offset, intercept, nFeats, totalIntScore, exactScore,
    rows: rows.map(row => ({
      ...row,
      left: 100 * (Math.min(row.before, row.after) - min) / span,
      width: 100 * Math.abs(row.points) / span,
    })),
    roundingDiff: fitted ? scored.rounding_diff_pts : totalIntScore - exactScore,
  };
}
