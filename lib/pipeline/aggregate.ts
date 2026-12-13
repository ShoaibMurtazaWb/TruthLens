import type {
  ClaimVerdict,
  EvidenceItem,
  EvidenceSourceType,
  VerdictType,
} from '../types';

const SOURCE_WEIGHT: Record<EvidenceSourceType, number> = {
  factcheck: 3.0,
  wikipedia: 2.0,
  gdelt: 1.0,
};

export function aggregateVerdict(
  claimId: string,
  claim: string,
  evidence: EvidenceItem[],
  explanation: string,
  usedLlm: boolean,
): ClaimVerdict {
  let supportScore = 0;
  let refuteScore = 0;

  for (const item of evidence) {
    const weight = SOURCE_WEIGHT[item.source] * item.confidence;
    if (item.stance === 'supports') supportScore += weight;
    if (item.stance === 'refutes') refuteScore += weight;
  }

  const totalDirectional = supportScore + refuteScore;
  let verdict: VerdictType = 'unverified';
  let confidence = 0.25;

  if (totalDirectional >= 0.7) {
    const ratio = supportScore / totalDirectional;
    if (ratio >= 0.72) {
      verdict = 'supported';
      confidence = Math.min(0.96, 0.55 + Math.min(0.4, supportScore / 6));
    } else if (ratio <= 0.28) {
      verdict = 'refuted';
      confidence = Math.min(0.96, 0.55 + Math.min(0.4, refuteScore / 6));
    } else {
      verdict = 'mixed';
      confidence = Math.min(0.85, 0.45 + Math.min(0.35, totalDirectional / 8));
    }
  } else if (evidence.length > 0) {
    verdict = 'unverified';
    confidence = 0.35;
  }

  return {
    id: claimId,
    claim,
    verdict,
    confidence: Number(confidence.toFixed(2)),
    explanation,
    evidence,
    usedLlm,
    checkedAt: Date.now(),
    cached: false,
  };
}
