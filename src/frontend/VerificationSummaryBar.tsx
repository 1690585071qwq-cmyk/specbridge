import React from 'react';
import {
  Badge,
  Box,
  Code,
  Heading,
  Icon,
  Inline,
  LoadingButton,
  Lozenge,
  ProgressBar,
  Stack,
  Text,
} from '@forge/react';
import type { VerificationSummary } from '../shared/contracts';
import {
  summaryCardDangerStyles,
  summaryCardNeutralStyles,
  summaryCardSuccessStyles,
  summaryCardWarningStyles,
  summaryTruthStripStyles,
} from './styles';
import { formatTimestamp } from './verificationHelpers';

export interface VerificationSummaryBarProps {
  issueKey: string;
  summary: VerificationSummary;
  readinessScore: number;
  updatedAt?: string;
  isRefreshing: boolean;
  isPostingComment: boolean;
  onRefresh: () => void;
  onPostSummaryComment: () => void;
}

/**
 * Selects the card accent style, status icon, and readiness badge color
 * based on actual verification counts (never using release-gating labels).
 */
function resolveSummaryVisuals(summary: VerificationSummary, readinessScore: number) {
  const isAllVerified =
    summary.total > 0 &&
    summary.verified === summary.total &&
    summary.stale === 0 &&
    summary.failed === 0;

  if (summary.failed > 0) {
    return {
      cardStyles: summaryCardDangerStyles,
      iconGlyph: 'status-error' as const,
      iconColor: 'color.icon.danger' as const,
      progressAppearance: 'default' as const,
      readinessBadgeAppearance: 'important' as const,
    };
  }

  if (summary.stale > 0) {
    return {
      cardStyles: summaryCardWarningStyles,
      iconGlyph: 'status-warning' as const,
      iconColor: 'color.icon.warning' as const,
      progressAppearance: 'default' as const,
      readinessBadgeAppearance: 'important' as const,
    };
  }

  if (isAllVerified) {
    return {
      cardStyles: summaryCardSuccessStyles,
      iconGlyph: 'status-verified' as const,
      iconColor: 'color.icon.success' as const,
      progressAppearance: 'success' as const,
      readinessBadgeAppearance: 'added' as const,
    };
  }

  if (summary.verified > 0) {
    return {
      cardStyles: summaryCardNeutralStyles,
      iconGlyph: 'status-verified' as const,
      iconColor: 'color.icon.success' as const,
      progressAppearance: 'default' as const,
      readinessBadgeAppearance: readinessScore >= 60 ? ('primary' as const) : ('default' as const),
    };
  }

  if (summary.manual > 0) {
    return {
      cardStyles: summaryCardNeutralStyles,
      iconGlyph: 'status-information' as const,
      iconColor: 'color.icon.information' as const,
      progressAppearance: 'default' as const,
      readinessBadgeAppearance: readinessScore >= 60 ? ('primary' as const) : ('default' as const),
    };
  }

  return {
    cardStyles: summaryCardNeutralStyles,
    iconGlyph: 'clock' as const,
    iconColor: 'color.icon.subtle' as const,
    progressAppearance: 'default' as const,
    readinessBadgeAppearance: 'default' as const,
  };
}

/**
 * Top Verification Summary status bar presenting whole-issue verification truth
 * alongside primary panel actions (`Refresh` and `Post Summary Comment`).
 */
export const VerificationSummaryBar: React.FC<VerificationSummaryBarProps> = ({
  issueKey,
  summary,
  readinessScore,
  updatedAt,
  isRefreshing,
  isPostingComment,
  onRefresh,
  onPostSummaryComment,
}) => {
  const visuals = resolveSummaryVisuals(summary, readinessScore);

  return (
    <Box xcss={visuals.cardStyles}>
      <Stack space="space.150">
        {/* Header Row: Title, Issue Key & Primary Actions */}
        <Inline spread="space-between" alignBlock="center" shouldWrap rowSpace="space.100">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Heading size="small">Verification Summary</Heading>
            {issueKey && <Code>{issueKey}</Code>}
          </Inline>

          <Inline space="space.100" alignBlock="center" shouldWrap>
            <LoadingButton
              appearance="subtle"
              spacing="compact"
              isLoading={isRefreshing}
              isDisabled={isRefreshing || isPostingComment}
              onClick={onRefresh}
            >
              Refresh
            </LoadingButton>
            <LoadingButton
              appearance="primary"
              spacing="compact"
              isLoading={isPostingComment}
              isDisabled={isPostingComment || isRefreshing}
              onClick={onPostSummaryComment}
            >
              Post Summary Comment
            </LoadingButton>
          </Inline>
        </Inline>

        {/* Truth Strip: Exact VerificationSummary Label + Semantic Status Counts */}
        <Box xcss={summaryTruthStripStyles}>
          <Inline spread="space-between" alignBlock="center" shouldWrap rowSpace="space.075">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Icon glyph={visuals.iconGlyph} size="small" color={visuals.iconColor} label="" />
              <Text weight="semibold">{summary.summaryLabel}</Text>
            </Inline>

            {summary.total > 0 && (
              <Inline space="space.075" alignBlock="center" shouldWrap>
                {summary.verified > 0 && (
                  <Lozenge appearance="success" isBold>
                    {`${summary.verified} VERIFIED`}
                  </Lozenge>
                )}
                {summary.stale > 0 && (
                  <Lozenge appearance="moved" isBold>
                    {`${summary.stale} STALE`}
                  </Lozenge>
                )}
                {summary.failed > 0 && (
                  <Lozenge appearance="removed" isBold>
                    {`${summary.failed} FAILED`}
                  </Lozenge>
                )}
                {summary.manual > 0 && (
                  <Lozenge appearance="inprogress">
                    {`${summary.manual} MANUAL`}
                  </Lozenge>
                )}
                {summary.pending > 0 && (
                  <Lozenge appearance="default">
                    {`${summary.pending} PENDING`}
                  </Lozenge>
                )}
              </Inline>
            )}
          </Inline>
        </Box>

        {/* Compact Readiness Score & Last Updated Footer */}
        <Stack space="space.075">
          <Inline spread="space-between" alignBlock="center" shouldWrap rowSpace="space.050">
            <Inline space="space.075" alignBlock="center">
              <Text size="small" color="color.text.subtle">
                Spec Readiness
              </Text>
              <Badge appearance={visuals.readinessBadgeAppearance} max={100}>
                {readinessScore}
              </Badge>
              <Text size="small" color="color.text.subtlest">
                / 100
              </Text>
            </Inline>

            <Inline space="space.150" alignBlock="center" shouldWrap>
              {summary.total > 0 && (
                <Text size="small" color="color.text.subtle">
                  {`${summary.verified} / ${summary.total} test-verified`}
                </Text>
              )}
              {updatedAt && (
                <Text size="small" color="color.text.subtlest">
                  {`Updated ${formatTimestamp(updatedAt)}`}
                </Text>
              )}
            </Inline>
          </Inline>

          <ProgressBar
            ariaLabel={`Spec readiness score: ${readinessScore} out of 100`}
            value={readinessScore / 100}
            appearance={visuals.progressAppearance}
          />
        </Stack>
      </Stack>
    </Box>
  );
};
