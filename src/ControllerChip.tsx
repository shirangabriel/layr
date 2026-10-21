import type { AgentCommand, ControllerHolder } from './agent-protocol/types'

interface Props {
  controller: ControllerHolder | null
  latestCommand: AgentCommand | null
  onRelease: () => void
}

function commandHint(cmd: AgentCommand | null): string | null {
  if (!cmd) return null
  if (cmd.status === 'pending') return 'Command queued'
  if (cmd.status === 'running') return 'Agent working…'
  if (cmd.status === 'failed') return 'Last command failed'
  return null
}

export function ControllerChip({
  controller,
  latestCommand,
  onRelease,
}: Props) {
  const hint = commandHint(latestCommand)
  if (!controller && !hint) return null

  return (
    <div className="controller-chip" title="Active agent controller">
      {controller ? (
        <>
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
        </>
      ) : (
        <span className="controller-chip-label controller-chip-muted">
          {hint}
        </span>
      )}
      {controller && hint && (
        <span className="controller-chip-hint">{hint}</span>
      )}
    </div>
  )
}
