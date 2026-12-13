/** Keyboard shortcut reference (toggle with `?`). */
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const MOD = isMac ? '⌘' : 'Ctrl+'
const ALT = isMac ? '⌥' : 'Alt+'
const SHIFT = isMac ? '⇧' : 'Shift+'

const GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: 'History',
    items: [
      [`${MOD}Z`, 'Undo'],
      [`${SHIFT}${MOD}Z`, 'Redo'],
    ],
  },
  {
    title: 'Elements',
    items: [
      [`${MOD}D`, 'Duplicate'],
      [`${MOD}C · ${MOD}X · ${MOD}V`, 'Copy · Cut · Paste'],
      ['⌫', 'Delete'],
      [`${ALT}↑ · ${ALT}↓`, 'Move earlier · later'],
      ['Drag', 'Reorder or move into a container'],
      ['Double-click · ↵', 'Edit text'],
      [`Esc · ${SHIFT}↵`, 'Select parent'],
      ['↵', 'Select first child'],
    ],
  },
  {
    title: 'Screens',
    items: [
      [`${MOD}D`, 'Duplicate screen'],
      [`${MOD}V`, 'Paste into screen'],
      ['⌫', 'Delete screen'],
      ['Esc', 'Deselect'],
    ],
  },
  {
    title: 'Canvas',
    items: [
      ['Space + drag', 'Pan'],
      [`${MOD}\\`, 'Show / hide side panel'],
      [`${MOD}+ · ${MOD}− · ${MOD}0`, 'Zoom in · out · 100%'],
      [`Hold ${ALT.replace('+', '')}`, 'Inspect spacing'],
      [isMac ? '⌃G' : 'Ctrl+G', 'Show / hide layout grid'],
      [`${SHIFT}F`, 'Show / hide all flow arrows'],
      [`${SHIFT}L`, 'Full-length screens'],
      [`${SHIFT}S`, 'Screen states side by side'],
      ['C', 'Canvas feedback'],
      ['?', 'Show / hide shortcuts'],
    ],
  },
]

export function ShortcutsPanel({ onClose }: { onClose: () => void }) {
  return (
    <div className="shortcuts-backdrop" onPointerDown={onClose}>
      <div
        className="shortcuts-panel"
        role="dialog"
        aria-label="Keyboard shortcuts"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="shortcuts-head">
          <h2>Keyboard shortcuts</h2>
          <button type="button" className="chrome-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="shortcuts-grid">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h3>{g.title}</h3>
              <dl>
                {g.items.map(([keys, label]) => (
                  <div key={label} className="shortcuts-row">
                    <dt>{label}</dt>
                    <dd>
                      <kbd>{keys}</kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
