import React from 'react';
import {
  Box,
  Button,
  Checkbox,
  Code,
  CodeBlock,
  ErrorMessage,
  HelperMessage,
  Icon,
  Inline,
  LoadingButton,
  Lozenge,
  Spinner,
  Stack,
  Text,
  TextArea,
} from '@forge/react';
import type { AcceptanceCriterion } from '../shared/contracts';
import {
  AC_CARD_STYLES,
  evidenceBoxStyles,
  inlineEditContainerStyles,
  proofDetailsCardStyles,
  proofSummaryStripStyles,
  staleDiffContainerStyles,
  staleDiffCurrentLayerStyles,
  staleDiffPreviousLayerStyles,
} from './styles';
import {
  extractManualEvidenceText,
  extractValidProof,
  formatShortCommit,
  formatTimestamp,
  resolveCriterionStatus,
  SOURCE_META,
  STATUS_VISUAL_META,
} from './verificationHelpers';

export interface AcceptanceCriterionCardProps {
  criterion: AcceptanceCriterion;
  isToggling: boolean;
  isDeleting: boolean;
  isSavingText: boolean;
  isEditing: boolean;
  draftText: string;
  editError: string | null;
  isProofExpanded: boolean;
  onToggle: (criterion: AcceptanceCriterion) => void;
  onDelete: (criterion: AcceptanceCriterion) => void;
  onStartEdit: (criterion: AcceptanceCriterion) => void;
  onChangeDraft: (value: string) => void;
  onSaveEdit: (criterion: AcceptanceCriterion) => void;
  onCancelEdit: () => void;
  onToggleProof: (acId: string) => void;
}

/**
 * Renders a single Acceptance Criterion as an independent, 5-state Jira card
 * with seamless inline editing, automatic `STALE` old-vs-new spec diff,
 * expandable structured Proof receipt details, and legacy `MANUAL` evidence support.
 */
