import Resolver, { type Request } from '@forge/resolver';
import { RESOLVER_KEYS, type ApiResponse } from '../../shared/contracts';
import {
  asInput, criterionId, failure, issueKey, optionalBoolean, optionalText, RequestError, requiredText, respond, textList,
  type Input,
} from '../requests';
import { changeIssueSpec, findCriterion, loadIssueSpec, updateSpec } from '../services/issueSpec';
import { postJiraComment } from '../services/jiraService';
import { editCriterionText, setManualCriterionStatus } from '../services/verificationService';

const resolver = new Resolver();

function handle<T>(operation: (key: string, payload: Input) => Promise<T>) {
  return (request: Request<unknown>): Promise<ApiResponse<T>> => respond(() => {
    const payload = asInput(request.payload);
    const issueContext = asInput(request.context?.extension?.issue);
    return operation(issueKey(issueContext.key ?? payload.issueKey), payload);
  });
}

resolver.define(RESOLVER_KEYS.GET_PANEL_DATA, handle((key) => loadIssueSpec(key)));

resolver.define(RESOLVER_KEYS.UPSERT_SPEC, handle(async (key, payload) => {
  const summary = optionalText(payload.refinedSummary, 'refinedSummary');
  const criteria = textList(payload.acceptanceCriteria, 'acceptanceCriteria');
  if (summary === undefined && criteria.length === 0) {
    throw new RequestError('Provide refinedSummary or at least one acceptance criterion.');
  }
  const { record } = await changeIssueSpec(key, (draft, timestamp) => {
    updateSpec(draft, summary, criteria, 'ui', timestamp);
  });
  return record;
}));

resolver.define(RESOLVER_KEYS.TOGGLE_AC, handle(async (key, payload) => {
  const id = criterionId(payload.acId ?? payload.id);
  const done = optionalBoolean(payload.done, 'done');
  const evidence = optionalText(payload.evidence, 'evidence');
  const { record } = await changeIssueSpec(key, (draft, timestamp) => {
    const criterion = findCriterion(draft, id);
    setManualCriterionStatus(criterion, done ?? !criterion.done, evidence, 'ui', timestamp);
  });
  return record;
}));

resolver.define(RESOLVER_KEYS.ADD_AC, handle(async (key, payload) => {
  const text = requiredText(payload.text, 'text');
  const { record } = await changeIssueSpec(key, (draft, timestamp) => {
    updateSpec(draft, undefined, [text], 'ui', timestamp);
  });
  return record;
}));

resolver.define(RESOLVER_KEYS.DELETE_AC, handle(async (key, payload) => {
  const id = criterionId(payload.acId ?? payload.id);
  const { record } = await changeIssueSpec(key, (draft) => {
    const criterion = findCriterion(draft, id);
    draft.acceptanceCriteria.splice(draft.acceptanceCriteria.indexOf(criterion), 1);
  });
  return record;
}));

resolver.define(RESOLVER_KEYS.UPDATE_AC_TEXT, handle(async (key, payload) => {
  const id = criterionId(payload.acId);
  const text = requiredText(payload.text, 'text');
  const { record } = await changeIssueSpec(key, (draft, timestamp) => {
    editCriterionText(findCriterion(draft, id), text, timestamp);
  });
  return record;
}));

resolver.define(RESOLVER_KEYS.POST_SUMMARY_COMMENT, handle(async (key) => {
  const { issue, record } = await loadIssueSpec(key);
  const criteriaLines = record.acceptanceCriteria.map(({ id, done, text, evidence }) => {
    const evidenceText = evidence ? ` (evidence: ${evidence})` : '';
    return `[${done ? 'x' : ' '}] ${id}: ${text}${evidenceText}`;
  });
  const lines = [
    'SpecBridge summary',
    record.refinedSummary || issue.summary,
    '',
    `Readiness: ${record.readinessScore}/100`,
    'Acceptance criteria:',
    ...(criteriaLines.length ? criteriaLines : ['No acceptance criteria recorded.']),
  ];
  const latestLog = record.devSyncLogs[0];
  if (latestLog) lines.push('', `Latest development update: ${latestLog.summary}`);
  const comment = await postJiraComment(issue.key, lines.join('\n'));
  return { issueKey: issue.key, commentId: comment.id };
}));

const panelKeys = new Set<string>(Object.values(RESOLVER_KEYS));
const invokePanel = resolver.getDefinitions();

export const panelHandler: typeof invokePanel = async (payload, context) => {
  try {
    if (!panelKeys.has(payload?.call?.functionKey)) throw new RequestError('Unknown panel action.');
    return await invokePanel(payload, context);
  } catch (error) {
    return failure(error);
  }
};
