import { handler as scaffoldPanelHandler } from '../resolvers';
import { panelHandler as specBridgePanelHandler } from './resolvers/panelResolver';

export { getIssueDevPack, upsertSpecAndAc, syncDevProgress, toggleAcStatus } from './actions/bridgeActions';

export const panelHandler: typeof specBridgePanelHandler = (payload, context) => {
  // The existing UI Kit template calls getText until the real panel is integrated.
  if (payload?.call?.functionKey === 'getText') return scaffoldPanelHandler(payload, context);
  return specBridgePanelHandler(payload, context);
};
