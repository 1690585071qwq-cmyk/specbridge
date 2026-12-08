import api, { route } from '@forge/api';

export interface JiraIssue {
  key: string;
  summary: string;
  description: string;
  status?: string;
}

export class JiraApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'JiraApiError';
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function renderList(items: unknown[], start?: number): string {
  return items.map((item, index) => {
    const marker = start === undefined ? '- ' : `${start + index}. `;
    const indent = ' '.repeat(marker.length);
    const [firstLine, ...rest] = renderAdfNode(item).split('\n');

    // Align continuation lines and nested lists with the item text.
    const body = [`${marker}${firstLine}`, ...rest.map((line) => line ? `${indent}${line}` : '')];
    return body.join('\n');
  }).join('\n');
}

function renderAdfNode(node: unknown): string {
  if (!isObject(node)) {
    return '';
  }

  const children: unknown[] = Array.isArray(node.content) ? node.content : [];
  switch (node.type) {
    case 'text':
      return typeof node.text === 'string' ? node.text : '';
    case 'hardBreak':
      return '\n';
    case 'paragraph':
    case 'heading':
    case 'codeBlock':
      return children.map(renderAdfNode).join('');
    case 'bulletList':
      return renderList(children);
    case 'orderedList': {
      const order = isObject(node.attrs) ? node.attrs.order : undefined;
      const start = typeof order === 'number' && Number.isSafeInteger(order) && order >= 0 ? order : 1;
      return renderList(children, start);
    }
    case 'doc':
    case 'listItem':
    default:
      return children.map(renderAdfNode).join('\n');
  }
}

export function adfToPlainText(description: unknown): string {
  return typeof description === 'string' ? description : renderAdfNode(description);
}

export function textToAdf(text: string) {
  return {
    type: 'doc' as const,
    version: 1 as const,
    content: text.split(/\r\n?|\n/).map((line) => ({
      type: 'paragraph' as const,
      content: line ? [{ type: 'text' as const, text: line }] : [],
    })),
  };
}

type JiraResponse = Pick<Response, 'ok' | 'status' | 'json'>;

async function fetchJiraJson(
  operation: string,
  request: () => Promise<JiraResponse>,
): Promise<unknown> {
  let response: JiraResponse;
  try {
    response = await request();
  } catch (error) {
    if (isObject(error) && error.name === 'NEEDS_AUTHENTICATION_ERR') {
      throw new JiraApiError('Jira authorization is required.', 401);
    }

    throw new JiraApiError(`Unable to contact Jira to ${operation}.`);
  }

  if (!response.ok) {
    throw new JiraApiError(`Jira could not ${operation} (HTTP ${response.status}).`, response.status);
  }

  try {
    return await response.json();
  } catch {
    throw new JiraApiError(`Jira returned invalid data while trying to ${operation}.`);
  }
}

export async function getJiraIssue(issueKey: string): Promise<JiraIssue> {
  const data = await fetchJiraJson('read the issue', () => api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,status`,
    { headers: { Accept: 'application/json' } },
  ));
  if (!isObject(data) || typeof data.key !== 'string' || !isObject(data.fields)
    || typeof data.fields.summary !== 'string') {
    throw new JiraApiError('Jira returned incomplete issue details.');
  }

  const { fields } = data;
  const status = isObject(fields.status) && typeof fields.status.name === 'string'
    ? fields.status.name
    : undefined;
  return {
    key: data.key,
    summary: data.fields.summary,
    description: adfToPlainText(fields.description),
    status,
  };
}

export async function postJiraComment(issueKey: string, comment: string): Promise<{ id: string }> {
  const data = await fetchJiraJson('add the comment', () => api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}/comment`,
    {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: textToAdf(comment) }),
    },
  ));
  if (!isObject(data) || typeof data.id !== 'string' || data.id.length === 0) {
    throw new JiraApiError('Jira did not return a comment ID.');
  }

  return { id: data.id };
}
