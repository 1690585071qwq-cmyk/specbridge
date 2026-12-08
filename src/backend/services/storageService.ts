import { randomUUID } from 'node:crypto';
import { Filter, FilterConditions, ForgeKvsAPIError, kvs } from '@forge/kvs';
import type { SpecBridgeRecord } from '../../shared/contracts';
import { rememberLargestAcceptanceCriterionId } from './specService';

const MAX_DEV_SYNC_LOGS = 10;
const MAX_UPDATE_ATTEMPTS = 5;
const REVISION_ENTITY = 'specbridge-revision';

interface RecordRevision {
  revision: string;
}

type StoredRecord = SpecBridgeRecord & Partial<RecordRevision> & {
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
    const { revision, largestCriterionId, ...record } = stored;
    rememberLargestAcceptanceCriterionId(record, largestCriterionId);
    return { record, revision };
  } catch (cause) {
    throw new StorageError('Could not load the SpecBridge record.', cause);
  }
}

// The callback updates its draft synchronously and may run again when a competing write wins.
export async function updateRecord<T>(
  issueKey: string,
  update: (record: SpecBridgeRecord) => T,
): Promise<{ record: SpecBridgeRecord; result: T }> {
  const normalizedKey = issueKey.trim().toUpperCase();
  const storageKey = `specbridge:issue:${normalizedKey}`;
  const revisionKey = `specbridge:revision:${normalizedKey}`;

  for (let attempt = 1; ; attempt += 1) {
    const { record: draft, revision } = await loadRecord(normalizedKey);
    const result = update(draft);
    const devSyncLogs = [...draft.devSyncLogs]
      .sort((left, right) => Date.parse(right.syncedAt) - Date.parse(left.syncedAt))
      .slice(0, MAX_DEV_SYNC_LOGS);
    const record = { ...draft, issueKey: normalizedKey, devSyncLogs };
    const nextRevision = randomUUID();
    const largestCriterionId = rememberLargestAcceptanceCriterionId(draft);
    const conditions = new Filter<RecordRevision>().and('revision', revision === undefined
      ? FilterConditions.notExists()
      : FilterConditions.equalTo(revision));

    try {
      // The guard and KVS record commit together, so a stale snapshot cannot overwrite a newer one.
      await kvs.transact()
        .set(storageKey, { ...record, revision: nextRevision, largestCriterionId })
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
      const delayMs = 25 * 2 ** (attempt - 1);
      await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
