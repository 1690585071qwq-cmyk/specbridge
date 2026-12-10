import { xcss } from '@forge/react';
import type { VerificationStatus } from '../shared/contracts';

/**
 * Forge UI Kit styles built strictly with Atlassian Design System tokens via `xcss`.
 * No browser-native HTML or raw CSS is used anywhere in the Jira Issue Panel.
 */
export const panelContainerStyles = xcss({
  paddingBlock: 'space.050',
});

export const centerLoadingBoxStyles = xcss({
  paddingBlock: 'space.400',
  textAlign: 'center',
});

export const flexGrowBoxStyles = xcss({
  flexGrow: 1,
});

/**
 * Top Verification Summary card surfaces.
 * Uses a light sunken container with a hairline border and subtle status-aware
 * left accent bar so reviewers immediately grasp whole-issue verification truth.
 */
export const summaryCardNeutralStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.medium',
  padding: 'space.200',
});

export const summaryCardSuccessStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderLeftColor: 'color.border.success',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderLeftWidth: 'border.width.selected',
  borderRadius: 'radius.medium',
  padding: 'space.200',
});

export const summaryCardWarningStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderLeftColor: 'color.border.warning',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderLeftWidth: 'border.width.selected',
  borderRadius: 'radius.medium',
  padding: 'space.200',
});

export const summaryCardDangerStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderLeftColor: 'color.border.danger',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderLeftWidth: 'border.width.selected',
  borderRadius: 'radius.medium',
  padding: 'space.200',
});

export const summaryTruthStripStyles = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  paddingBlock: 'space.100',
  paddingInline: 'space.150',
});

/**
 * Primary module section card (Acceptance Criteria, Refined Summary, Dev Sync Timeline).
 */
export const sectionCardStyles = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.medium',
  padding: 'space.200',
});

/**
 * 5-state Acceptance Criterion card surfaces.
 * Each state has a clear visual signature so `VERIFIED` -> `STALE` transitions
 * stand out immediately when a requirement is edited.
 */
const acCardVerifiedStyles = xcss({
  backgroundColor: 'color.background.accent.green.subtlest',
  borderColor: 'color.border',
  borderLeftColor: 'color.border.success',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderLeftWidth: 'border.width.selected',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

const acCardStaleStyles = xcss({
  backgroundColor: 'color.background.warning',
  borderColor: 'color.border.warning',
  borderLeftColor: 'color.border.warning',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderLeftWidth: 'border.width.selected',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

const acCardFailedStyles = xcss({
  backgroundColor: 'color.background.danger',
  borderColor: 'color.border.danger',
  borderLeftColor: 'color.border.danger',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderLeftWidth: 'border.width.selected',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

const acCardManualStyles = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border',
  borderLeftColor: 'color.border.information',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderLeftWidth: 'border.width.selected',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

const acCardPendingStyles = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

export const AC_CARD_STYLES: Record<VerificationStatus, ReturnType<typeof xcss>> = {
  VERIFIED: acCardVerifiedStyles,
  STALE: acCardStaleStyles,
  FAILED: acCardFailedStyles,
  MANUAL: acCardManualStyles,
  PENDING: acCardPendingStyles,
};

/**
 * Inline edit container inside an AC card.
 */
export const inlineEditContainerStyles = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border.focused',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

/**
 * STALE two-layer requirement comparison surfaces.
 * Clearly contrasts the previously verified wording against the edited spec.
 */
export const staleDiffContainerStyles = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border.warning',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  padding: 'space.100',
});

export const staleDiffPreviousLayerStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderLeftColor: 'color.border.bold',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderLeftWidth: 'border.width.selected',
  borderRadius: 'radius.xsmall',
  paddingBlock: 'space.075',
  paddingInline: 'space.100',
});

export const staleDiffCurrentLayerStyles = xcss({
  backgroundColor: 'color.background.accent.yellow.subtlest',
  borderColor: 'color.border.warning',
  borderLeftColor: 'color.border.warning',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderLeftWidth: 'border.width.selected',
  borderRadius: 'radius.xsmall',
  paddingBlock: 'space.075',
  paddingInline: 'space.100',
});

/**
 * Compact Proof summary strip and expanded code-style receipt surface.
 */
export const proofSummaryStripStyles = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  paddingBlock: 'space.050',
  paddingInline: 'space.100',
});

export const proofDetailsCardStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

/**
 * Legacy / manual evidence note surface.
 */
export const evidenceBoxStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  paddingBlock: 'space.075',
  paddingInline: 'space.100',
});

/**
 * Add AC footer bar inside the Acceptance Criteria section.
 */
export const addAcBarStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

export const summaryContentBoxStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  padding: 'space.150',
});

export const timelineCardStyles = xcss({
  backgroundColor: 'elevation.surface',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.small',
  padding: 'space.150',
});
