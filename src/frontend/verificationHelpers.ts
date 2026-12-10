import type { useProductContext } from '@forge/react';
import type {
  AcceptanceCriterion,
  ActionSource,
  ApiResponse,
  DevSyncLog,
  SpecBridgeRecord,
  TestCaseStatus,
  VerificationProof,
  VerificationStatus,
  VerificationSummary,
} from '../shared/contracts';

export type SourceBadgeMeta = {
  label: string;
  appearance: 'default' | 'discovery' | 'inprogress';
};

export type StatusVisualMeta = {
  label: string;
  lozengeAppearance: 'success' | 'moved' | 'removed' | 'inprogress' | 'default';
  isBold: boolean;
};

export type BannerFeedback = {
  appearance: 'error' | 'success';
  title: string;
  message: string;
};

export type PostCommentResult = {
  commentId?: string;
  message?: string;
};

export type PanelDataPayload =
  | SpecBridgeRecord
  | {
      issue?: {
        key?: string;
        summary?: string;
        description?: string;
        status?: string;
      };
      record?: Partial<SpecBridgeRecord>;
      verificationSummary?: Partial<VerificationSummary>;
    };

/**
 * Maps each `ActionSource` (`ui`, `agent`, `mcp`) to a distinct Atlassian
 * Design System Lozenge style so reviewers can immediately tell whether an
 * update came from Jira UI, Rovo Agent, or an external IDE MCP client.
 */
export const SOURCE_META: Record<ActionSource, SourceBadgeMeta> = {
  ui: { label: 'UI', appearance: 'default' },
  agent: { label: 'ROVO AGENT', appearance: 'discovery' },
  mcp: { label: 'IDE MCP', appearance: 'inprogress' },
};

/**
 * Canonical 5-state visual configuration for Acceptance Criterion status Lozenges.
 * `MANUAL` deliberately uses `inprogress` (blue, non-bold) to stay clearly
 * distinct from test-verified `VERIFIED` (bold green `success`).
 */
export const STATUS_VISUAL_META: Record<VerificationStatus, StatusVisualMeta> = {
  VERIFIED: {
    label: 'VERIFIED',
    lozengeAppearance: 'success',
    isBold: true,
  },
  STALE: {
    label: 'STALE · SPEC CHANGED',
    lozengeAppearance: 'moved',
    isBold: true,
  },
  FAILED: {
    label: 'FAILED',
    lozengeAppearance: 'removed',
    isBold: true,
  },
  MANUAL: {
    label: 'MANUAL',
    lozengeAppearance: 'inprogress',
    isBold: false,
  },
  PENDING: {
    label: 'PENDING',
    lozengeAppearance: 'default',
    isBold: false,
  },
};

const ORDERED_SUMMARY_STATUSES: readonly VerificationStatus[] = [
  'VERIFIED',
  'MANUAL',
  'STALE',
  'FAILED',
  'PENDING',
];

const VALID_TEST_CASE_STATUSES = new Set<TestCaseStatus>([
  'passed',
  'failed',
  'todo',
  'skipped',
]);

/**
 * Resolves an AC's effective 5-state verification status with full backward
 * compatibility for legacy records that only stored `done: boolean`.
 */
export function resolveCriterionStatus(criterion: AcceptanceCriterion): VerificationStatus {
  const candidate = criterion.status;
  if (
    candidate === 'VERIFIED' ||
    candidate === 'MANUAL' ||
    candidate === 'STALE' ||
    candidate === 'FAILED' ||
    candidate === 'PENDING'
  ) {
    return candidate;
  }
  return criterion.done ? 'MANUAL' : 'PENDING';
}

/**
 * Safely validates a `VerificationProof` object before rendering any proof UI.
 * Legacy issues or partial proof data return `null` so the panel never crashes
 * or renders literal `"undefined"`.
 */
