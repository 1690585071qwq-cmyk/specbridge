import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Code,
  ErrorMessage,
  Heading,
  Inline,
  LoadingButton,
  Lozenge,
  SectionMessage,
  SectionMessageAction,
  Spinner,
  Stack,
  Text,
  Textfield,
  useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import {
  RESOLVER_KEYS,
  type AcceptanceCriterion,
  type ActionSource,
  type ApiResponse,
  type SpecBridgeRecord,
  type VerificationSummary,
} from '../shared/contracts';
import { AcceptanceCriterionCard } from './AcceptanceCriterionCard';
import { DevSyncTimeline } from './DevSyncTimeline';
import {
  addAcBarStyles,
  centerLoadingBoxStyles,
  flexGrowBoxStyles,
  panelContainerStyles,
  sectionCardStyles,
  summaryContentBoxStyles,
} from './styles';
import {
  clampReadinessScore,
  computeVerificationSummary,
  extractErrorMessage,
  extractRecordCandidate,
  extractServerVerificationSummary,
  isSpecBridgeRecord,
  normalizeRecord,
  readIssueKeyFromContext,
  sortLogsNewestFirst,
  unwrapApiResponse,
  type BannerFeedback,
  type PanelDataPayload,
  type PostCommentResult,
} from './verificationHelpers';
import { VerificationSummaryBar } from './VerificationSummaryBar';

