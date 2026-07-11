import type { PlayerSummary } from '../types';

export function accuracyPercent(correct: number, attempts: number): number {
  if (attempts <= 0) return 0;
  return Math.round((correct / attempts) * 100);
}

function compareAccuracyDescending(
  aCorrect: number,
  aAttempts: number,
  bCorrect: number,
  bAttempts: number
): number {
  const aDenominator = aAttempts > 0 ? aAttempts : 1;
  const bDenominator = bAttempts > 0 ? bAttempts : 1;
  return (bCorrect * aDenominator) - (aCorrect * bDenominator);
}

export function compareRoundPlayers(a: PlayerSummary, b: PlayerSummary): number {
  return b.roundScore - a.roundScore
    || compareAccuracyDescending(a.roundScore, a.roundAttempts, b.roundScore, b.roundAttempts)
    || b.totalScore - a.totalScore
    || compareAccuracyDescending(a.totalScore, a.totalAttempts, b.totalScore, b.totalAttempts)
    || a.name.localeCompare(b.name);
}

export function compareFinalPlayers(a: PlayerSummary, b: PlayerSummary): number {
  return b.totalScore - a.totalScore
    || compareAccuracyDescending(a.totalScore, a.totalAttempts, b.totalScore, b.totalAttempts)
    || a.totalAttempts - b.totalAttempts
    || a.name.localeCompare(b.name);
}
