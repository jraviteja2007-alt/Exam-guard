import type { CandidateAnswer } from '@examguard/types';

/**
 * Computes remaining seconds from a server-authoritative end timestamp.
 */
export function computeRemainingSeconds(authorizedEndAt: Date | undefined, nowMs = Date.now()): number {
  if (!authorizedEndAt) return 0;
  return Math.max(0, Math.floor((authorizedEndAt.getTime() - nowMs) / 1000));
}

/**
 * Checks whether an online session has exceeded its authorized end window (with optional 5s in-flight grace).
 */
export function isSessionExpired(
  authorizedEndAt: Date | undefined,
  nowMs = Date.now(),
  graceMs = 5000,
): boolean {
  if (!authorizedEndAt) return false;
  return nowMs > authorizedEndAt.getTime() + graceMs;
}

/**
 * Deterministic Last-Write-Wins / Revision-Aware answer merge for offline sync and local cache recovery.
 * Returns { winner, conflictResolved } where conflictResolved=true if existing server answer was newer.
 */
export function mergeAnswerConflict(
  existing: CandidateAnswer | undefined,
  incoming: CandidateAnswer,
): { winner: CandidateAnswer; conflictResolved: boolean } {
  if (!existing) {
    return { winner: incoming, conflictResolved: false };
  }

  const existingTime = Date.parse(existing.updatedAt || '') || 0;
  const incomingTime = Date.parse(incoming.updatedAt || '') || 0;

  if (incomingTime > existingTime) {
    return { winner: incoming, conflictResolved: false };
  }
  if (incomingTime < existingTime) {
    return { winner: existing, conflictResolved: true };
  }

  // Equal timestamps: higher revisionCount wins
  if ((incoming.revisionCount ?? 0) >= (existing.revisionCount ?? 0)) {
    return { winner: incoming, conflictResolved: false };
  }
  return { winner: existing, conflictResolved: true };
}

export function mergeAnswerMapsPreferNewer(
  serverAnswers: Record<string, CandidateAnswer>,
  localAnswers: Record<string, CandidateAnswer>,
): Record<string, CandidateAnswer> {
  const merged: Record<string, CandidateAnswer> = { ...serverAnswers };
  for (const [qId, localAns] of Object.entries(localAnswers)) {
    merged[qId] = mergeAnswerConflict(merged[qId], localAns).winner;
  }
  return merged;
}
