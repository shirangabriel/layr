import type { RenderRequest } from '../agent-protocol/useAgentProtocol'

/**
 * Whether a render request needs the off-screen stage (the canvas as shown can't draw it).
 * `canvasFullLength`: the canvas draws screens at full length, so a device-height render can't use it.
 */
export const needsStage = (req: RenderRequest, canvasFullLength = false) =>
  req.mode === 'review' ||
  Boolean(req.layout) ||
  Boolean(req.items?.some((i) => i.state !== 'default')) ||
  Boolean(req.fullLength) !== canvasFullLength
