import { randomUUID } from 'node:crypto';
import type { AcceptanceCriterion, ActionSource, ApiResponse, DevSyncLog, SpecBridgeRecord } from '../../shared/contracts';
import {
  asInput, criterionId, failure, issueKey, optionalBoolean, optionalText, RequestError, requiredText, respond, textList,
} from '../requests';
import { changeIssueSpec, findCriterion, loadIssueSpec, updateSpec } from '../services/issueSpec';
import { postJiraComment } from '../services/jiraService';
import {
  applyVerification, COMMIT_HASH_PATTERN, isExecutionTimestamp, isTestCaseStatus,
  MAX_VERIFICATION_SUMMARY_LENGTH, setManualCriterionStatus, SPEC_HASH_PATTERN, summarizeVerification,
} from '../services/verificationService';

function actionRequest(payload: unknown, context: unknown) {
  const input = asInput(payload);
  const actionContext = asInput(input.context);
  const jiraContext = asInput(actionContext.jira);
  const key = issueKey(input.issueKey ?? jiraContext.issueKey ?? jiraContext.key);
  const requestedSource = optionalText(input.source, 'source');
  if (requestedSource !== undefined && requestedSource !== 'agent' && requestedSource !== 'mcp') {
    throw new RequestError('source must be agent or mcp.');
  }
  // Attribution is informational. Jira, using the platform principal, enforces access.
  const agentId = asInput(context).agentId ?? actionContext.agentId;
  const source: ActionSource = typeof agentId === 'string' && agentId ? 'agent' : requestedSource ?? 'mcp';
  return { input, key, source };
}

export function getIssueDevPack(payload: unknown, context?: unknown) {
  return respond(async () => {
    const pack = await loadIssueSpec(actionRequest(payload, context).key);
    return { ...pack, ...summarizeVerification(pack.record.acceptanceCriteria) };
  });
}

export function upsertSpecAndAc(payload: unknown, context?: unknown) {
  return respond(async () => {
    const { input, key, source } = actionRequest(payload, context);
    const summary = optionalText(input.refinedSummary, 'refinedSummary');
    const criteria = textList(input.acceptanceCriteria, 'acceptanceCriteria');
    if (summary === undefined && criteria.length === 0) {
      throw new RequestError('Provide refinedSummary or at least one acceptance criterion.');
    }
    const { record, result } = await changeIssueSpec(key, (draft, timestamp) => {
      return updateSpec(draft, summary, criteria, source, timestamp);
    });
    return { issueKey: record.issueKey, addedAcIds: result, record };
  });
}

export function toggleAcStatus(payload: unknown, context?: unknown) {
  return respond(async () => {
    const { input, key, source } = actionRequest(payload, context);
    const id = criterionId(input.acId ?? input.id);
    const done = optionalBoolean(input.done, 'done');
    const evidence = optionalText(input.evidence, 'evidence');
    const { record, result } = await changeIssueSpec(key, (draft, timestamp) => {
      const criterion = findCriterion(draft, id);
      setManualCriterionStatus(criterion, done ?? !criterion.done, evidence, source, timestamp);
      return criterion;
    });
    return { issueKey: record.issueKey, acceptanceCriterion: result, record };
  });
}

type SubmitVerificationResult = {
  issueKey: string;
  acceptanceCriterion: AcceptanceCriterion;
  record: SpecBridgeRecord;
  message?: string;
};

