import type { MobileScreen, Scene, UIElement } from './types.ts'

/** Which element list to mutate. Defaults to portrait `elements`. */
export type ElementSlot = 'elements' | 'landscapeElements'

export type SceneMutation =
  | { op: 'replaceScene'; scene: Scene }
  | { op: 'addScreen'; screen: MobileScreen }
  | {
      op: 'updateScreen'
      screenId: string
      props: Partial<Omit<MobileScreen, 'id'>>
    }
  | { op: 'removeScreen'; screenId: string }
  | {
      op: 'addElement'
      screenId: string
      element: UIElement
      slot?: ElementSlot
    }
  | {
      op: 'updateElement'
      screenId: string
      elementId: string
      props: Record<string, unknown>
      slot?: ElementSlot
    }
  | {
      op: 'removeElement'
      screenId: string
      elementId: string
      slot?: ElementSlot
    }

function slotKey(slot?: ElementSlot): ElementSlot {
  return slot === 'landscapeElements' ? 'landscapeElements' : 'elements'
}

function assertScene(scene: Scene): Scene {
  if (!scene || scene.version !== 1 || !Array.isArray(scene.screens)) {
    throw new Error('Invalid scene document')
  }
  return scene
}

export function applyMutation(scene: Scene, mutation: SceneMutation): Scene {
  switch (mutation.op) {
    case 'replaceScene':
      return assertScene(mutation.scene)

    case 'addScreen': {
      if (scene.screens.some((s) => s.id === mutation.screen.id)) {
        throw new Error(`Screen already exists: ${mutation.screen.id}`)
      }
      return { ...scene, screens: [...scene.screens, mutation.screen] }
    }

    case 'updateScreen': {
      const screens = scene.screens.map((s) =>
        s.id === mutation.screenId ? { ...s, ...mutation.props, id: s.id } : s,
      )
      if (!screens.some((s) => s.id === mutation.screenId)) {
        throw new Error(`Screen not found: ${mutation.screenId}`)
      }
      return { ...scene, screens }
    }

    case 'removeScreen':
      return {
        ...scene,
        screens: scene.screens.filter((s) => s.id !== mutation.screenId),
      }

    case 'addElement': {
      let found = false
      const key = slotKey(mutation.slot)
      const screens = scene.screens.map((s) => {
        if (s.id !== mutation.screenId) return s
        found = true
        const list = s[key] ?? []
        if (list.some((el) => el.id === mutation.element.id)) {
          throw new Error(`Element already exists: ${mutation.element.id}`)
        }
        return { ...s, [key]: [...list, mutation.element] }
      })
      if (!found) throw new Error(`Screen not found: ${mutation.screenId}`)
      return { ...scene, screens }
    }

    case 'updateElement': {
      let found = false
      const key = slotKey(mutation.slot)
      const screens = scene.screens.map((s) => {
        if (s.id !== mutation.screenId) return s
        const list = s[key] ?? []
        const next = list.map((el) => {
          if (el.id !== mutation.elementId) return el
          found = true
          return { ...el, ...mutation.props, id: el.id, type: el.type } as UIElement
        })
        // If not in requested slot, try the other list (selection may cross-orient).
        if (!found && key === 'elements' && s.landscapeElements) {
          const land = s.landscapeElements.map((el) => {
            if (el.id !== mutation.elementId) return el
            found = true
            return {
              ...el,
              ...mutation.props,
              id: el.id,
              type: el.type,
            } as UIElement
          })
          return found ? { ...s, landscapeElements: land } : s
        }
        if (!found && key === 'landscapeElements') {
          const port = s.elements.map((el) => {
            if (el.id !== mutation.elementId) return el
            found = true
            return {
              ...el,
              ...mutation.props,
              id: el.id,
              type: el.type,
            } as UIElement
          })
          return found ? { ...s, elements: port } : s
        }
        return { ...s, [key]: next }
      })
      if (!found) {
        throw new Error(
          `Element not found: ${mutation.screenId}/${mutation.elementId}`,
        )
      }
      return { ...scene, screens }
    }

    case 'removeElement': {
      let found = false
      const key = slotKey(mutation.slot)
      const screens = scene.screens.map((s) => {
        if (s.id !== mutation.screenId) return s
        const list = s[key] ?? []
        const next = list.filter((el) => el.id !== mutation.elementId)
        if (next.length !== list.length) {
          found = true
          return { ...s, [key]: next }
        }
        if (key === 'elements' && s.landscapeElements) {
          const land = s.landscapeElements.filter(
            (el) => el.id !== mutation.elementId,
          )
          if (land.length !== s.landscapeElements.length) {
            found = true
            return { ...s, landscapeElements: land }
          }
        }
        if (key === 'landscapeElements') {
          const port = s.elements.filter((el) => el.id !== mutation.elementId)
          if (port.length !== s.elements.length) {
            found = true
            return { ...s, elements: port }
          }
        }
        return s
      })
      if (!found) {
        throw new Error(
          `Element not found: ${mutation.screenId}/${mutation.elementId}`,
        )
      }
      return { ...scene, screens }
    }

    default: {
      const _exhaustive: never = mutation
      throw new Error(`Unknown mutation: ${JSON.stringify(_exhaustive)}`)
    }
  }
}

export function applyMutations(
  scene: Scene,
  mutations: SceneMutation | SceneMutation[],
): Scene {
  const list = Array.isArray(mutations) ? mutations : [mutations]
  return list.reduce((acc, m) => applyMutation(acc, m), scene)
}
