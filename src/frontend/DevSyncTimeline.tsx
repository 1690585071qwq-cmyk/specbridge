import React from 'react';
import {
  Badge,
  Box,
  Code,
  Heading,
  Inline,
  List,
  ListItem,
  Lozenge,
  SectionMessage,
  Stack,
  Text,
} from '@forge/react';
import type { DevSyncLog } from '../shared/contracts';
import { sectionCardStyles, timelineCardStyles } from './styles';
import { formatTimestamp, SOURCE_META } from './verificationHelpers';

export interface DevSyncTimelineProps {
  logs: DevSyncLog[];
}

/**
 * Displays local engineering sync logs in reverse chronological order
 * with provenance tags, Git metadata, changed files, and delivery risks.
 */
export const DevSyncTimeline: React.FC<DevSyncTimelineProps> = ({ logs }) => {
  return (
    <Box xcss={sectionCardStyles}>
      <Stack space="space.150">
        <Inline spread="space-between" alignBlock="center">
          <Inline space="space.100" alignBlock="center">
            <Heading size="small">Local Dev Sync Timeline</Heading>
            <Badge appearance="default" max={999}>
              {logs.length}
            </Badge>
          </Inline>
          <Text size="small" color="color.text.subtle">
            Newest first
          </Text>
        </Inline>

        {logs.length === 0 ? (
          <SectionMessage appearance="information" title="Waiting for IDE dev sync">
            <Text>
              No local development progress has been synced yet. Connect Cursor or Claude Code using{' '}
              <Code>skill.md</Code> and run <Code>sync-dev-progress</Code> to stream implementation
              summaries, changed files, and risks here.
            </Text>
          </SectionMessage>
        ) : (
          <Stack space="space.150">
            {logs.map((log) => {
              const sourceMeta = SOURCE_META[log.source] ?? SOURCE_META.mcp;
              const changedFiles = Array.isArray(log.changedFiles) ? log.changedFiles : [];
              const risks = Array.isArray(log.risks) ? log.risks : [];

              return (
                <Box key={log.id} xcss={timelineCardStyles}>
                  <Stack space="space.100">
                    <Inline
                      spread="space-between"
                      alignBlock="center"
                      shouldWrap
                      rowSpace="space.075"
                    >
                      <Inline space="space.075" alignBlock="center" shouldWrap>
                        <Lozenge appearance={sourceMeta.appearance}>{sourceMeta.label}</Lozenge>
                        {log.branch && <Code>{`branch: ${log.branch}`}</Code>}
                        {log.commitRef && <Code>{`commit: ${log.commitRef}`}</Code>}
                      </Inline>
                      <Text size="small" color="color.text.subtlest">
                        {formatTimestamp(log.syncedAt)}
                      </Text>
                    </Inline>

                    <Text>{log.summary}</Text>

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

                    {risks.length > 0 && (
                      <SectionMessage appearance="warning" title={`Delivery Risks (${risks.length})`}>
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
  );
};
