import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Checkbox,
  Code,
  ErrorMessage,
  Heading,
  Inline,
  List,
  ListItem,
  LoadingButton,
  Lozenge,
  ProgressBar,
  SectionMessage,
  SectionMessageAction,
  Spinner,
  Stack,
  Text,
  Textfield,
  useProductContext,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import {
  RESOLVER_KEYS,
  type AcceptanceCriterion,
  type ActionSource,
  type ApiResponse,
  type DevSyncLog,
  type SpecBridgeRecord,
} from '../shared/contracts';

/**
 * UI Kit styling tokens created via Forge's `xcss` helper.
 * Forge UI Kit does not permit arbitrary raw CSS or HTML elements, so all
 * layout surfaces use Atlassian Design System tokens on `Box` containers.
 */
const panelContainerStyles = xcss({
  paddingBlock: 'space.100',
});

const sectionCardStyles = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.medium',
  padding: 'space.200',
});

const acItemCardStyles = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

const acItemVerifiedCardStyles = xcss({
  backgroundColor: 'color.background.accent.green.subtlest',
  borderColor: 'color.border.success.subtle',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

const evidenceBoxStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  paddingBlock: 'space.075',
  paddingInline: 'space.100',
});

const timelineCardStyles = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

const summaryContentBoxStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

const flexGrowBoxStyles = xcss({
  flexGrow: 1,
});

const centerLoadingBoxStyles = xcss({
  paddingBlock: 'space.400',
  textAlign: 'center',
});

type SourceBadgeMeta = {
  label: string;
  appearance: 'default' | 'discovery' | 'inprogress';
};

type BannerFeedback = {
  appearance: 'error' | 'success';
  title: string;
  message: string;
};

type PostCommentResult = {
  commentId?: string;
  message?: string;
};

type PanelDataPayload =
  | SpecBridgeRecord
  | {
      issue?: {
        key?: string;
        summary?: string;
        description?: string;
        status?: string;
      };
      record?: Partial<SpecBridgeRecord>;
    };

/**
 * Maps each `ActionSource` (`ui`, `agent`, `mcp`) to a distinct Atlassian
 * Design System Lozenge style so reviewers can immediately tell whether an
 * update came from Jira UI, Rovo Agent, or an external IDE MCP client.
 */
const SOURCE_META: Record<ActionSource, SourceBadgeMeta> = {
  ui: { label: 'UI', appearance: 'default' },
  agent: { label: 'ROVO AGENT', appearance: 'discovery' },
  mcp: { label: 'IDE MCP', appearance: 'inprogress' },
};

/**
 * Clamps any backend readiness score into the safe 0–100 integer display range.
 */
