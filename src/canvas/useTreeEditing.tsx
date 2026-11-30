/**
 * Direct manipulation of layout-tree screens (scene v2), auto-layout style:
 *
 * - Drag a node to reorder it or move it into another container on the same
 *   screen. The drop becomes a `moveNode`; the layout reflows itself.
 * - ⌘/Ctrl+D duplicate · ⌘C / ⌘X / ⌘V copy, cut, paste (also across screens)
 *   · ⌫/Delete delete · ⌥↑/⌥↓ (or ←/→) move within its parent
 *   · ⇧↵ or Esc select parent · ↵ select first child, or edit text.
 *   (⌘Z / ⇧⌘Z undo and redo live in App, around every mutation.)
 * - Double-click a text-bearing node to edit its text in place.
 *
 * Drop targets are found from the DOM (elementsFromPoint + child rects), in
 * client coordinates, so canvas zoom and pan need no special handling.
 */
import { useCallback, useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { SceneMutation } from '../scene/mutations'
import { TEXT_PROP, duplicateSubtree, isContainer, nestSubtree, parentOf, withFreshIds } from '../scene/tree/edit'
import { CONTAINERS, type ComponentName, type TreeNode } from '../scene/tree/types'
import type { MobileScreen, Scene, Selection } from '../scene/types'

const DRAG_THRESHOLD = 4

/** In-app clipboard (nested subtree). Shared by every screen for the session. */
let clipboard: TreeNode | null = null

interface Rect {
  left: number
  top: number
  width: number
  height: number
}

interface Drop {
  parentId: string
  index: number
  line: Rect
  container: Rect
}

interface Pending {
  pointerId: number
  screenId: string
  nodeId: string
  el: HTMLElement
  screenEl: HTMLElement
  startX: number
  startY: number
  dragging: boolean
}

interface Editor {
  screenId: string
  nodeId: string
  prop: string
  value: string
  original: string
  rect: Rect
  style: React.CSSProperties
}

interface Options {
  sceneRef: MutableRefObject<Scene>
  selection: Selection
  mutate: (mutations: SceneMutation | SceneMutation[]) => Promise<Scene>
  onSelect: (selection: Selection) => void
  showUndo: (message: string, restore: () => Promise<void>) => void
  /** Canvas zoom, to scale the inline editor's font to match the screen. */
  scale: number
}

const toRect = (r: DOMRect): Rect => ({ left: r.left, top: r.top, width: r.width, height: r.height })

function directChildNodes(el: HTMLElement, exclude: HTMLElement): HTMLElement[] {
  return [...el.children].filter(
    (c): c is HTMLElement => c instanceof HTMLElement && c.matches('.tn[data-el-id]') && c !== exclude,
  )
}

type Axis = 'column' | 'row' | 'grid'

function axisOf(el: HTMLElement): Axis {
  const cs = getComputedStyle(el)
  return cs.display === 'grid' ? 'grid' : cs.flexDirection.startsWith('row') ? 'row' : 'column'
}

/**
 * Near the edges of a nested container (along its parent's axis) the user means
 * "next to it", not "inside it", like auto-layout in design tools. Pointing at
 * one of the container's own children always means "in here, by that child".
 */
function inEdgeZone(el: HTMLElement, dragEl: HTMLElement, x: number, y: number): boolean {
  const parent = el.parentElement?.closest<HTMLElement>('.tn[data-el-id]')
  if (!parent || !CONTAINERS.has(parent.dataset.component as ComponentName)) return false
  const overChild = directChildNodes(el, dragEl).some((c) => {
    const r = c.getBoundingClientRect()
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  })
  if (overChild) return false
  const r = el.getBoundingClientRect()
  if (axisOf(parent) === 'column') {
    const zone = Math.min(20, r.height * 0.25)
    return y < r.top + zone || y > r.bottom - zone
  }
  const zone = Math.min(24, r.width * 0.25)
  return x < r.left + zone || x > r.right - zone
}

/** Find the container under the pointer and the insertion index among its children. */
function computeDrop(x: number, y: number, dragEl: HTMLElement, screenEl: HTMLElement): Drop | null {
  for (const el of document.elementsFromPoint(x, y)) {
    if (!(el instanceof HTMLElement) || !screenEl.contains(el)) continue
    if (!el.matches('.tn[data-el-id]') || el === dragEl || dragEl.contains(el)) continue
    if (!CONTAINERS.has(el.dataset.component as ComponentName)) continue
    if (inEdgeZone(el, dragEl, x, y)) continue // fall through to the parent container

    const kids = directChildNodes(el, dragEl)
    const rects = kids.map((k) => k.getBoundingClientRect())
    const mode = axisOf(el)
    const box = el.getBoundingClientRect()

    let index: number
    if (mode === 'column') index = rects.filter((r) => r.top + r.height / 2 < y).length
    else if (mode === 'row') index = rects.filter((r) => r.left + r.width / 2 < x).length
    else index = rects.filter((r) => r.bottom < y || (r.top <= y && r.left + r.width / 2 < x)).length

    let line: Rect
    const T = 2
    if (!rects.length) {
      line = { left: box.left + 8, top: box.top + box.height / 2 - 1, width: Math.max(8, box.width - 16), height: T }
    } else if (mode === 'column') {
      const left = Math.min(...rects.map((r) => r.left))
      const width = Math.max(...rects.map((r) => r.right)) - left
      const yy =
        index === 0 ? rects[0]!.top - 3 : index >= rects.length ? rects.at(-1)!.bottom + 3 : (rects[index - 1]!.bottom + rects[index]!.top) / 2
      line = { left, top: yy - T / 2, width, height: T }
    } else {
      const ref = rects[Math.min(index, rects.length - 1)]!
      const xx =
        index === 0 ? rects[0]!.left - 3 : index >= rects.length ? rects.at(-1)!.right + 3 : mode === 'row' ? (rects[index - 1]!.right + rects[index]!.left) / 2 : rects[index]!.left - 3
      line = { left: xx - T / 2, top: ref.top, width: T, height: ref.height }
    }
    return { parentId: el.dataset.elId!, index, line, container: toRect(box) }
  }
  return null
}

export function useTreeEditing({ sceneRef, selection, mutate, onSelect, showUndo, scale }: Options) {
  const pending = useRef<Pending | null>(null)
  const [drop, setDrop] = useState<Drop | null>(null)
  const dropRef = useRef<Drop | null>(null)
  const [ghost, setGhost] = useState<{ x: number; y: number; label: string } | null>(null)
  const [editor, setEditor] = useState<Editor | null>(null)
  /** Set once an edit is committed/cancelled so a trailing blur can't re-commit. */
  const editDone = useRef(false)
  const selectionRef = useRef(selection)
  selectionRef.current = selection

  const treeScreen = (screenId: string): MobileScreen | undefined => {
    const s = sceneRef.current.screens.find((x) => x.id === screenId)
    return s?.root && s.nodes ? s : undefined
  }

  // —— actions ——
  const deleteNode = useCallback(
    async (screenId: string, nodeId: string, toast = true) => {
      const screen = treeScreen(screenId)
      if (!screen || nodeId === screen.root) return
      const nodes = screen.nodes!
      const parent = parentOf(nodes, nodeId)
      if (!parent) return
      const index = parent.children!.indexOf(nodeId)
      const snapshot = structuredClone(nestSubtree(nodes, nodeId))
      await mutate({ op: 'removeNode', screenId, nodeId })
      onSelect({ kind: 'element', screenId, elementId: parent.id })
      if (!toast) return
      showUndo(`${nodes[nodeId]!.component} deleted`, async () => {
        await mutate({ op: 'addNode', screenId, parentId: parent.id, node: snapshot, index })
        onSelect({ kind: 'element', screenId, elementId: nodeId })
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mutate, onSelect, showUndo],
  )

  const duplicateNode = useCallback(
    async (screenId: string, nodeId: string) => {
      const screen = treeScreen(screenId)
      if (!screen || nodeId === screen.root) return
      const nodes = screen.nodes!
      const parent = parentOf(nodes, nodeId)
      if (!parent) return
      const copy = duplicateSubtree(nodes, nodeId)
      await mutate({ op: 'addNode', screenId, parentId: parent.id, node: copy, index: parent.children!.indexOf(nodeId) + 1 })
      onSelect({ kind: 'element', screenId, elementId: copy.id })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mutate, onSelect],
  )

  const nudge = useCallback(
    async (screenId: string, nodeId: string, delta: -1 | 1) => {
      const screen = treeScreen(screenId)
      const parent = screen && parentOf(screen.nodes!, nodeId)
      if (!parent) return
      const next = parent.children!.indexOf(nodeId) + delta
      if (next < 0 || next >= parent.children!.length) return
      await mutate({ op: 'moveNode', screenId, nodeId, parentId: parent.id, index: next })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mutate],
  )

  const copyNode = (screenId: string, nodeId: string) => {
    const screen = treeScreen(screenId)
    if (!screen?.nodes?.[nodeId]) return false
    clipboard = structuredClone(nestSubtree(screen.nodes, nodeId))
    // Also on the system clipboard as JSON: handy to paste into an agent chat.
    void navigator.clipboard?.writeText(JSON.stringify(clipboard, null, 2)).catch(() => {})
    return true
  }

  /** Paste into the selected container, after the selected node, or at the end of the screen. */
  const paste = async (sel: NonNullable<Selection>) => {
    const screen = treeScreen(sel.screenId)
    if (!clipboard || !screen) return
    const nodes = screen.nodes!
    let parentId = screen.root!
    let index = nodes[parentId]!.children?.length ?? 0
    if (sel.kind === 'element' && nodes[sel.elementId]) {
      const target = nodes[sel.elementId]!
      const parent = parentOf(nodes, target.id)
      if (isContainer(target)) {
        parentId = target.id
        index = target.children?.length ?? 0
      } else if (parent) {
        parentId = parent.id
        index = parent.children!.indexOf(target.id) + 1
      }
    }
    const node = withFreshIds(clipboard, Object.keys(nodes))
    await mutate({ op: 'addNode', screenId: screen.id, parentId, node, index })
    onSelect({ kind: 'element', screenId: screen.id, elementId: node.id })
  }

  const selectParent = (screenId: string, nodeId: string) => {
    const screen = treeScreen(screenId)
    const parent = screen && parentOf(screen.nodes!, nodeId)
    onSelect(parent ? { kind: 'element', screenId, elementId: parent.id } : { kind: 'screen', screenId })
  }

  const startEdit = useCallback(
    (screenId: string, nodeId: string) => {
      const node = treeScreen(screenId)?.nodes?.[nodeId]
      const prop = node && TEXT_PROP[node.component]
      if (!node || !prop) return false
      const el = document.querySelector<HTMLElement>(`.mobile-screen[data-screen-id="${CSS.escape(screenId)}"] [data-el-id="${CSS.escape(nodeId)}"]`)
      if (!el) return false
      const cs = getComputedStyle(el)
      const value = typeof node[prop] === 'string' ? (node[prop] as string) : ''
      editDone.current = false
      setEditor({
        screenId,
        nodeId,
        prop,
        value,
        original: value,
        rect: toRect(el.getBoundingClientRect()),
        style: {
          fontFamily: cs.fontFamily,
          fontSize: parseFloat(cs.fontSize) * scale,
          fontWeight: cs.fontWeight as React.CSSProperties['fontWeight'],
          lineHeight: cs.lineHeight === 'normal' ? 1.3 : `${parseFloat(cs.lineHeight) * scale}px`,
          textAlign: (['Button', 'Badge'].includes(node.component) ? 'center' : cs.textAlign) as React.CSSProperties['textAlign'],
        },
      })
      return true
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scale],
  )

  const commitEdit = async (ed: Editor | null, save: boolean) => {
    if (editDone.current) return
    editDone.current = true
    setEditor(null)
    if (!ed || !save || ed.value === ed.original) return
    await mutate({ op: 'updateNode', screenId: ed.screenId, nodeId: ed.nodeId, props: { [ed.prop]: ed.value } })
  }

  // —— keyboard ——
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const sel = selectionRef.current
      if (editor || !sel) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable || t.closest?.('.props-panel, .journeys-panel'))) return
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()

      // Paste works with a screen or an element selected.
      if (mod && k === 'v' && !e.shiftKey && clipboard && treeScreen(sel.screenId)) {
        e.preventDefault()
        void paste(sel)
        return
      }
      if (sel.kind !== 'element') return
      const screen = treeScreen(sel.screenId)
      const node = screen?.nodes?.[sel.elementId]
      if (!screen || !node) {
        if (e.key === 'Escape') onSelect({ kind: 'screen', screenId: sel.screenId })
        return
      }
      const { screenId, elementId } = sel
      const isRoot = elementId === screen.root

      if (mod && k === 'c') {
        if (copyNode(screenId, elementId)) e.preventDefault()
      } else if (mod && k === 'x') {
        if (isRoot) return
        e.preventDefault()
        copyNode(screenId, elementId)
        void deleteNode(screenId, elementId, false)
      } else if (e.key === 'Escape') {
        e.preventDefault()
        selectParent(screenId, elementId)
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        void deleteNode(screenId, elementId)
      } else if (mod && k === 'd') {
        e.preventDefault()
        void duplicateNode(screenId, elementId)
      } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowLeft')) {
        e.preventDefault()
        void nudge(screenId, elementId, -1)
      } else if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowRight')) {
        e.preventDefault()
        void nudge(screenId, elementId, 1)
      } else if (e.key === 'Enter' && e.shiftKey) {
        e.preventDefault()
        selectParent(screenId, elementId)
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const first = node.children?.[0]
        if (first) onSelect({ kind: 'element', screenId, elementId: first })
        else startEdit(screenId, elementId)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, deleteNode, duplicateNode, nudge, startEdit, onSelect])

  // —— drag ——
  const endDrag = () => {
    const p = pending.current
    pending.current = null
    if (p) delete p.el.dataset.dragging
    document.body.classList.remove('is-dragging-node')
    dropRef.current = null
    setDrop(null)
    setGhost(null)
  }

  const onMove = (e: PointerEvent) => {
    const p = pending.current
    if (!p || e.pointerId !== p.pointerId) return
    if (!p.dragging) {
      if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < DRAG_THRESHOLD) return
      p.dragging = true
      // A data attribute survives React re-rendering the node's className.
      p.el.dataset.dragging = 'true'
      document.body.classList.add('is-dragging-node')
      onSelect({ kind: 'element', screenId: p.screenId, elementId: p.nodeId })
    }
    const d = computeDrop(e.clientX, e.clientY, p.el, p.screenEl)
    dropRef.current = d
    setDrop(d)
    setGhost({ x: e.clientX, y: e.clientY, label: p.el.dataset.component ?? 'Node' })
  }

  const onUp = (e: PointerEvent) => {
    const p = pending.current
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    if (!p || e.pointerId !== p.pointerId) return
    const d = dropRef.current
    const wasDragging = p.dragging
    endDrag()
    if (!wasDragging) return
    // Swallow the click that follows a drag so it doesn't reselect something else.
    window.addEventListener('click', (ev) => ev.stopPropagation(), { capture: true, once: true })
    if (e.type === 'pointercancel' || !d) return
    const screen = treeScreen(p.screenId)
    const parent = screen && parentOf(screen.nodes!, p.nodeId)
    if (!parent) return
    const current = parent.children!.filter((c) => c !== p.nodeId)
    const from = parent.children!.indexOf(p.nodeId)
    if (d.parentId === parent.id && d.index === from && current.length === parent.children!.length - 1) return
    void mutate({ op: 'moveNode', screenId: p.screenId, nodeId: p.nodeId, parentId: d.parentId, index: d.index }).catch(
      (err: Error) => window.alert(err.message),
    )
  }

  /** Canvas pointerdown hook: returns true when it took the event (pressed on a tree node). */
  const onPointerDown = (e: React.PointerEvent): boolean => {
    if (e.button !== 0 || editor) return false
    const target = e.target as HTMLElement
    const el = target.closest<HTMLElement>('.tn[data-el-id]')
    const screenEl = target.closest<HTMLElement>('.mobile-screen[data-screen-id]')
    if (!el || !screenEl) return false
    const screenId = screenEl.dataset.screenId!
    const nodeId = el.dataset.elId!
    const screen = treeScreen(screenId)
    if (!screen || nodeId === screen.root) return true
    pending.current = { pointerId: e.pointerId, screenId, nodeId, el, screenEl, startX: e.clientX, startY: e.clientY, dragging: false }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return true
  }

  /** Canvas dblclick hook: inline-edit text-bearing nodes. */
  const onDoubleClick = (e: React.MouseEvent): boolean => {
    const target = e.target as HTMLElement
    const el = target.closest<HTMLElement>('.tn[data-el-id]')
    const screenEl = target.closest<HTMLElement>('.mobile-screen[data-screen-id]')
    if (!el || !screenEl) return false
    const ok = startEdit(screenEl.dataset.screenId!, el.dataset.elId!)
    if (ok) e.stopPropagation()
    return ok
  }

  const overlay: ReactNode = createPortal(
    <>
      {drop && (
        <>
          <div className="tree-drop-container" style={drop.container} aria-hidden />
          <div className="tree-drop-line" style={drop.line} aria-hidden />
        </>
      )}
      {ghost && (
        <div className="tree-drag-ghost" style={{ left: ghost.x + 14, top: ghost.y + 14 }} aria-hidden>
          {ghost.label}
        </div>
      )}
      {editor && (
        <textarea
          className="tree-inline-editor"
          autoFocus
          value={editor.value}
          style={{
            left: editor.rect.left - 4,
            top: editor.rect.top - 4,
            width: Math.max(editor.rect.width + 8, 120),
            minHeight: editor.rect.height + 8,
            ...editor.style,
          }}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setEditor({ ...editor, value: e.target.value })}
          onBlur={() => void commitEdit(editor, true)}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Escape') void commitEdit(editor, false)
            else if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void commitEdit(editor, true)
            }
          }}
        />
      )}
    </>,
    document.body,
  )

  return { onPointerDown, onDoubleClick, overlay, deleteNode, duplicateNode, nudge, selectParent, startEdit, copyNode, paste, canPaste: () => !!clipboard, editing: !!editor }
}
