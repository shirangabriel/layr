import { ElementView } from '../elements/ElementView'
import type { MobileScreen as MobileScreenData, Selection } from '../scene/types'

interface Props {
  screen: MobileScreenData
  selection: Selection
  onSelectScreen: (screenId: string) => void
  onSelectElement: (screenId: string, elementId: string) => void
}

export function MobileScreen({
  screen,
  selection,
  onSelectScreen,
  onSelectElement,
}: Props) {
  const screenSelected =
    selection?.kind === 'screen' && selection.screenId === screen.id
  const selectedElementId =
    selection?.kind === 'element' && selection.screenId === screen.id
      ? selection.elementId
      : null

  return (
    <div
      className={`mobile-screen ${screenSelected ? 'screen-selected' : ''}`}
      style={{
        left: screen.x,
        top: screen.y,
        width: screen.width,
        height: screen.height,
        background: screen.background ?? '#ffffff',
      }}
      onClick={(e) => {
        e.stopPropagation()
        onSelectScreen(screen.id)
      }}
    >
      <div className="mobile-screen-label">{screen.name}</div>
      <div className="mobile-screen-body">
        {screen.elements.map((el) => (
          <ElementView
            key={el.id}
            element={el}
            selected={selectedElementId === el.id}
            onSelect={(elementId) => onSelectElement(screen.id, elementId)}
          />
        ))}
      </div>
    </div>
  )
}
