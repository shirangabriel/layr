import type { RenderRequest } from '../agent-protocol/useAgentProtocol'

/** Whether a render request needs the off-screen stage (the canvas as shown can't draw it). */
export const needsStage = (req: RenderRequest) =>
  req.mode === 'review' || Boolean(req.layout) || Boolean(req.items?.some((i) => i.state !== 'default'))