export function extractValidProof(
  proof: AcceptanceCriterion['proof'] | unknown
): VerificationProof | null {
  if (!proof || typeof proof !== 'object') {
    return null;
  }
  const candidate = proof as Partial<VerificationProof>;
  if (
    typeof candidate.commitHash !== 'string' ||
    !candidate.commitHash.trim() ||
    typeof candidate.testCommand !== 'string' ||
    !candidate.testCommand.trim() ||
    typeof candidate.testCaseName !== 'string' ||
    !candidate.testCaseName.trim() ||
    typeof candidate.testCaseStatus !== 'string' ||
    !VALID_TEST_CASE_STATUSES.has(candidate.testCaseStatus as TestCaseStatus) ||
    typeof candidate.exitCode !== 'number' ||
    !Number.isFinite(candidate.exitCode) ||
    typeof candidate.summary !== 'string' ||
    !candidate.summary.trim() ||
    typeof candidate.executedAt !== 'string' ||
    !candidate.executedAt.trim()
  ) {
    return null;
  }

  return {
    commitHash: candidate.commitHash.trim(),
    testCommand: candidate.testCommand.trim(),
    testCaseName: candidate.testCaseName.trim(),
    testCaseStatus: candidate.testCaseStatus as TestCaseStatus,
    exitCode: candidate.exitCode,
    summary: candidate.summary.trim(),
    executedAt: candidate.executedAt.trim(),
    verifiedSpecHash:
      typeof candidate.verifiedSpecHash === 'string' ? candidate.verifiedSpecHash.trim() : '',
    verifiedText:
      typeof candidate.verifiedText === 'string' ? candidate.verifiedText.trim() : '',
  };
}

/**
 * Computes a `VerificationSummary` matching the shared backend contract.
 * Keeps the top status bar immediately in sync after initial load and after
 * every panel mutation (`updateAcText`, `toggleAc`, `addAc`, `deleteAc`).
 */
export function computeVerificationSummary(
  criteria: AcceptanceCriterion[]
): VerificationSummary {
  const counts: Record<VerificationStatus, number> = {
    VERIFIED: 0,
    MANUAL: 0,
    STALE: 0,
    FAILED: 0,
    PENDING: 0,
  };

  for (const criterion of criteria) {
    counts[resolveCriterionStatus(criterion)] += 1;
  }

  const labelParts = ORDERED_SUMMARY_STATUSES.filter((status) => counts[status] > 0).map(
    (status) => `${counts[status]} ${status.toLowerCase()}`
  );

  return {
    total: criteria.length,
    verified: counts.VERIFIED,
    manual: counts.MANUAL,
    stale: counts.STALE,
    failed: counts.FAILED,
    pending: counts.PENDING,
    summaryLabel: labelParts.length > 0 ? labelParts.join(' · ') : 'No acceptance criteria',
  };
}

/**
 * Extracts a server-supplied `VerificationSummary` when present on a panel payload.
 */
export function extractServerVerificationSummary(
  data: unknown
): VerificationSummary | null {
  if (!data || typeof data !== 'object' || !('verificationSummary' in data)) {
    return null;
  }
  const candidate = (data as { verificationSummary?: unknown }).verificationSummary;
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }
  const summary = candidate as Partial<VerificationSummary>;
  if (
    typeof summary.total === 'number' &&
    typeof summary.verified === 'number' &&
    typeof summary.manual === 'number' &&
    typeof summary.stale === 'number' &&
    typeof summary.failed === 'number' &&
    typeof summary.pending === 'number' &&
    typeof summary.summaryLabel === 'string' &&
    summary.summaryLabel.trim().length > 0
  ) {
    return {
      total: summary.total,
      verified: summary.verified,
      manual: summary.manual,
      stale: summary.stale,
      failed: summary.failed,
      pending: summary.pending,
      summaryLabel: summary.summaryLabel,
    };
  }
  return null;
}

/**
 * Returns manual/legacy evidence text to render cleanly without duplicating
 * the auto-generated structured proof text written by `applyVerification`.
 */
export function extractManualEvidenceText(
  evidence: string | undefined,
  hasStructuredProof: boolean
): string | null {
  if (typeof evidence !== 'string') {
    return null;
  }
  const trimmed = evidence.trim();
  if (!trimmed) {
    return null;
  }
  if (!hasStructuredProof) {
    return trimmed;
  }

  // Filter out auto-generated `[VERIFIED|FAILED|STALE] ...` proof blocks while
  // keeping any separate manual reviewer notes appended on the same AC.
  const remainingBlocks = trimmed
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0 && !/^\[(VERIFIED|FAILED|STALE)\]\s/.test(block));

  return remainingBlocks.length > 0 ? remainingBlocks.join('\n\n') : null;
}

/**
 * Formats a Git commit SHA into a crisp 7-character short hash for compact rows.
 */
export function formatShortCommit(commitHash?: string): string {
  if (typeof commitHash !== 'string') {
    return '';
  }
  const trimmed = commitHash.trim();
  return trimmed.length > 7 ? trimmed.slice(0, 7) : trimmed;
}

/**
 * Clamps any backend readiness score into the safe 0-100 integer display range.
 */
