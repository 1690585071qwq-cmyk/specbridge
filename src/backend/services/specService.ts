import { createHash } from 'node:crypto';
import type { AcceptanceCriterion, ActionSource, DevSyncLog, SpecBridgeRecord } from '../../shared/contracts';

const largestCriterionIds = new WeakMap<SpecBridgeRecord, number>();
const evidenceDigestsByCriterion = new WeakMap<AcceptanceCriterion, string[]>();

export function calculateReadinessScore(description: string, record: SpecBridgeRecord): number {
  const { acceptanceCriteria, devSyncLogs, refinedSummary } = record;
  let score = 0;

  if ([...description.trim()].length >= 30) {
    score += 25;
  }
  if (refinedSummary.trim()) {
    score += 15;
  }
  if (acceptanceCriteria.length >= 2) {
    score += 25;
  }
  if (acceptanceCriteria.length > 0) {
    const completed = acceptanceCriteria.filter((criterion) => criterion.done).length;
    score += Math.round((25 * completed) / acceptanceCriteria.length);
  }

  // The caller can calculate a score before the storage service orders the logs.
  let newestLog: DevSyncLog | undefined;
  let newestTimestamp = Number.NEGATIVE_INFINITY;
  for (const log of devSyncLogs) {
    const timestamp = Date.parse(log.syncedAt);
    if (timestamp > newestTimestamp) {
      newestLog = log;
      newestTimestamp = timestamp;
    }
  }
  if (newestLog && !newestLog.risks.some((risk) => risk.trim())) {
    score += 10;
  }

  return score;
}

export function addAcceptanceCriterion(
  record: SpecBridgeRecord,
  text: string,
  source: ActionSource,
  timestamp: string,
): AcceptanceCriterion {
  const largestId = largestCriterionIds.get(record) ?? rememberLargestAcceptanceCriterionId(record);
  const id = largestId + 1;
  largestCriterionIds.set(record, id);

  return {
    id: `AC-${id}`,
    text,
    done: false,
    updatedBy: source,
    updatedAt: timestamp,
  };
}

// Keep previously issued IDs private so a deleted criterion cannot share an ID with a later one.
export function rememberLargestAcceptanceCriterionId(record: SpecBridgeRecord, persistedId = 0): number {
  let largestId = Math.max(persistedId, largestCriterionIds.get(record) ?? 0);
  for (const criterion of record.acceptanceCriteria) {
    const match = /^AC-(\d+)$/.exec(criterion.id);
    if (match) {
      largestId = Math.max(largestId, Number(match[1]));
    }
  }

  largestCriterionIds.set(record, largestId);
  return largestId;
}

function evidenceDigest(evidence: string): string {
  return createHash('sha256').update(evidence).digest('hex');
}

// Old records store a single evidence string. Treat it as the first entry in the AC's history.
export function rememberEvidenceDigests(criterion: AcceptanceCriterion, persisted?: string[]): string[] {
  const digests = persisted ?? evidenceDigestsByCriterion.get(criterion)
    ?? (criterion.evidence ? [evidenceDigest(criterion.evidence)] : []);
  evidenceDigestsByCriterion.set(criterion, digests);
  return digests;
}

export function setCriterionStatus(
  criterion: AcceptanceCriterion,
  done: boolean,
  evidence: string | undefined,
  source: ActionSource,
  timestamp: string,
): void {
  let evidenceChanged = false;
  if (evidence) {
    const digest = evidenceDigest(evidence);
    const digests = rememberEvidenceDigests(criterion);
    if (!digests.includes(digest)) {
      digests.push(digest);
      criterion.evidence = criterion.evidence ? `${criterion.evidence}\n\n${evidence}` : evidence;
      evidenceChanged = true;
    }
  } else if (evidence === '' && criterion.evidence !== undefined) {
    delete criterion.evidence;
    evidenceDigestsByCriterion.delete(criterion);
    evidenceChanged = true;
  }

  if (done === criterion.done && !evidenceChanged) return;
  criterion.done = done;
  criterion.updatedBy = source;
  criterion.updatedAt = timestamp;
}
