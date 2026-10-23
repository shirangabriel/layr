import type { ControllerHolder } from './agent-protocol/types'

interface Props {
  controller: ControllerHolder | null
  onRelease: () => void
}

/** Shows who holds the agent controller lease (if anyone). */
export function ControllerChip({ controller, onRelease }: Props) {
  if (!controller) return null

  return (
    <div className="controller-chip" title="Active agent controller">
      <span className="controller-chip-dot" aria-hidden />
      <span className="controller-chip-label">
        Controlled by {controller.name}
      </span>
      <button
        type="button"
        className="controller-chip-release"
        onClick={onRelease}
      >
        Take back
      </button>
    </div>
  )
}
