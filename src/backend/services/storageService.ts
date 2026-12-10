import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { Filter, FilterConditions, ForgeKvsAPIError, kvs } from '@forge/kvs';
import type { AcceptanceCriterion, SpecBridgeRecord } from '../../shared/contracts';
import { rememberEvidenceDigests, rememberLargestAcceptanceCriterionId } from './specService';
import { hydrateCriterion } from './verificationService';

const MAX_DEV_SYNC_LOGS = 10;
const MAX_UPDATE_ATTEMPTS = 5;
const REVISION_ENTITY = 'specbridge-revision';

interface RecordRevision {
  revision: string;
}

type StoredCriterion = AcceptanceCriterion & { evidenceDigests?: string[] };

type StoredRecord = Omit<SpecBridgeRecord, 'acceptanceCriteria'> & Partial<RecordRevision> & {
  acceptanceCriteria: StoredCriterion[];
  largestCriterionId?: number;
};

export class StorageError extends Error {
  readonly cause: unknown;

  constructor(message: string, cause: unknown) {
    super(message);
    this.name = 'StorageError';
    this.cause = cause;
  }
}

export async function readRecord(issueKey: string): Promise<SpecBridgeRecord> {
  const { record } = await loadRecord(issueKey.trim().toUpperCase());
  return record;
}

async function loadRecord(issueKey: string): Promise<{ record: SpecBridgeRecord; revision?: string }> {
  const storageKey = `specbridge:issue:${issueKey}`;

  try {
    const stored: StoredRecord = await kvs.get<StoredRecord>(storageKey) ?? {
      issueKey,
      refinedSummary: '',
      acceptanceCriteria: [],
      devSyncLogs: [],
      readinessScore: 0,
      updatedAt: new Date().toISOString(),
    };
    const { revision, largestCriterionId, acceptanceCriteria, ...issue } = stored;
    const record = {
      ...issue,
      acceptanceCriteria: acceptanceCriteria.map(({ evidenceDigests, ...criterion }) => {
        rememberEvidenceDigests(criterion, evidenceDigests);
        return hydrateCriterion(criterion);
      }),
    };
    rememberLargestAcceptanceCriterionId(record, largestCriterionId);
    return { record, revision };
  } catch (cause) {
    throw new StorageError('Could not load the SpecBridge record.', cause);
  }
}

// The callback updates its draft synchronously and may run again when a competing write wins.
export async function updateRecord<T>(
  issueKey: string,
  update: (record: SpecBridgeRecord, timestamp: string) => T,
  calculateScore: (record: SpecBridgeRecord) => number,
): Promise<{ record: SpecBridgeRecord; result: T }> {
  const normalizedKey = issueKey.trim().toUpperCase();
  const storageKey = `specbridge:issue:${normalizedKey}`;
  const revisionKey = `specbridge:revision:${normalizedKey}`;

  for (let attempt = 1; ; attempt += 1) {
    const { record: draft, revision } = await loadRecord(normalizedKey);
    const previous = JSON.stringify(draft);
    const timestamp = new Date().toISOString();
    const result = update(draft, timestamp);
    // A rejected or repeated submission does not touch storage, even when a derived score changed.
    if (JSON.stringify(draft) === previous) {
      draft.readinessScore = calculateScore(draft);
      return { record: draft, result };
    }
    const devSyncLogs = [...draft.devSyncLogs]
      .sort((left, right) => Date.parse(right.syncedAt) - Date.parse(left.syncedAt))
      .slice(0, MAX_DEV_SYNC_LOGS);
    const record = { ...draft, issueKey: normalizedKey, devSyncLogs, updatedAt: timestamp };
    record.readinessScore = calculateScore(record);
    const nextRevision = randomUUID();
    const largestCriterionId = rememberLargestAcceptanceCriterionId(draft);
    const storedRecord: StoredRecord = {
      ...record,
      revision: nextRevision,
      largestCriterionId,
      acceptanceCriteria: record.acceptanceCriteria.map((criterion) => {
        const evidenceDigests = rememberEvidenceDigests(criterion);
        return evidenceDigests.length ? { ...criterion, evidenceDigests } : criterion;
      }),
    };
    const conditions = new Filter<RecordRevision>().and('revision', revision === undefined
      ? FilterConditions.notExists()
      : FilterConditions.equalTo(revision));

    try {
      // The guard and KVS record commit together, so a stale snapshot cannot overwrite a newer one.
      await kvs.transact()
        .set(storageKey, storedRecord)
        .set(revisionKey, { revision: nextRevision }, { entityName: REVISION_ENTITY, conditions })
        .execute();
      rememberLargestAcceptanceCriterionId(record, largestCriterionId);
      return { record, result };
    } catch (cause) {
      if (!(cause instanceof ForgeKvsAPIError) || cause.code !== 'CONDITIONAL_CHECK_FAILED') {
        throw new StorageError('Could not save the SpecBridge record.', cause);
      }
      if (attempt === MAX_UPDATE_ATTEMPTS) {
        throw new StorageError('The SpecBridge record changed while saving. Retry the update.', cause);
      }
      // Reload and reapply against the winner's data. Stagger retries from concurrent invocations.
      const delayMs = 25 * 2 ** (attempt - 1) + Math.floor(Math.random() * 25);
      await setTimeout(delayMs);
    }
  }
}
