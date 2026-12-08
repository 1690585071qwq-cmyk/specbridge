import type { AcceptanceCriterion, ActionSource, SpecBridgeRecord } from '../../shared/contracts';
import { RequestError } from '../requests';
import { getJiraIssue } from './jiraService';
import { addAcceptanceCriterion, calculateReadinessScore } from './specService';
import { readRecord, updateRecord } from './storageService';

export async function loadIssueSpec(issueKey: string) {
  // Jira enforces the caller's issue permissions before we access app-owned storage.
  const issue = await getJiraIssue(issueKey);
  const record = await readRecord(issue.key);
  return { issue, record: { ...record, readinessScore: calculateReadinessScore(issue.description, record) } };
}

export async function changeIssueSpec<T>(
  issueKey: string,
  change: (record: SpecBridgeRecord, timestamp: string) => T,
) {
  const issue = await getJiraIssue(issueKey);
  const update = await updateRecord(issue.key, (record) => {
    const timestamp = new Date().toISOString();
    const result = change(record, timestamp);
    record.readinessScore = calculateReadinessScore(issue.description, record);
    record.updatedAt = timestamp;
    return result;
  });
  return { issue, ...update };
}

export function updateSpec(
  record: SpecBridgeRecord,
  summary: string | undefined,
  criteria: string[],
  source: ActionSource,
  timestamp: string,
): string[] {
  if (summary !== undefined) record.refinedSummary = summary;
  const existingTexts = new Set(record.acceptanceCriteria.map((criterion) => criterion.text.trim()));
  const addedAcIds = [];
  for (const text of criteria) {
    if (existingTexts.has(text)) continue;
    const criterion = addAcceptanceCriterion(record, text, source, timestamp);
    record.acceptanceCriteria.push(criterion);
    existingTexts.add(text);
    addedAcIds.push(criterion.id);
  }
  return addedAcIds;
}

export function findCriterion(record: SpecBridgeRecord, id: string): AcceptanceCriterion {
  const criterion = record.acceptanceCriteria.find((entry) => entry.id === id);
  if (!criterion) throw new RequestError(`Acceptance criterion ${id} was not found.`, 'NOT_FOUND');
  return criterion;
}

export function setCriterionStatus(
  criterion: AcceptanceCriterion,
  done: boolean,
  evidence: string | undefined,
  source: ActionSource,
  timestamp: string,
): void {
  if (done === criterion.done && (evidence === undefined || (evidence || undefined) === criterion.evidence)) return;
  criterion.done = done;
  if (evidence) criterion.evidence = evidence;
  if (evidence === '') delete criterion.evidence;
  criterion.updatedBy = source;
  criterion.updatedAt = timestamp;
}
