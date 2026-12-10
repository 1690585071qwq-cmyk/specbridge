import { createHash } from 'node:crypto';
import type {
  AcceptanceCriterion, ActionSource, TestCaseStatus, VerificationProof, VerificationStatus, VerificationSummary,
} from '../../shared/contracts';
import { updateCriterionEvidence } from './specService';

export type VerificationSubmission = Omit<VerificationProof, 'verifiedSpecHash' | 'verifiedText' | 'executedAt'> & {
  expectedSpecHash: string;
  executedAt?: string;
};

const summaryStatuses = ['VERIFIED', 'MANUAL', 'STALE', 'FAILED', 'PENDING'] as const;
const actionableStatuses = ['STALE', 'FAILED', 'PENDING'] as const;

export const SPEC_HASH_PATTERN = /^[0-9a-f]{12}$/;
export const COMMIT_HASH_PATTERN = /^[0-9a-f]{7,64}$/i;
export const MAX_VERIFICATION_SUMMARY_LENGTH = 280;

export function computeSpecHash(text: string): string {
  return createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 12);
}

export function isTestCaseStatus(value: unknown): value is TestCaseStatus {
  return value === 'passed' || value === 'failed' || value === 'todo' || value === 'skipped';
}

export function isExecutionTimestamp(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false;
  const date = value.slice(0, 10);
  return Number.isFinite(Date.parse(value)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
}

function validProof(proof: AcceptanceCriterion['proof']): proof is VerificationProof {
  return !!proof && typeof proof.commitHash === 'string' && COMMIT_HASH_PATTERN.test(proof.commitHash)
    && typeof proof.testCommand === 'string' && !!proof.testCommand.trim()
    && typeof proof.testCaseName === 'string' && !!proof.testCaseName.trim()
    && isTestCaseStatus(proof.testCaseStatus) && Number.isSafeInteger(proof.exitCode)
    && typeof proof.summary === 'string' && !!proof.summary.trim()
    && [...proof.summary].length <= MAX_VERIFICATION_SUMMARY_LENGTH
    && typeof proof.executedAt === 'string' && isExecutionTimestamp(proof.executedAt)
    && typeof proof.verifiedText === 'string' && !!proof.verifiedText.trim()
    && proof.verifiedSpecHash === computeSpecHash(proof.verifiedText);
}

function isPassingProof(proof: AcceptanceCriterion['proof']): proof is VerificationProof & { testCaseStatus: 'passed'; exitCode: 0 } {
  return !!proof && proof.testCaseStatus === 'passed' && proof.exitCode === 0;
}

// Project old records into the current contract on read, without writing a migration.
export function hydrateCriterion(criterion: AcceptanceCriterion): AcceptanceCriterion {
  const specHash = computeSpecHash(criterion.text);
  const proof = validProof(criterion.proof) ? criterion.proof : null;
  let status = criterion.status;
  if (status === 'VERIFIED' || (status === undefined && criterion.done && isPassingProof(proof))) {
    status = isPassingProof(proof) ? (proof.verifiedSpecHash === specHash ? 'VERIFIED' : 'STALE') : undefined;
  }
  if (status === undefined || !summaryStatuses.includes(status) || (criterion.done && !proof)) {
    status = criterion.done ? 'MANUAL' : 'PENDING';
  }

  criterion.specHash = specHash;
  criterion.proof = proof;
  criterion.status = status;
  criterion.done = status === 'MANUAL' || status === 'VERIFIED';
  return criterion;
}

function setStatus(criterion: AcceptanceCriterion, status: VerificationStatus, source: ActionSource, timestamp: string) {
  criterion.status = status;
  criterion.done = status === 'MANUAL' || status === 'VERIFIED';
  criterion.updatedBy = source;
  criterion.updatedAt = timestamp;
}

export function setManualCriterionStatus(
  criterion: AcceptanceCriterion, done: boolean, evidence: string | undefined, source: ActionSource, timestamp: string,
): void {
  const openStatus = criterion.status === 'STALE' || criterion.status === 'FAILED' ? criterion.status : 'PENDING';
  const status = done ? 'MANUAL' : openStatus;
  const evidenceChanged = updateCriterionEvidence(criterion, evidence);
  if (status !== criterion.status || evidenceChanged) setStatus(criterion, status, source, timestamp);
}

export function editCriterionText(criterion: AcceptanceCriterion, text: string, timestamp: string): void {
  if (text === criterion.text) return;
  const specHash = computeSpecHash(text);
  criterion.text = text;
  criterion.specHash = specHash;
  const status = isPassingProof(criterion.proof) && criterion.proof.verifiedSpecHash !== specHash
    ? 'STALE' : criterion.status ?? 'PENDING';
  setStatus(criterion, status, 'ui', timestamp);
}

function matchesSubmission(proof: VerificationProof, input: VerificationSubmission): boolean {
  return proof.verifiedSpecHash === input.expectedSpecHash && proof.commitHash === input.commitHash
    && proof.testCommand === input.testCommand && proof.testCaseName === input.testCaseName
    && proof.testCaseStatus === input.testCaseStatus && proof.exitCode === input.exitCode
    && proof.summary === input.summary && (input.executedAt === undefined || proof.executedAt === input.executedAt);
}

// Run against the draft on each KVS transaction attempt. The revision condition
// protects the exact text snapshot used for the hash check and the proof write.
export function applyVerification(criterion: AcceptanceCriterion, submission: VerificationSubmission, timestamp: string) {
  const specHash = computeSpecHash(criterion.text);
  if (specHash !== submission.expectedSpecHash) {
    if (criterion.status === 'VERIFIED') setStatus(criterion, 'STALE', 'mcp', timestamp);
    return 'mismatch';
  }

  if (submission.testCaseStatus === 'todo' || submission.testCaseStatus === 'skipped') return 'not_run';

  const status = submission.testCaseStatus === 'passed' && submission.exitCode === 0 ? 'VERIFIED' : 'FAILED';
  const isReplay = !!criterion.proof && matchesSubmission(criterion.proof, submission);
  if (isReplay && criterion.status === status) return 'recorded';

  if (!isReplay) {
    const { expectedSpecHash, executedAt, ...fields } = submission;
    criterion.proof = { ...fields, executedAt: executedAt ?? timestamp, verifiedSpecHash: expectedSpecHash, verifiedText: criterion.text };
    updateCriterionEvidence(criterion, [
      `[${status}] ${submission.testCaseName} (${submission.testCaseStatus}, exit ${submission.exitCode})`,
      `Command: ${submission.testCommand}`,
      `Commit: ${submission.commitHash}`,
      `Spec: ${specHash}`,
      submission.summary,
    ].join('\n'));
  }
  setStatus(criterion, status, 'mcp', timestamp);
  return 'recorded';
}

export function summarizeVerification(criteria: AcceptanceCriterion[]) {
  const counts: Record<VerificationStatus, number> = { VERIFIED: 0, MANUAL: 0, STALE: 0, FAILED: 0, PENDING: 0 };
  for (const criterion of criteria) counts[criterion.status ?? 'PENDING'] += 1;

  const verificationSummary: VerificationSummary = {
    total: criteria.length,
    verified: counts.VERIFIED,
    manual: counts.MANUAL,
    stale: counts.STALE,
    failed: counts.FAILED,
    pending: counts.PENDING,
    summaryLabel: summaryStatuses.filter((status) => counts[status] > 0)
      .map((status) => `${counts[status]} ${status.toLowerCase()}`).join(' · ') || 'No acceptance criteria',
  };
  const actionableAcIds = actionableStatuses.flatMap((status) =>
    criteria.filter((criterion) => criterion.status === status).map(({ id }) => id));

  return { actionableAcIds, verificationSummary };
}
