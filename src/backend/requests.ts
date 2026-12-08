import type { ApiResponse } from '../shared/contracts';
import { JiraApiError } from './services/jiraService';
import { StorageError } from './services/storageService';

type ErrorCode = NonNullable<ApiResponse<unknown>['error']>['code'];

export type Input = Record<string, unknown>;

export class RequestError extends Error {
  constructor(message: string, readonly code: ErrorCode = 'VALIDATION_ERROR') {
    super(message);
  }
}

export function asInput(value: unknown): Input {
  if (value == null) return {};
  if (typeof value === 'object' && !Array.isArray(value)) return value as Input;
  throw new RequestError('Expected an object containing the request inputs.');
}

export function optionalText(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new RequestError(`${field} must be a string.`);
  return value.trim();
}

export function requiredText(value: unknown, field: string): string {
  const text = optionalText(value, field);
  if (!text) throw new RequestError(`${field} is required.`);
  return text;
}

export function issueKey(value: unknown): string {
  const key = requiredText(value, 'issueKey').toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*-[1-9]\d*$/.test(key)) {
    throw new RequestError('issueKey must be a Jira issue key, for example PROJ-123.');
  }
  return key;
}

export function criterionId(value: unknown): string {
  const id = requiredText(value, 'acId').toUpperCase();
  if (!/^AC-[1-9]\d*$/.test(id)) throw new RequestError('acId must look like AC-1.');
  return id;
}

export function optionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  throw new RequestError(`${field} must be true or false.`);
}

export function textList(value: unknown, field: string): string[] {
  if (value === undefined) return [];
  let items: unknown = value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return [];
    let parsedArray: unknown[] | undefined;
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed)) parsedArray = parsed;
      } catch {
        // Fall back to delimiter splitting for plain text that merely starts and ends with brackets.
      }
    }
    if (parsedArray !== undefined) {
      items = parsedArray;
    } else if (/[\r\n]/.test(trimmed)) {
      items = trimmed.split(/[\r\n]+/);
    } else {
      items = trimmed.split(',');
    }
  }
  if (!Array.isArray(items)) {
    throw new RequestError(`${field} must be a JSON string array, comma- or newline-separated string, or a string array.`);
  }
  const entries = items.map((item) => optionalText(item, field) ?? '');
  return [...new Set(entries.filter(Boolean))];
}

export function failure<T>(error: unknown, data?: T): ApiResponse<T> {
  let detail: NonNullable<ApiResponse<T>['error']>;
  if (error instanceof RequestError) {
    detail = { code: error.code, message: error.message };
  } else if (error instanceof JiraApiError) {
    detail = { code: error.status === 404 ? 'NOT_FOUND' : 'JIRA_API_ERROR', message: error.message };
  } else if (error instanceof StorageError) {
    detail = { code: 'STORAGE_ERROR', message: error.message };
  } else {
    console.error('Unexpected SpecBridge error', error instanceof Error ? error.name : typeof error);
    detail = { code: 'UNKNOWN', message: 'An unexpected SpecBridge error occurred.' };
  }
  return data === undefined ? { ok: false, error: detail } : { ok: false, data, error: detail };
}

export async function respond<T>(action: () => Promise<T>): Promise<ApiResponse<T>> {
  try {
    return { ok: true, data: await action() };
  } catch (error) {
    return failure<T>(error);
  }
}
