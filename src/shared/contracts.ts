export type ActionSource = 'ui' | 'agent' | 'mcp';
export type VerificationStatus = 'PENDING' | 'MANUAL' | 'VERIFIED' | 'STALE' | 'FAILED';
export type TestCaseStatus = 'passed' | 'failed' | 'todo' | 'skipped';

export interface VerificationProof {
  commitHash: string;
  testCommand: string;
  testCaseName: string;
  testCaseStatus: TestCaseStatus;
  exitCode: number;
  summary: string;
  executedAt: string;
  verifiedSpecHash: string;
  verifiedText: string;
}

export interface AcceptanceCriterion {
  id: string; text: string; done: boolean; evidence?: string;
  updatedBy: ActionSource; updatedAt: string;
  specHash?: string;
  status?: VerificationStatus;
  proof?: VerificationProof | null;
}

export interface VerificationSummary {
  total: number;
  verified: number;
  manual: number;
  stale: number;
  failed: number;
  pending: number;
  summaryLabel: string;
}
export interface DevSyncLog {
  id: string; summary: string; changedFiles: string[]; risks: string[];
  branch?: string; commitRef?: string; source: ActionSource; syncedAt: string;
}
export interface SpecBridgeRecord {
  issueKey: string; refinedSummary: string; acceptanceCriteria: AcceptanceCriterion[];
  devSyncLogs: DevSyncLog[]; readinessScore: number; updatedAt: string;
}
export interface ApiResponse<T> {
  ok: boolean; data?: T;
  error?: { code: 'VALIDATION_ERROR'|'JIRA_API_ERROR'|'STORAGE_ERROR'|'NOT_FOUND'|'SPEC_HASH_MISMATCH'|'UNKNOWN'; message: string; };
}
export const RESOLVER_KEYS = {
  GET_PANEL_DATA: 'getPanelData', UPSERT_SPEC: 'upsertSpec', TOGGLE_AC: 'toggleAc',
  ADD_AC: 'addAc', DELETE_AC: 'deleteAc', UPDATE_AC_TEXT: 'updateAcText', POST_SUMMARY_COMMENT: 'postSummaryComment',
} as const;