export async function submitAcVerification(payload: unknown, context?: unknown): Promise<ApiResponse<SubmitVerificationResult>> {
  try {
    const { input, key, source } = actionRequest(payload, context);
    if (input.issueKey === undefined || input.issueKey === null) throw new RequestError('issueKey is required.');
    if (source === 'agent') throw new RequestError('Submit verification from the client that executed the test.');
    const id = criterionId(input.acId);
    const expectedSpecHash = requiredText(input.expectedSpecHash, 'expectedSpecHash').toLowerCase();
    if (!SPEC_HASH_PATTERN.test(expectedSpecHash)) throw new RequestError('expectedSpecHash must contain 12 hexadecimal digits.');
    const commitHash = requiredText(input.commitHash, 'commitHash').toLowerCase();
    if (!COMMIT_HASH_PATTERN.test(commitHash)) throw new RequestError('commitHash must contain 7 to 64 hexadecimal digits.');
    const testCommand = requiredText(input.testCommand, 'testCommand');
    const testCaseName = requiredText(input.testCaseName, 'testCaseName');
    const testCaseStatus = input.testCaseStatus;
    if (!isTestCaseStatus(testCaseStatus)) throw new RequestError('testCaseStatus must be passed, failed, todo, or skipped.');
    const exitCode = input.exitCode;
    if (typeof exitCode !== 'number' || !Number.isSafeInteger(exitCode)) {
      throw new RequestError('exitCode must be an integer.');
    }
    const summary = requiredText(input.summary, 'summary');
    if ([...summary].length > MAX_VERIFICATION_SUMMARY_LENGTH) {
      throw new RequestError(`summary must contain at most ${MAX_VERIFICATION_SUMMARY_LENGTH} characters.`);
    }
    const executedAt = optionalText(input.executedAt, 'executedAt');
    if (executedAt !== undefined && !isExecutionTimestamp(executedAt)) {
      throw new RequestError('executedAt must be an ISO 8601 timestamp with a timezone.');
    }
    const submission = {
      expectedSpecHash, commitHash, testCommand, testCaseName, testCaseStatus, exitCode, summary, executedAt,
    };

    const { record, result } = await changeIssueSpec(key, (draft, timestamp) =>
      applyVerification(findCriterion(draft, id), submission, timestamp));
    const data: SubmitVerificationResult = { issueKey: record.issueKey, acceptanceCriterion: findCriterion(record, id), record };
    if (result === 'mismatch') {
      return failure(new RequestError('The acceptance criterion has a different spec hash. Refresh the issue dev pack and rerun the test.',
        'SPEC_HASH_MISMATCH'), data);
    }
    if (result === 'not_run') {
      data.message = `The test case was ${testCaseStatus}. Its verification status is unchanged.`;
    }
    return { ok: true, data };
  } catch (error) {
    return failure(error);
  }
}

type SyncResult = {
  issueKey: string;
  logId: string;
  completedAcIds: string[];
  record: SpecBridgeRecord;
  commentStatus: 'not_requested' | 'failed' | 'posted';
  commentId?: string;
};

type SyncDetails = Omit<DevSyncLog, 'id' | 'syncedAt'>;

function sameSyncDetails(log: DevSyncLog, details: SyncDetails): boolean {
  return log.summary === details.summary && log.source === details.source
    && log.branch === details.branch && log.commitRef === details.commitRef
    && JSON.stringify(log.changedFiles) === JSON.stringify(details.changedFiles)
    && JSON.stringify(log.risks) === JSON.stringify(details.risks);
}

function developmentComment(details: SyncDetails, completedAcIds: string[]): string {
  const lines = ['SpecBridge development update', details.summary];
  if (details.branch) lines.push(`Branch: ${details.branch}`);
  if (details.commitRef) lines.push(`Commit: ${details.commitRef}`);
  if (details.changedFiles.length) lines.push(`Changed files: ${details.changedFiles.join(', ')}`);
  if (completedAcIds.length) lines.push(`Completed acceptance criteria: ${completedAcIds.join(', ')}`);
  if (details.risks.length) lines.push(`Open risks: ${details.risks.join(', ')}`);
  return lines.join('\n');
}

export async function syncDevProgress(payload: unknown, context?: unknown): Promise<ApiResponse<SyncResult>> {
  let saved: SyncResult | undefined;
  try {
    const { input, key, source } = actionRequest(payload, context);
    const branch = optionalText(input.branch, 'branch');
    const commitRef = optionalText(input.commitRef, 'commitRef');
    const details: SyncDetails = {
      summary: requiredText(input.summary, 'summary'),
      changedFiles: textList(input.changedFiles, 'changedFiles'),
      risks: textList(input.risks, 'risks'),
      source,
      ...(branch ? { branch } : {}),
      ...(commitRef ? { commitRef } : {}),
    };
    const completedAcIds = [...new Set(textList(input.completedAcIds, 'completedAcIds').map(criterionId))];
    const postComment = optionalBoolean(input.postComment, 'postComment') ?? false;
    const logId = randomUUID();
    const { record, result } = await changeIssueSpec(key, (draft, timestamp) => {
      const criteria = completedAcIds.map((id) => findCriterion(draft, id));
      for (const criterion of criteria) setManualCriterionStatus(criterion, true, undefined, source, timestamp);

      const latest = draft.devSyncLogs[0];
      // Retrying the same update after a comment error should not append an identical log.
      if (latest && sameSyncDetails(latest, details)) return latest.id;
      draft.devSyncLogs.unshift({ ...details, id: logId, syncedAt: timestamp });
      return logId;
    });
    saved = {
      issueKey: record.issueKey,
      logId: result,
      completedAcIds,
      record,
      commentStatus: postComment ? 'failed' : 'not_requested',
    };
    if (postComment) {
      const comment = await postJiraComment(record.issueKey, developmentComment(details, completedAcIds));
      saved.commentStatus = 'posted';
      saved.commentId = comment.id;
    }
    return { ok: true, data: saved };
  } catch (error) {
    return failure(error, saved);
  }
}