const App = () => {
  // Read Jira issue context (`extension.issue.key`) provided by Forge runtime.
  const productContext = useProductContext();
  const contextIssueKey = readIssueKeyFromContext(productContext);

  // Core SpecBridge record and optional server-supplied verification summary.
  const [record, setRecord] = useState<SpecBridgeRecord | null>(null);
  const [serverSummary, setServerSummary] = useState<VerificationSummary | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isPostingComment, setIsPostingComment] = useState<boolean>(false);
  const [isAddingAc, setIsAddingAc] = useState<boolean>(false);

  // Per-criterion in-flight tracking to disable controls and prevent double submissions.
  const [togglingAcIds, setTogglingAcIds] = useState<Record<string, boolean>>({});
  const [deletingAcIds, setDeletingAcIds] = useState<Record<string, boolean>>({});
  const [savingAcIds, setSavingAcIds] = useState<Record<string, boolean>>({});

  // Inline AC text editor state (one active editor at a time for focused flow).
  const [editingAcId, setEditingAcId] = useState<string | null>(null);
  const [editDraftText, setEditDraftText] = useState<string>('');
  const [editError, setEditError] = useState<string | null>(null);

  // Per-criterion proof details expansion map.
  const [expandedProofIds, setExpandedProofIds] = useState<Record<string, boolean>>({});

  // Controlled state for adding a new Acceptance Criterion from the panel.
  const [newAcText, setNewAcText] = useState<string>('');
  const [acInputError, setAcInputError] = useState<string | null>(null);

  // Top-level inline feedback banner for API errors or comment confirmations.
  const [feedback, setFeedback] = useState<BannerFeedback | null>(null);

  // Synchronous ref locks prevent rapid double-click races before React re-renders.
  const refreshLockRef = useRef<boolean>(false);
  const commentLockRef = useRef<boolean>(false);
  const addAcLockRef = useRef<boolean>(false);
  const acMutationLockRef = useRef<Set<string>>(new Set());

  const activeIssueKey = record?.issueKey || contextIssueKey || '';

  /**
   * Builds a clean resolver payload including `issueKey` when available while
   * staying compatible with resolvers reading `request.context.extension.issue.key`.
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
   * Loads (or refreshes) the SpecBridge record from `getPanelData`.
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

        const nextRecord = normalizeRecord(extractRecordCandidate(res.data), contextIssueKey ?? '');
        setRecord(nextRecord);
        setServerSummary(extractServerVerificationSummary(res.data));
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

  // Initial load & safe re-fetch if Jira switches to a different issue key.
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
      setEditingAcId(null);
      setEditDraftText('');
      setEditError(null);
      setExpandedProofIds({});
      void loadPanelData('initial');
    }
  }, [contextIssueKey, loadPanelData]);

  useEffect(() => {
    if (record?.issueKey) {
      loadedIssueKeyRef.current = record.issueKey;
    }
  }, [record?.issueKey]);

  /**
   * Applies an updated record returned by a mutation resolver and clears any
   * cached server summary so counts always reflect the latest criteria immediately.
   */
  const applyMutatedRecord = useCallback((nextRecord: SpecBridgeRecord) => {
    setServerSummary(null);
    setRecord(nextRecord);
  }, []);

  /**
   * Manually toggles an Acceptance Criterion between completed (`MANUAL`) and open.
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
          applyMutatedRecord(res.data);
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
    [applyMutatedRecord, buildIssuePayload, loadPanelData]
  );

  /**
   * Enters inline edit mode for a single AC card.
   */
  const handleStartEditAc = useCallback((criterion: AcceptanceCriterion) => {
    setEditingAcId(criterion.id);
    setEditDraftText(criterion.text);
    setEditError(null);
  }, []);

  /**
   * Cancels inline editing without mutating the criterion.
   */
  const handleCancelEditAc = useCallback(() => {
    setEditingAcId(null);
    setEditDraftText('');
    setEditError(null);
  }, []);

  /**
   * Updates the controlled draft input while clearing stale validation errors.
   */
  const handleChangeEditDraft = useCallback((value: string) => {
    setEditDraftText(value);
    setEditError((prev) => (prev ? null : prev));
  }, []);

  /**
   * Saves an inline AC text edit via `updateAcText`.
   * When an edited AC was previously `VERIFIED`, the backend immediately marks
   * it `STALE`, flipping the card amber and revealing the spec diff on screen.
   */
  const handleSaveEditAc = useCallback(
    async (criterion: AcceptanceCriterion) => {
      const trimmed = editDraftText.trim();
      if (!trimmed) {
        setEditError('Please enter a non-empty acceptance criterion before saving.');
        return;
      }

      if (trimmed === criterion.text) {
        setEditingAcId(null);
        setEditDraftText('');
        setEditError(null);
        return;
      }

      if (acMutationLockRef.current.has(criterion.id)) {
        return;
      }
      acMutationLockRef.current.add(criterion.id);
      setSavingAcIds((prev) => ({ ...prev, [criterion.id]: true }));
      setEditError(null);
      setFeedback(null);

      try {
        const raw = await invoke<ApiResponse<SpecBridgeRecord | unknown>>(
          RESOLVER_KEYS.UPDATE_AC_TEXT,
          buildIssuePayload({
            acId: criterion.id,
            text: trimmed,
          })
        );
        const res = unwrapApiResponse<SpecBridgeRecord | unknown>(raw);

        if (!res.ok) {
          setEditError(
            extractErrorMessage(res.error, 'Failed to save acceptance criterion text.')
          );
          return;
        }

        if (isSpecBridgeRecord(res.data)) {
          applyMutatedRecord(res.data);
        } else {
          await loadPanelData('refresh');
        }
        setEditingAcId(null);
        setEditDraftText('');
        setEditError(null);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unexpected error while saving criterion text.';
        setEditError(message);
      } finally {
        acMutationLockRef.current.delete(criterion.id);
        setSavingAcIds((prev) => {
          const next = { ...prev };
          delete next[criterion.id];
          return next;
        });
      }
    },
    [applyMutatedRecord, buildIssuePayload, editDraftText, loadPanelData]
  );

  /**
   * Toggles the expandable Proof receipt details box for a single AC card.
   */
  const handleToggleProof = useCallback((acId: string) => {
    setExpandedProofIds((prev) => ({
      ...prev,
      [acId]: !prev[acId],
    }));
  }, []);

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
        applyMutatedRecord(res.data);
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
  }, [applyMutatedRecord, buildIssuePayload, loadPanelData, newAcText]);

  /**
   * Deletes an Acceptance Criterion card via `deleteAc`.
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

        if (editingAcId === criterion.id) {
          setEditingAcId(null);
          setEditDraftText('');
          setEditError(null);
        }
        setExpandedProofIds((prev) => {
          if (!prev[criterion.id]) {
            return prev;
          }
          const next = { ...prev };
          delete next[criterion.id];
          return next;
        });

        if (isSpecBridgeRecord(res.data)) {
          applyMutatedRecord(res.data);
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
    [applyMutatedRecord, buildIssuePayload, editingAcId, loadPanelData]
  );

  /**
   * Posts a formatted SpecBridge summary snapshot back to Jira issue comments.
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
          title: 'Failed to post summary comment',
          message: extractErrorMessage(
            res.error,
            'Unable to post SpecBridge summary to Jira comments.'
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
        title: 'Summary comment posted to Jira',
        message: commentId
          ? `Posted SpecBridge verification and AC progress snapshot as Jira comment #${commentId}.`
          : 'Posted the latest SpecBridge verification summary and acceptance criteria snapshot to Jira comments.',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error while posting Jira comment.';
      setFeedback({
        appearance: 'error',
        title: 'Failed to post summary comment',
        message,
      });
    } finally {
      commentLockRef.current = false;
      setIsPostingComment(false);
    }
  }, [buildIssuePayload]);

  // Derived view models computed cleanly from the active record.
  const acceptanceCriteria = useMemo(
    () => record?.acceptanceCriteria ?? [],
    [record?.acceptanceCriteria]
  );
  const verificationSummary = useMemo(() => {
    const derived = computeVerificationSummary(acceptanceCriteria);
    if (
      serverSummary &&
      serverSummary.total === derived.total &&
      serverSummary.verified === derived.verified &&
      serverSummary.manual === derived.manual &&
      serverSummary.stale === derived.stale &&
      serverSummary.failed === derived.failed &&
      serverSummary.pending === derived.pending
    ) {
      return serverSummary;
    }
    return derived;
  }, [acceptanceCriteria, serverSummary]);
  const sortedDevSyncLogs = useMemo(
    () => sortLogsNewestFirst(record?.devSyncLogs ?? []),
    [record?.devSyncLogs]
  );

  const clampedScore = clampReadinessScore(record?.readinessScore);
  const hasRefinedSummary = Boolean(
    record?.refinedSummary && record.refinedSummary.trim().length > 0
  );

  // Full-panel loading indicator during initial hydration.
  if (isInitialLoading) {
    return (
      <Box xcss={centerLoadingBoxStyles}>
        <Stack space="space.150" alignInline="center">
          <Spinner size="medium" label="Loading SpecBridge verification panel" />
          <Text color="color.text.subtle">
            Loading verification status, acceptance criteria, and dev sync timeline...
          </Text>
        </Stack>
      </Box>
    );
  }

  // Initial load failed before any record was retrieved: show actionable error + Retry.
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
        {/* Global Inline API Error or Success Confirmation Banner */}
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

        {/* MODULE 1: Top Verification Summary Bar (Whole-Issue Truth + Primary Actions) */}
        <VerificationSummaryBar
          issueKey={activeIssueKey}
          summary={verificationSummary}
          readinessScore={clampedScore}
          updatedAt={record.updatedAt}
          isRefreshing={isRefreshing}
          isPostingComment={isPostingComment}
          onRefresh={() => void loadPanelData('refresh')}
          onPostSummaryComment={() => void handlePostSummaryComment()}
        />

        {/* MODULE 2: Acceptance Criteria Cards (5-State Hierarchy, Inline Edit & Proofs) */}
        <Box xcss={sectionCardStyles}>
          <Stack space="space.150">
            <Inline spread="space-between" alignBlock="center" shouldWrap rowSpace="space.075">
              <Inline space="space.100" alignBlock="center">
                <Heading size="small">Acceptance Criteria</Heading>
                <Badge
                  appearance={
                    verificationSummary.total > 0 &&
                    verificationSummary.verified === verificationSummary.total
                      ? 'added'
                      : 'default'
                  }
                  max={999}
                >
                  {acceptanceCriteria.length}
                </Badge>
              </Inline>
              <Text size="small" color="color.text.subtle">
                Synced across Jira UI, Rovo Agent &amp; IDE MCP
              </Text>
            </Inline>

            {/* AC Cards List or Empty State */}
            {acceptanceCriteria.length === 0 ? (
              <SectionMessage appearance="information" title="No acceptance criteria yet">
                <Text>
                  Add your first testable criterion below, or ask SpecBridge Rovo Agent to draft an
                  AC checklist for this issue automatically.
                </Text>
              </SectionMessage>
            ) : (
              <Stack space="space.150">
                {acceptanceCriteria.map((criterion) => {
                  const isEditing = editingAcId === criterion.id;
                  return (
                    <AcceptanceCriterionCard
                      key={criterion.id}
                      criterion={criterion}
                      isToggling={Boolean(togglingAcIds[criterion.id])}
                      isDeleting={Boolean(deletingAcIds[criterion.id])}
                      isSavingText={Boolean(savingAcIds[criterion.id])}
                      isEditing={isEditing}
                      draftText={isEditing ? editDraftText : criterion.text}
                      editError={isEditing ? editError : null}
                      isProofExpanded={Boolean(expandedProofIds[criterion.id])}
                      onToggle={(item) => void handleToggleAc(item)}
                      onDelete={(item) => void handleDeleteAc(item)}
                      onStartEdit={handleStartEditAc}
                      onChangeDraft={handleChangeEditDraft}
                      onSaveEdit={(item) => void handleSaveEditAc(item)}
                      onCancelEdit={handleCancelEditAc}
                      onToggleProof={handleToggleProof}
                    />
                  );
                })}
              </Stack>
            )}

            {/* Quick Add AC Footer Bar */}
            <Box xcss={addAcBarStyles}>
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
            </Box>
          </Stack>
        </Box>

        {/* MODULE 3: Refined Requirement Summary */}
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

        {/* MODULE 4: Local Dev Sync Timeline (Reverse Chronological Order) */}
        <DevSyncTimeline logs={sortedDevSyncLogs} />
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
