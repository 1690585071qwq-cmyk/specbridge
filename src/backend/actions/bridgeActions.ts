import { randomUUID } from 'node:crypto';
import type { ActionSource, ApiResponse, DevSyncLog, SpecBridgeRecord } from '../../shared/contracts';
import {
  asInput, criterionId, failure, issueKey, optionalBoolean, optionalText, RequestError, requiredText, respond, textList,
} from '../requests';
import { changeIssueSpec, findCriterion, loadIssueSpec, updateSpec } from '../services/issueSpec';
import { postJiraComment } from '../services/jiraService';
import { setCriterionStatus } from '../services/specService';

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
  return respond(() => loadIssueSpec(actionRequest(payload, context).key));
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
      setCriterionStatus(criterion, done ?? !criterion.done, evidence, source, timestamp);
      return criterion;
    });
    return { issueKey: record.issueKey, acceptanceCriterion: result, record };
  });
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
      for (const criterion of criteria) setCriterionStatus(criterion, true, undefined, source, timestamp);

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