export function clampReadinessScore(score: number | undefined): number {
  if (typeof score !== 'number' || Number.isNaN(score)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Safely formats ISO-8601 timestamps into a compact, readable local string.
 */
export function formatTimestamp(isoString?: string): string {
  if (!isoString) {
    return 'Unknown time';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Unwraps Forge Bridge's `invoke()` return value. Depending on bridge version
 * and metadata options, `invoke()` may return `ApiResponse<T>` directly or
 * wrapped inside `{ body: ApiResponse<T> }`.
 */
export function unwrapApiResponse<T>(raw: unknown): ApiResponse<T> {
  if (!raw || typeof raw !== 'object') {
    return {
      ok: false,
      error: {
        code: 'UNKNOWN',
        message: 'Received an empty or invalid response from SpecBridge backend.',
      },
    };
  }

  if ('body' in raw) {
    const wrapped = (raw as { body?: unknown }).body;
    if (wrapped && typeof wrapped === 'object' && 'ok' in wrapped) {
      return wrapped as ApiResponse<T>;
    }
  }

  if ('ok' in raw) {
    return raw as ApiResponse<T>;
  }

  return {
    ok: false,
    error: {
      code: 'UNKNOWN',
      message: 'Backend returned an unexpected payload shape.',
    },
  };
}

/**
 * Type guard verifying whether an `ApiResponse.data` payload is a full
 * `SpecBridgeRecord`.
 */
export function isSpecBridgeRecord(value: unknown): value is SpecBridgeRecord {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<SpecBridgeRecord>;
  return (
    typeof candidate.issueKey === 'string' &&
    typeof candidate.refinedSummary === 'string' &&
    Array.isArray(candidate.acceptanceCriteria) &&
    Array.isArray(candidate.devSyncLogs) &&
    typeof candidate.readinessScore === 'number'
  );
}

/**
 * Extracts a `SpecBridgeRecord` candidate from either a flat record payload
 * or the `{ issue, record }` envelope returned by `getPanelData`.
 */
export function extractRecordCandidate(data: unknown): Partial<SpecBridgeRecord> | undefined {
  if (!data || typeof data !== 'object') {
    return undefined;
  }
  if ('record' in data) {
    const nested = (data as { record?: unknown }).record;
    if (nested && typeof nested === 'object') {
      return nested as Partial<SpecBridgeRecord>;
    }
  }
  return data as Partial<SpecBridgeRecord>;
}

/**
 * Normalizes a potentially partial record (or initial empty issue) into a safe
 * `SpecBridgeRecord` so render logic never crashes on missing fields.
 */
export function normalizeRecord(
  data: Partial<SpecBridgeRecord> | undefined | null,
  fallbackIssueKey: string
): SpecBridgeRecord {
  return {
    issueKey: typeof data?.issueKey === 'string' ? data.issueKey : fallbackIssueKey,
    refinedSummary: typeof data?.refinedSummary === 'string' ? data.refinedSummary : '',
    acceptanceCriteria: Array.isArray(data?.acceptanceCriteria) ? data.acceptanceCriteria : [],
    devSyncLogs: Array.isArray(data?.devSyncLogs) ? data.devSyncLogs : [],
    readinessScore: typeof data?.readinessScore === 'number' ? data.readinessScore : 0,
    updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : '',
  };
}

/**
 * Formats an `ApiResponse.error` into a user-friendly message string.
 */
export function extractErrorMessage(
  error: ApiResponse<unknown>['error'] | undefined,
  fallback: string
): string {
  if (!error) {
    return fallback;
  }
  return error.code ? `[${error.code}] ${error.message}` : error.message;
}

/**
 * Extracts Jira's current issue key from Forge UI Kit's product context if present.
 */
export function readIssueKeyFromContext(
  context: ReturnType<typeof useProductContext>
): string | undefined {
  const extension = context?.extension as
    | { issue?: { key?: string } }
    | undefined;
  return typeof extension?.issue?.key === 'string' ? extension.issue.key : undefined;
}

/**
 * Sorts `devSyncLogs` in reverse chronological order (newest sync at the top)
 * without mutating the source array.
 */
export function sortLogsNewestFirst(logs: DevSyncLog[]): DevSyncLog[] {
  return logs
    .map((log, index) => ({
      log,
      index,
      timestamp: Date.parse(log.syncedAt),
    }))
    .sort((a, b) => {
      const aValid = !Number.isNaN(a.timestamp);
      const bValid = !Number.isNaN(b.timestamp);
      if (aValid && bValid && b.timestamp !== a.timestamp) {
        return b.timestamp - a.timestamp;
      }
      return b.index - a.index;
    })
    .map((entry) => entry.log);
}
