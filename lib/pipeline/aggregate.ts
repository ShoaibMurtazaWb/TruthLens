import type {
  ClaimType,
  ClaimVerdict,
  EvidenceItem,
  EvidenceSourceType,
  EvidenceSourceStatus,
  VerdictType,
} from '../types';

const SOURCE_WEIGHT: Record<EvidenceSourceType, number> = {
  factcheck: 3.0,
  wikipedia: 2.0,
  gdelt: 1.0,
};

// Source weights and thresholds are decision heuristics, not calibrated probabilities.
export function aggregateVerdict(
  claimId: string,
  claim: string,
  evidence: EvidenceItem[],
  explanation: string,
  usedLlm: boolean,
  claimType: ClaimType = 'current_event',
  sourceStatuses: EvidenceSourceStatus[] = [],
  retrievedEvidenceCount = evidence.length,
  excludedEvidenceCount = 0,
): ClaimVerdict {
  let supportScore = 0;
  let refuteScore = 0;

  for (const item of evidence) {
    if (item.relevance === 'context') continue;
    const weight = SOURCE_WEIGHT[item.source] * item.confidence;
    if (item.stance === 'supports') supportScore += weight;
    if (item.stance === 'refutes') refuteScore += weight;
  }

  const totalDirectional = supportScore + refuteScore;
  let verdict: VerdictType = 'unverified';

  if (totalDirectional >= 0.7) {
    const ratio = supportScore / totalDirectional;
    if (ratio >= 0.72) {
      verdict = 'supported';
    } else if (ratio <= 0.28) {
      verdict = 'refuted';
    } else {
      verdict = 'mixed';
    }
  }

  return {
    id: claimId,
    claim,
    verdict,
    claimType,
    explanation,
    evidence,
    sourceStatuses,
    retrievedEvidenceCount,
    excludedEvidenceCount,
    usedLlm,
    checkedAt: Date.now(),
    cached: false,
  };
}