function clampReadinessScore(score: number | undefined): number {
  if (typeof score !== 'number' || Number.isNaN(score)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Determines the semantic label and Lozenge color for the 0–100 readiness score.
 */
function getReadinessStatus(score: number): {
  label: string;
  lozengeAppearance: 'success' | 'inprogress' | 'moved' | 'default';
  badgeAppearance: 'added' | 'primary' | 'important' | 'default';
} {
  if (score >= 100) {
    return {
      label: 'READY TO SHIP',
      lozengeAppearance: 'success',
      badgeAppearance: 'added',
    };
  }
  if (score >= 60) {
    return {
      label: 'IN PROGRESS',
      lozengeAppearance: 'inprogress',
      badgeAppearance: 'primary',
    };
  }
  if (score > 0) {
    return {
      label: 'EARLY STAGE',
      lozengeAppearance: 'moved',
      badgeAppearance: 'important',
    };
  }
  return {
    label: 'NEEDS SPEC',
    lozengeAppearance: 'default',
    badgeAppearance: 'default',
  };
}

/**
 * Safely formats ISO-8601 timestamps into a compact, readable UTC/local string.
 */
function formatTimestamp(isoString?: string): string {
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
function unwrapApiResponse<T>(raw: unknown): ApiResponse<T> {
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
 * `SpecBridgeRecord`. This allows mutation resolvers to return either the
 * refreshed record directly or a lightweight acknowledgement.
 */
function isSpecBridgeRecord(value: unknown): value is SpecBridgeRecord {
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
function extractRecordCandidate(data: unknown): Partial<SpecBridgeRecord> | undefined {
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
function normalizeRecord(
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
function extractErrorMessage(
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
function readIssueKeyFromContext(context: ReturnType<typeof useProductContext>): string | undefined {
  const extension = context?.extension as
    | { issue?: { key?: string } }
    | undefined;
  return typeof extension?.issue?.key === 'string' ? extension.issue.key : undefined;
}

/**
 * Sorts `devSyncLogs` in reverse chronological order (newest sync at the top)
 * without mutating the source array. When timestamps are equal or unparseable,
 * later entries in the source array are placed first.
 */
function sortLogsNewestFirst(logs: DevSyncLog[]): DevSyncLog[] {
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

const App = () => {
  // Read Jira issue context (e.g., `extension.issue.key`) provided by Forge runtime.
  const productContext = useProductContext();
  const contextIssueKey = readIssueKeyFromContext(productContext);

  // Core SpecBridge record state returned by `getPanelData`.
  const [record, setRecord] = useState<SpecBridgeRecord | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isPostingComment, setIsPostingComment] = useState<boolean>(false);
  const [isAddingAc, setIsAddingAc] = useState<boolean>(false);

  // Per-criterion in-flight tracking to disable buttons and prevent double clicks.
  const [togglingAcIds, setTogglingAcIds] = useState<Record<string, boolean>>({});
  const [deletingAcIds, setDeletingAcIds] = useState<Record<string, boolean>>({});

  // Controlled state for adding a new Acceptance Criterion from the panel.
  const [newAcText, setNewAcText] = useState<string>('');
  const [acInputError, setAcInputError] = useState<string | null>(null);

  // Top-level API error or success confirmation banner.
  const [feedback, setFeedback] = useState<BannerFeedback | null>(null);

  // Synchronous ref locks prevent rapid double-click race conditions before React re-renders.
  const refreshLockRef = useRef<boolean>(false);
  const commentLockRef = useRef<boolean>(false);
  const addAcLockRef = useRef<boolean>(false);
  const acMutationLockRef = useRef<Set<string>>(new Set());

  const activeIssueKey = record?.issueKey || contextIssueKey || '';

  /**
   * Builds a clean resolver payload that includes `issueKey` when available,
   * while remaining compatible with resolvers that read `req.context.extension.issue.key`.
   */
  const buildIssuePayload = useCallback(
    <T extends Record<string, unknown>>(extra?: T): Record<string, unknown> => {
      const issueKey = record?.issueKey || contextIssueKey;
      return {
        ...(issueKey ? { issueKey } : {}),
        ...(extra ?? {}),
      };
    },
    [contextIssueKey, record?.issueKey]
  );

  /**
   * Loads (or refreshes) the SpecBridge panel record from the `getPanelData` resolver.
   */
  const loadPanelData = useCallback(
    async (mode: 'initial' | 'refresh' = 'refresh') => {
      if (refreshLockRef.current) {
        return;
      }
      refreshLockRef.current = true;

      if (mode === 'initial') {
        setIsInitialLoading(true);
      } else {
        setIsRefreshing(true);
      }

      try {
        const raw = await invoke<ApiResponse<PanelDataPayload>>(
          RESOLVER_KEYS.GET_PANEL_DATA,
          contextIssueKey ? { issueKey: contextIssueKey } : {}
        );
        const res = unwrapApiResponse<PanelDataPayload>(raw);

        if (!res.ok) {
          setFeedback({
            appearance: 'error',
            title: 'Failed to load SpecBridge data',
            message: extractErrorMessage(
              res.error,
              'Could not fetch the SpecBridge record for this Jira issue.'
            ),
          });
          return;
        }

        // Unwrap `{ issue, record }` or flat `SpecBridgeRecord` so empty states and stored records render cleanly.
        const nextRecord = normalizeRecord(extractRecordCandidate(res.data), contextIssueKey ?? '');
        setRecord(nextRecord);
        setFeedback((prev) => (prev?.appearance === 'error' ? null : prev));
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unexpected error while loading SpecBridge data.';
        setFeedback({
          appearance: 'error',
          title: 'Connection error',
          message,
        });
      } finally {
        refreshLockRef.current = false;
        setIsInitialLoading(false);
        setIsRefreshing(false);
      }
    },
    [contextIssueKey]
  );

  // Track initial fetch and avoid a redundant spinner flash when `useProductContext` hydrates
  // for the same Jira issue, while still retrying once if the initial load ran before hydration
  // and failed, or if Jira switches to a different issue key.
  const hasInitialFetchRef = useRef<boolean>(false);
  const lastAttemptedIssueKeyRef = useRef<string | undefined>(undefined);
  const loadedIssueKeyRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!hasInitialFetchRef.current) {
      hasInitialFetchRef.current = true;
      lastAttemptedIssueKeyRef.current = contextIssueKey;
      void loadPanelData('initial');
      return;
    }

    if (!contextIssueKey || contextIssueKey === lastAttemptedIssueKeyRef.current) {
      return;
    }

    lastAttemptedIssueKeyRef.current = contextIssueKey;
    if (!loadedIssueKeyRef.current || loadedIssueKeyRef.current !== contextIssueKey) {
      void loadPanelData('initial');
    }
  }, [contextIssueKey, loadPanelData]);

  useEffect(() => {
    if (record?.issueKey) {
      loadedIssueKeyRef.current = record.issueKey;
    }
  }, [record?.issueKey]);

  /**
   * Toggles a single Acceptance Criterion between done and undone via `toggleAc`.
   */
  const handleToggleAc = useCallback(
    async (criterion: AcceptanceCriterion) => {
      if (acMutationLockRef.current.has(criterion.id)) {
        return;
      }
      acMutationLockRef.current.add(criterion.id);
      setTogglingAcIds((prev) => ({ ...prev, [criterion.id]: true }));
      setFeedback(null);

      try {
        const nextDone = !criterion.done;
        const raw = await invoke<ApiResponse<SpecBridgeRecord | unknown>>(
          RESOLVER_KEYS.TOGGLE_AC,
          buildIssuePayload({
            id: criterion.id,
            acId: criterion.id,
            done: nextDone,
            source: 'ui' as ActionSource,
          })
        );
        const res = unwrapApiResponse<SpecBridgeRecord | unknown>(raw);

        if (!res.ok) {
          setFeedback({
            appearance: 'error',
            title: `Could not update ${criterion.id}`,
            message: extractErrorMessage(
              res.error,
              'Failed to update acceptance criterion status.'
            ),
          });
          return;
        }

        if (isSpecBridgeRecord(res.data)) {
          setRecord(res.data);
        } else {
          await loadPanelData('refresh');
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unexpected error while toggling criterion.';
        setFeedback({
          appearance: 'error',
          title: `Could not update ${criterion.id}`,
          message,
        });
      } finally {
        acMutationLockRef.current.delete(criterion.id);
        setTogglingAcIds((prev) => {
          const next = { ...prev };
          delete next[criterion.id];
          return next;
        });
      }
    },
    [buildIssuePayload, loadPanelData]
  );

  /**
   * Validates and appends a new Acceptance Criterion via `addAc`.
   */
  const handleAddAc = useCallback(async () => {
    const trimmed = newAcText.trim();
    if (!trimmed) {
      setAcInputError('Please enter a testable acceptance criterion before adding.');
      return;
    }

    if (addAcLockRef.current) {
      return;
    }
    addAcLockRef.current = true;
    setIsAddingAc(true);
    setAcInputError(null);
    setFeedback(null);

    try {
      const raw = await invoke<ApiResponse<SpecBridgeRecord | unknown>>(
        RESOLVER_KEYS.ADD_AC,
        buildIssuePayload({
          text: trimmed,
          source: 'ui' as ActionSource,
        })
      );
      const res = unwrapApiResponse<SpecBridgeRecord | unknown>(raw);

      if (!res.ok) {
        setFeedback({
          appearance: 'error',
          title: 'Could not add acceptance criterion',
          message: extractErrorMessage(res.error, 'Failed to add acceptance criterion.'),
        });
        return;
      }

      setNewAcText('');
      if (isSpecBridgeRecord(res.data)) {
        setRecord(res.data);
      } else {
        await loadPanelData('refresh');
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error while adding criterion.';
      setFeedback({
        appearance: 'error',
        title: 'Could not add acceptance criterion',
        message,
      });
    } finally {
      addAcLockRef.current = false;
      setIsAddingAc(false);
    }
  }, [buildIssuePayload, loadPanelData, newAcText]);

  /**
   * Deletes an Acceptance Criterion row via `deleteAc`.
   */
  const handleDeleteAc = useCallback(
    async (criterion: AcceptanceCriterion) => {
      if (acMutationLockRef.current.has(criterion.id)) {
        return;
      }
      acMutationLockRef.current.add(criterion.id);
      setDeletingAcIds((prev) => ({ ...prev, [criterion.id]: true }));
      setFeedback(null);

      try {
        const raw = await invoke<ApiResponse<SpecBridgeRecord | unknown>>(
          RESOLVER_KEYS.DELETE_AC,
          buildIssuePayload({
            id: criterion.id,
            acId: criterion.id,
            source: 'ui' as ActionSource,
          })
        );
        const res = unwrapApiResponse<SpecBridgeRecord | unknown>(raw);

        if (!res.ok) {
          setFeedback({
            appearance: 'error',
            title: `Could not delete ${criterion.id}`,
            message: extractErrorMessage(res.error, 'Failed to delete acceptance criterion.'),
          });
          return;
        }

        if (isSpecBridgeRecord(res.data)) {
          setRecord(res.data);
        } else {
          await loadPanelData('refresh');
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unexpected error while deleting criterion.';
        setFeedback({
          appearance: 'error',
          title: `Could not delete ${criterion.id}`,
          message,
        });
      } finally {
        acMutationLockRef.current.delete(criterion.id);
        setDeletingAcIds((prev) => {
          const next = { ...prev };
          delete next[criterion.id];
          return next;
        });
      }
    },
    [buildIssuePayload, loadPanelData]
  );

  /**
   * One-click action to write a formatted SpecBridge delivery summary back to
   * Jira issue comments via `postSummaryComment`.
   */
  const handlePostSummaryComment = useCallback(async () => {
    if (commentLockRef.current) {
      return;
    }
    commentLockRef.current = true;
    setIsPostingComment(true);
    setFeedback(null);

    try {
      const raw = await invoke<ApiResponse<PostCommentResult | SpecBridgeRecord | null>>(
        RESOLVER_KEYS.POST_SUMMARY_COMMENT,
        buildIssuePayload()
      );
      const res = unwrapApiResponse<PostCommentResult | SpecBridgeRecord | null>(raw);

      if (!res.ok) {
        setFeedback({
          appearance: 'error',
          title: 'Failed to post progress comment',
          message: extractErrorMessage(
            res.error,
            'Unable to post SpecBridge progress summary to Jira comments.'
          ),
        });
        return;
      }

      const commentId =
        res.data && typeof res.data === 'object' && 'commentId' in res.data && res.data.commentId
          ? String(res.data.commentId)
          : undefined;

      setFeedback({
        appearance: 'success',
        title: 'Progress summary posted to Jira',
        message: commentId
          ? `Posted SpecBridge readiness and AC progress snapshot as Jira comment #${commentId}.`
          : 'Posted the latest SpecBridge readiness score, acceptance criteria progress, and risks to Jira comments.',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error while posting Jira comment.';
      setFeedback({
        appearance: 'error',
        title: 'Failed to post progress comment',
        message,
      });
    } finally {
      commentLockRef.current = false;
      setIsPostingComment(false);
    }
  }, [buildIssuePayload]);

  // Derived view metrics computed cleanly from the active record.
  const acceptanceCriteria = useMemo(
    () => record?.acceptanceCriteria ?? [],
    [record?.acceptanceCriteria]
  );
  const verifiedAcCount = useMemo(
    () => acceptanceCriteria.filter((item) => item.status === 'VERIFIED').length,
    [acceptanceCriteria]
  );
  const sortedDevSyncLogs = useMemo(
    () => sortLogsNewestFirst(record?.devSyncLogs ?? []),
    [record?.devSyncLogs]
  );

  const clampedScore = clampReadinessScore(record?.readinessScore);
  const readinessStatus = getReadinessStatus(clampedScore);
  const hasRefinedSummary = Boolean(record?.refinedSummary && record.refinedSummary.trim().length > 0);

  // Full-panel loading indicator during initial hydration.
  if (isInitialLoading) {
    return (
      <Box xcss={centerLoadingBoxStyles}>
        <Stack space="space.150" alignInline="center">
          <Spinner size="medium" label="Loading SpecBridge delivery panel" />
          <Text color="color.text.subtle">
            Loading SpecBridge spec, acceptance criteria, and dev sync timeline...
          </Text>
        </Stack>
      </Box>
    );
  }

  // Initial load failed before any record was retrieved: show actionable error + Retry button.
  if (!record) {
    return (
      <Box xcss={panelContainerStyles}>
        <Stack space="space.200">
          <SectionMessage
            appearance="error"
            title={feedback?.title ?? 'Unable to load SpecBridge'}
            actions={[
              <SectionMessageAction key="retry" onClick={() => void loadPanelData('initial')}>
                Retry
              </SectionMessageAction>,
            ]}
          >
            <Text>
              {feedback?.message ??
                'SpecBridge could not load data for this Jira issue. Please try refreshing.'}
            </Text>
          </SectionMessage>
        </Stack>
      </Box>
    );
  }

  return (
    <Box xcss={panelContainerStyles}>
      <Stack space="space.200">
        {/* Global API Error or Success Confirmation Banner */}
        {feedback && (
          <SectionMessage
            appearance={feedback.appearance}
            title={feedback.title}
            actions={[
              <SectionMessageAction key="dismiss" onClick={() => setFeedback(null)}>
                Dismiss
              </SectionMessageAction>,
            ]}
          >
            <Text>{feedback.message}</Text>
          </SectionMessage>
        )}

        {/* MODULE 1: Top Status Bar — Readiness Score, Refresh & Post Summary Comment */}
        <Box xcss={sectionCardStyles}>
          <Stack space="space.150">
            <Inline spread="space-between" alignBlock="center" shouldWrap rowSpace="space.100">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Heading size="medium">SpecBridge Delivery Hub</Heading>
                {activeIssueKey && <Code>{activeIssueKey}</Code>}
                <Lozenge appearance={readinessStatus.lozengeAppearance} isBold>
                  {readinessStatus.label}
                </Lozenge>
              </Inline>

              <Inline space="space.100" alignBlock="center" shouldWrap>
                <LoadingButton
                  appearance="subtle"
                  isLoading={isRefreshing}
                  isDisabled={isRefreshing || isPostingComment}
                  onClick={() => void loadPanelData('refresh')}
                >
                  Refresh
                </LoadingButton>
                <LoadingButton
                  appearance="primary"
                  isLoading={isPostingComment}
                  isDisabled={isPostingComment || isRefreshing}
                  onClick={() => void handlePostSummaryComment()}
                >
                  Post Summary Comment
                </LoadingButton>
              </Inline>
            </Inline>

            <Stack space="space.075">
              <Inline spread="space-between" alignBlock="center" shouldWrap>
                <Inline space="space.100" alignBlock="center">
                  <Text weight="semibold">Delivery Readiness</Text>
                  <Badge appearance={readinessStatus.badgeAppearance} max={100}>
                    {clampedScore}
                  </Badge>
                  <Text size="small" color="color.text.subtle">
                    / 100
                  </Text>
                </Inline>

                <Inline space="space.150" alignBlock="center">
                  <Text size="small" color="color.text.subtle">
                    {verifiedAcCount} / {acceptanceCriteria.length} ACs verified
                  </Text>
                  {record.updatedAt && (
                    <Text size="small" color="color.text.subtlest">
                      Updated {formatTimestamp(record.updatedAt)}
                    </Text>
                  )}
                </Inline>
              </Inline>

              <ProgressBar
                ariaLabel={`Delivery readiness score: ${clampedScore} out of 100`}
                value={clampedScore / 100}
                appearance={clampedScore >= 100 ? 'success' : 'default'}
              />
            </Stack>
          </Stack>
        </Box>

        {/* MODULE 2: Refined Requirement Summary */}
        <Box xcss={sectionCardStyles}>
          <Stack space="space.150">
            <Inline spread="space-between" alignBlock="center">
              <Heading size="small">Refined Requirement Summary</Heading>
              <Lozenge appearance={hasRefinedSummary ? 'success' : 'default'}>
                {hasRefinedSummary ? 'SPEC READY' : 'UNREFINED'}
              </Lozenge>
            </Inline>

            {hasRefinedSummary ? (
              <Box xcss={summaryContentBoxStyles}>
                <Text>{record.refinedSummary}</Text>
              </Box>
            ) : (
              <SectionMessage
                appearance="discovery"
                title="No refined spec yet — try SpecBridge Rovo Agent"
              >
                <Text>
                  Ask the SpecBridge Delivery Architect Rovo Agent to break this Jira issue down
                  into a clear User Story and testable Acceptance Criteria, or run{' '}
                  <Code>upsert-spec-and-ac</Code> from Cursor / Claude Code via Atlassian Remote
                  MCP.
                </Text>
              </SectionMessage>
            )}
          </Stack>
        </Box>

        {/* MODULE 3: Acceptance Criteria (AC) Checklist */}
        <Box xcss={sectionCardStyles}>
          <Stack space="space.150">
            <Inline spread="space-between" alignBlock="center">
              <Inline space="space.100" alignBlock="center">
                <Heading size="small">Acceptance Criteria</Heading>
                <Badge appearance={verifiedAcCount === acceptanceCriteria.length && acceptanceCriteria.length > 0 ? 'added' : 'default'} max={999}>
                  {acceptanceCriteria.length}
                </Badge>
              </Inline>
              <Text size="small" color="color.text.subtle">
                Synced across Jira UI, Rovo Agent &amp; IDE MCP
              </Text>
            </Inline>

            {/* Quick Add AC Input Bar */}
            <Stack space="space.050">
              <Inline space="space.100" alignBlock="center">
                <Box xcss={flexGrowBoxStyles}>
                  <Textfield
                    name="new-ac-text"
                    placeholder="Add a testable acceptance criterion (e.g., API returns 400 on empty payload)..."
                    value={newAcText}
                    isDisabled={isAddingAc}
                    isInvalid={Boolean(acInputError)}
                    onChange={(event) => {
                      setNewAcText(String(event.target.value ?? ''));
                      if (acInputError) {
                        setAcInputError(null);
                      }
                    }}
                  />
                </Box>
                <LoadingButton
                  appearance="primary"
                  isLoading={isAddingAc}
                  isDisabled={isAddingAc}
                  onClick={() => void handleAddAc()}
                >
                  Add AC
                </LoadingButton>
              </Inline>
              {acInputError && <ErrorMessage>{acInputError}</ErrorMessage>}
            </Stack>

            {/* AC Items List or Empty State */}
            {acceptanceCriteria.length === 0 ? (
              <SectionMessage appearance="information" title="No acceptance criteria yet">
                <Text>
                  Add your first testable criterion above, or ask Rovo Agent to generate an AC
                  checklist for this ticket automatically.
                </Text>
              </SectionMessage>
            ) : (
              <Stack space="space.100">
                {acceptanceCriteria.map((criterion) => {
                  const isToggling = Boolean(togglingAcIds[criterion.id]);
                  const isDeleting = Boolean(deletingAcIds[criterion.id]);
                  const isRowBusy = isToggling || isDeleting;
                  const sourceMeta = SOURCE_META[criterion.updatedBy] ?? SOURCE_META.ui;
                  const status = criterion.status ?? (criterion.done ? 'MANUAL' : 'PENDING');
                  const isVerified = status === 'VERIFIED';

                  return (
                    <Box
                      key={criterion.id}
                      xcss={isVerified ? acItemVerifiedCardStyles : acItemCardStyles}
                    >
                      <Stack space="space.100">
                        <Inline spread="space-between" alignBlock="start" space="space.100">
                          <Box xcss={flexGrowBoxStyles}>
                            <Checkbox
                              name={`ac-checkbox-${criterion.id}`}
                              value={criterion.id}
                              label={criterion.text}
                              isChecked={criterion.done}
                              isDisabled={isRowBusy}
                              onChange={() => void handleToggleAc(criterion)}
                            />
                          </Box>

                          <Inline space="space.075" alignBlock="center">
                            {isToggling && <Spinner size="small" label={`Updating ${criterion.id}`} />}
                            <Button
                              appearance="subtle"
                              spacing="compact"
                              isDisabled={isRowBusy}
                              onClick={() => void handleDeleteAc(criterion)}
                            >
                              {isDeleting ? 'Deleting...' : 'Delete'}
                            </Button>
                          </Inline>
                        </Inline>

                        {/* Criterion ID, Provenance Source Tag & Last Updated Metadata */}
                        <Inline space="space.100" alignBlock="center" shouldWrap>
                          <Code>{criterion.id}</Code>
                          <Lozenge appearance={sourceMeta.appearance} isBold>
                            {sourceMeta.label}
                          </Lozenge>
                          <Lozenge appearance={isVerified ? 'success' : 'default'}>
                            {status}
                          </Lozenge>
                          {criterion.updatedAt && (
                            <Text size="small" color="color.text.subtlest">
                              {formatTimestamp(criterion.updatedAt)}
                            </Text>
                          )}
                        </Inline>

                        {/* Optional Verification Evidence */}
                        {criterion.evidence && criterion.evidence.trim().length > 0 && (
                          <Box xcss={evidenceBoxStyles}>
                            <Text size="small" color="color.text.subtle">
                              Evidence: {criterion.evidence}
                            </Text>
                          </Box>
                        )}
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
            )}
          </Stack>
        </Box>

        {/* MODULE 4: Local Dev Sync Timeline (Reverse Chronological Order) */}
        <Box xcss={sectionCardStyles}>
          <Stack space="space.150">
            <Inline spread="space-between" alignBlock="center">
              <Inline space="space.100" alignBlock="center">
                <Heading size="small">Local Dev Sync Timeline</Heading>
                <Badge appearance="default" max={999}>
                  {sortedDevSyncLogs.length}
                </Badge>
              </Inline>
              <Text size="small" color="color.text.subtle">
                Newest first
              </Text>
            </Inline>

            {sortedDevSyncLogs.length === 0 ? (
              <SectionMessage appearance="information" title="Waiting for IDE dev sync">
                <Text>
                  No local development progress has been synced yet. Connect Cursor or Claude Code
                  using <Code>skill.md</Code> and run <Code>sync-dev-progress</Code> to stream
                  implementation summaries, changed files, and risks here.
                </Text>
              </SectionMessage>
            ) : (
              <Stack space="space.150">
                {sortedDevSyncLogs.map((log) => {
                  const sourceMeta = SOURCE_META[log.source] ?? SOURCE_META.mcp;
                  const changedFiles = Array.isArray(log.changedFiles) ? log.changedFiles : [];
                  const risks = Array.isArray(log.risks) ? log.risks : [];

                  return (
                    <Box key={log.id} xcss={timelineCardStyles}>
                      <Stack space="space.100">
                        {/* Timeline Header: Source Tag, Git Branch/Commit & Synced Timestamp */}
                        <Inline
                          spread="space-between"
                          alignBlock="center"
                          shouldWrap
                          rowSpace="space.075"
                        >
                          <Inline space="space.075" alignBlock="center" shouldWrap>
                            <Lozenge appearance={sourceMeta.appearance} isBold>
                              {sourceMeta.label}
                            </Lozenge>
                            {log.branch && <Code>branch: {log.branch}</Code>}
                            {log.commitRef && <Code>commit: {log.commitRef}</Code>}
                          </Inline>
                          <Text size="small" color="color.text.subtlest">
                            {formatTimestamp(log.syncedAt)}
                          </Text>
                        </Inline>

                        {/* Engineering Summary */}
                        <Text>{log.summary}</Text>

                        {/* Changed Files List */}
                        {changedFiles.length > 0 && (
                          <Stack space="space.050">
                            <Text size="small" weight="semibold" color="color.text.subtle">
                              Changed Files ({changedFiles.length})
                            </Text>
                            <List type="unordered">
                              {changedFiles.map((filePath, fileIndex) => (
                                <ListItem key={`${log.id}-file-${fileIndex}`}>
                                  <Code>{filePath}</Code>
                                </ListItem>
                              ))}
                            </List>
                          </Stack>
                        )}

                        {/* Highlighted Delivery Risks */}
                        {risks.length > 0 && (
                          <SectionMessage
                            appearance="warning"
                            title={`Delivery Risks (${risks.length})`}
                          >
                            <List type="unordered">
                              {risks.map((risk, riskIndex) => (
                                <ListItem key={`${log.id}-risk-${riskIndex}`}>
                                  <Text>{risk}</Text>
                                </ListItem>
                              ))}
                            </List>
                          </SectionMessage>
                        )}
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
            )}
          </Stack>
        </Box>
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