export const AcceptanceCriterionCard: React.FC<AcceptanceCriterionCardProps> = ({
  criterion,
  isToggling,
  isDeleting,
  isSavingText,
  isEditing,
  draftText,
  editError,
  isProofExpanded,
  onToggle,
  onDelete,
  onStartEdit,
  onChangeDraft,
  onSaveEdit,
  onCancelEdit,
  onToggleProof,
}) => {
  const status = resolveCriterionStatus(criterion);
  const statusMeta = STATUS_VISUAL_META[status];
  const sourceMeta = SOURCE_META[criterion.updatedBy] ?? SOURCE_META.ui;
  const proof = extractValidProof(criterion.proof);
  const shortCommit = proof ? formatShortCommit(proof.commitHash) : '';
  const hasStaleDiff =
    status === 'STALE' && Boolean(proof && proof.verifiedText && proof.verifiedText.trim().length > 0);
  const proofHasFailure = Boolean(
    proof && (proof.testCaseStatus === 'failed' || proof.exitCode !== 0)
  );
  const manualEvidenceText = extractManualEvidenceText(criterion.evidence, Boolean(proof));
  const isRowBusy = isToggling || isDeleting || isSavingText;

  return (
    <Box xcss={AC_CARD_STYLES[status]}>
      <Stack space="space.100">
        {/* Card Header: AC ID, 5-State Status Lozenge, Provenance & Compact Row Actions */}
        <Inline spread="space-between" alignBlock="center" shouldWrap rowSpace="space.075">
          <Inline space="space.075" alignBlock="center" shouldWrap>
            <Code>{criterion.id}</Code>
            <Lozenge appearance={statusMeta.lozengeAppearance} isBold={statusMeta.isBold}>
              {statusMeta.label}
            </Lozenge>
            <Lozenge appearance={sourceMeta.appearance}>{sourceMeta.label}</Lozenge>
            {criterion.updatedAt && (
              <Text size="small" color="color.text.subtlest">
                {formatTimestamp(criterion.updatedAt)}
              </Text>
            )}
          </Inline>

          <Inline space="space.050" alignBlock="center">
            {isToggling && <Spinner size="small" label={`Updating ${criterion.id}`} />}
            {!isEditing && (
              <Button
                appearance="subtle"
                spacing="compact"
                iconBefore="edit"
                isDisabled={isRowBusy}
                onClick={() => onStartEdit(criterion)}
              >
                Edit
              </Button>
            )}
            <Button
              appearance="subtle"
              spacing="compact"
              isDisabled={isRowBusy || isEditing}
              onClick={() => onDelete(criterion)}
            >
              {isDeleting ? 'Deleting...' : 'Delete'}
            </Button>
          </Inline>
        </Inline>

        {/* Criterion Statement OR Seamless In-Card Inline Editor */}
        {isEditing ? (
          <Box xcss={inlineEditContainerStyles}>
            <Stack space="space.100">
              <TextArea
                name={`edit-ac-${criterion.id}`}
                value={draftText}
                minimumRows={2}
                resize="vertical"
                isDisabled={isSavingText}
                isInvalid={Boolean(editError)}
                autoFocus
                placeholder="Enter a clear, testable acceptance criterion..."
                onChange={(event) => onChangeDraft(String(event.target.value ?? ''))}
              />
              {editError && <ErrorMessage>{editError}</ErrorMessage>}
              {!editError && status === 'VERIFIED' && (
                <HelperMessage>
                  Editing this criterion will mark its existing test proof as stale until re-tested.
                </HelperMessage>
              )}
              <Inline space="space.100" alignBlock="center">
                <LoadingButton
                  appearance="primary"
                  spacing="compact"
                  isLoading={isSavingText}
                  isDisabled={isSavingText}
                  onClick={() => onSaveEdit(criterion)}
                >
                  Save
                </LoadingButton>
                <Button
                  appearance="subtle"
                  spacing="compact"
                  isDisabled={isSavingText}
                  onClick={onCancelEdit}
                >
                  Cancel
                </Button>
              </Inline>
            </Stack>
          </Box>
        ) : (
          <Checkbox
            name={`ac-checkbox-${criterion.id}`}
            value={criterion.id}
            label={criterion.text}
            isChecked={Boolean(criterion.done)}
            isDisabled={isRowBusy}
            onChange={() => onToggle(criterion)}
          />
        )}

        {/* Default-Visible STALE Two-Layer Spec Comparison Block */}
        {hasStaleDiff && proof && !isEditing && (
          <Box xcss={staleDiffContainerStyles}>
            <Stack space="space.075">
              <Box xcss={staleDiffPreviousLayerStyles}>
                <Stack space="space.025">
                  <Inline space="space.075" alignBlock="center" shouldWrap>
                    <Text size="small" weight="semibold" color="color.text.subtle">
                      Previous verified
                    </Text>
                    {shortCommit && <Code>{`@ ${shortCommit}`}</Code>}
                  </Inline>
                  <Text size="small" color="color.text.subtle">
                    {proof.verifiedText}
                  </Text>
                </Stack>
              </Box>

              <Box xcss={staleDiffCurrentLayerStyles}>
                <Stack space="space.025">
                  <Inline space="space.075" alignBlock="center" shouldWrap>
                    <Icon glyph="status-warning" size="small" color="color.icon.warning" label="" />
                    <Text size="small" weight="semibold" color="color.text.warning">
                      Current spec (re-test required)
                    </Text>
                  </Inline>
                  <Text size="small" weight="medium">
                    {criterion.text}
                  </Text>
                </Stack>
              </Box>
            </Stack>
          </Box>
        )}

        {/* Compact Proof Receipt Summary Strip & Expandable Code-Style Details */}
        {proof && (
          <Stack space="space.075">
            <Box xcss={proofSummaryStripStyles}>
              <Inline spread="space-between" alignBlock="center" shouldWrap rowSpace="space.050">
                <Inline space="space.075" alignBlock="center" shouldWrap>
                  <Icon
                    glyph="commit"
                    size="small"
                    color={proofHasFailure ? 'color.icon.danger' : 'color.icon.subtle'}
                    label=""
                  />
                  <Text
                    size="small"
                    color={proofHasFailure ? 'color.text.danger' : 'color.text.subtle'}
                  >
                    {'Proof @ '}
                    <Code>{shortCommit}</Code>
                    {` · exit ${proof.exitCode} · ${proof.testCaseStatus}`}
                  </Text>
                </Inline>

                <Button
                  appearance="subtle"
                  spacing="compact"
                  iconAfter={isProofExpanded ? 'chevron-up' : 'chevron-down'}
                  onClick={() => onToggleProof(criterion.id)}
                >
                  {isProofExpanded ? 'Hide proof' : 'View proof'}
                </Button>
              </Inline>
            </Box>

            {isProofExpanded && (
              <Box xcss={proofDetailsCardStyles}>
                <Stack space="space.100">
                  <Stack space="space.050">
                    <Text size="small" weight="semibold" color="color.text.subtle">
                      Test command
                    </Text>
                    <CodeBlock
                      text={proof.testCommand}
                      language="shell"
                      showLineNumbers={false}
                      shouldWrapLongLines
                    />
                  </Stack>

                  <Stack space="space.025">
                    <Text size="small" weight="semibold" color="color.text.subtle">
                      Test case
                    </Text>
                    <Inline space="space.075" alignBlock="center" shouldWrap>
                      <Code>{proof.testCaseName}</Code>
                      <Lozenge appearance={proofHasFailure ? 'removed' : 'success'}>
                        {`${proof.testCaseStatus} · exit ${proof.exitCode}`}
                      </Lozenge>
                    </Inline>
                  </Stack>

                  <Stack space="space.025">
                    <Text size="small" weight="semibold" color="color.text.subtle">
                      Summary
                    </Text>
                    <Text size="small">{proof.summary}</Text>
                  </Stack>

                  <Inline space="space.150" alignBlock="center" shouldWrap rowSpace="space.050">
                    <Text size="small" color="color.text.subtle">
                      {`Executed: ${formatTimestamp(proof.executedAt)}`}
                    </Text>
                    <Text size="small" color="color.text.subtle">
                      {'Commit: '}
                      <Code>{proof.commitHash}</Code>
                    </Text>
                    {proof.verifiedSpecHash && (
                      <Text size="small" color="color.text.subtle">
                        {'Spec hash: '}
                        <Code>{proof.verifiedSpecHash}</Code>
                      </Text>
                    )}
                  </Inline>
                </Stack>
              </Box>
            )}
          </Stack>
        )}

        {/* Backward-Compatible Legacy Evidence or Extra Manual Notes */}
        {manualEvidenceText && (
          <Box xcss={evidenceBoxStyles}>
            <Stack space="space.025">
              <Text size="small" weight="semibold" color="color.text.subtle">
                {status === 'MANUAL' ? 'Manual evidence' : 'Evidence note'}
              </Text>
              <Text size="small" color="color.text.subtle">
                {manualEvidenceText}
              </Text>
            </Stack>
          </Box>
        )}
      </Stack>
    </Box>
  );
};
