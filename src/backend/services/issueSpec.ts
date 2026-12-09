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
  const update = await updateRecord(issue.key, (record, timestamp) => {
    const result = change(record, timestamp);
    record.readinessScore = calculateReadinessScore(issue.description, record);
    return result;
  });
  return { issue, ...update };
}

function criterionTextKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function updateSpec(
  record: SpecBridgeRecord,
  summary: string | undefined,
  criteria: string[],
  source: ActionSource,
  timestamp: string,
): string[] {
  if (summary !== undefined) record.refinedSummary = summary;
  const existingTexts = new Set(record.acceptanceCriteria.map((criterion) => criterionTextKey(criterion.text)));
  const addedAcIds = [];
  for (const text of criteria) {
    const textKey = criterionTextKey(text);
    if (!textKey || existingTexts.has(textKey)) continue;
    const criterion = addAcceptanceCriterion(record, text.trim(), source, timestamp);
    record.acceptanceCriteria.push(criterion);
    existingTexts.add(textKey);
    addedAcIds.push(criterion.id);
  }
  return addedAcIds;
}

export function findCriterion(record: SpecBridgeRecord, id: string): AcceptanceCriterion {
  const criterion = record.acceptanceCriteria.find((entry) => entry.id === id);
  if (!criterion) throw new RequestError(`Acceptance criterion ${id} was not found.`, 'NOT_FOUND');
  return criterion;
}
