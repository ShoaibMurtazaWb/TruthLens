import type {
  ClaimType,
  ClaimVerdict,
  EvidenceItem,
  EvidenceSourceType,
  VerdictType,
} from '../types';
import type { AiPrecheckResult } from './precheck';

const SOURCE_WEIGHT: Record<EvidenceSourceType, number> = {
  factcheck: 3.0,
  wikipedia: 2.0,
  gdelt: 1.0,
};

/**
 * Aggregates weighted evidence into a consistent 0%–100% truth scale:
 * - 0%–25%: Refuted (False)
 * - 50%: Unverified or Mixed
 * - 75%–100%: Supported (True)
 */
export function aggregateVerdict(
  claimId: string,
  claim: string,
  evidence: EvidenceItem[],
  explanation: string,
  usedLlm: boolean,
  claimType: ClaimType = 'current_event',
  precheck?: AiPrecheckResult | null,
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
  let truthScore = 0.5; // 50% = Unverified

  if (totalDirectional >= 0.7) {
    const ratio = supportScore / totalDirectional;
    if (ratio >= 0.72) {
      verdict = 'supported';
      // Encyclopedic facts only need 1 strong Wikipedia confirmation (score ~1.8–2.0) to reach 95–100%
      const divisor = claimType === 'encyclopedic' ? 1.85 : 4.5;
      const strength = Math.min(1, supportScore / divisor);
      truthScore = 0.75 + 0.25 * strength;
    } else if (ratio <= 0.28) {
      verdict = 'refuted';
      const divisor = claimType === 'encyclopedic' ? 1.85 : 4.5;
      const strength = Math.min(1, refuteScore / divisor);
      truthScore = 0.25 * (1 - strength);
    } else {
      verdict = 'mixed';
      truthScore = 0.5;
    }
  } else if (
    precheck &&
    precheck.initialAssessment !== 'uncertain' &&
    (precheck.claimType === 'encyclopedic' || precheck.confidence >= 0.88)
  ) {
    if (precheck.initialAssessment === 'likely_true') {
      verdict = 'supported';
      truthScore = 0.75 + 0.25 * precheck.confidence;
    } else {
      verdict = 'refuted';
      truthScore = 0.25 * (1 - precheck.confidence);
    }
  }

  return {
    id: claimId,
    claim,
    verdict,
    claimType,
    confidence: Number(truthScore.toFixed(2)),
    explanation,
    evidence,
    usedLlm,
    checkedAt: Date.now(),
    cached: false,
  };
}
