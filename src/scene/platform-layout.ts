import type { TargetPlatform } from '../projects/types.ts'
import {
  defaultDeviceId,
  deviceShowsStatusBar,
  frameForDevice,
  getDevice,
  inferDeviceId,
  targetPlatformOf,
} from './devices.ts'
import type {
  MobileScreen,
  PlatformLayout,
  Scene,
  ScenePage,
  ScreenOrientation,
  UIElement,
} from './types.ts'
import {
  DEFAULT_PAGE_ID,
  defaultPages,
  screenOrientation,
} from './types.ts'

const LAYOUT_PROP_KEYS = new Set([
  'x',
  'y',
  'width',
  'height',
  'size',
  'fontSize',
  'strokeWidth',
])

export function isLayoutProp(key: string): boolean {
  return LAYOUT_PROP_KEYS.has(key)
}

function cloneElements(elements: UIElement[]): UIElement[] {
  return elements.map((el) => ({ ...el }))
}

function layoutFromLegacy(screen: MobileScreen): PlatformLayout {
  const deviceId =
    screen.deviceId ??
    inferDeviceId(screen.width, screen.height, screen.orientation)
  const orientation = screen.orientation ?? screenOrientation(screen)
  // A screen added with only a deviceId (the agent path) takes the device's frame.
  const sized = screen.width > 0 && screen.height > 0
  const frame = sized ? null : frameForDevice(deviceId, orientation)
  return {
    deviceId,
    width: frame?.width ?? screen.width,
    height: frame?.height ?? screen.height,
    orientation,
    statusBar: screen.statusBar,
    homeIndicator: screen.homeIndicator,
    elements: cloneElements(screen.elements ?? []),
    landscapeElements: screen.landscapeElements
      ? cloneElements(screen.landscapeElements)
      : [],
  }
}

export function blankPlatformLayout(
  platform: TargetPlatform,
  orientation: ScreenOrientation = 'portrait',
): PlatformLayout {
  const deviceId = defaultDeviceId(platform)
  const frame = frameForDevice(
    deviceId,
    platform === 'mobile' ? orientation : 'portrait',
  )
  const showChrome = platform === 'mobile'
  return {
    deviceId,
    width: frame.width,
    height: frame.height,
    orientation: platform === 'mobile' ? orientation : 'portrait',
    statusBar: showChrome,
    homeIndicator: showChrome,
    elements: [],
    landscapeElements: platform === 'mobile' ? [] : undefined,
  }
}

/**
 * Centered readable column for web/desktop from a mobile portrait layout.
 */
export function deriveLayoutFromMobile(
  mobile: PlatformLayout,
  target: TargetPlatform,
): PlatformLayout {
  if (target === 'mobile') {
    return {
      ...mobile,
      elements: cloneElements(mobile.elements),
      landscapeElements: mobile.landscapeElements
        ? cloneElements(mobile.landscapeElements)
        : [],
    }
  }

  const deviceId = defaultDeviceId(target)
  const frame = frameForDevice(deviceId, 'portrait')
  const contentW = Math.min(400, frame.width - 80)
  const offsetX = Math.round((frame.width - contentW) / 2)
  const scaleX = contentW / Math.max(1, mobile.width)
  const topPad = 48

  const elements = mobile.elements.map((el): UIElement => {
    const x = Math.round(offsetX + el.x * scaleX)
    const y = Math.round(el.y + topPad)
    if (el.type === 'icon') return { ...el, x, y }
    if ('width' in el && typeof el.width === 'number') {
      return {
        ...el,
        x,
        y,
        width: Math.round(el.width * scaleX),
      }
    }
    return { ...el, x, y }
  })

  return {
    deviceId,
    width: frame.width,
    height: frame.height,
    orientation: 'portrait',
    statusBar: false,
    homeIndicator: false,
    elements,
  }
}

/** Ensure `layouts` exists; migrate legacy top-level fields into `layouts.mobile`. */
export function normalizeScreen(
  screen: MobileScreen,
  platforms: TargetPlatform[] = ['mobile'],
): MobileScreen {
  const layouts: Partial<Record<TargetPlatform, PlatformLayout>> = {
    ...(screen.layouts ?? {}),
  }

  if (!layouts.mobile) {
    if (
      screen.elements ||
      screen.deviceId ||
      (screen.width > 0 && screen.height > 0)
    ) {
      layouts.mobile = layoutFromLegacy(screen)
    } else {
      layouts.mobile = blankPlatformLayout('mobile')
    }
  }

  for (const p of platforms) {
    if (layouts[p]) continue
    if (p === 'mobile') continue
    layouts[p] = layouts.mobile
      ? deriveLayoutFromMobile(layouts.mobile, p)
      : blankPlatformLayout(p)
  }

  return { ...screen, layouts }
}

export function getLayout(
  screen: MobileScreen,
  platform: TargetPlatform,
): PlatformLayout {
  const normalized = normalizeScreen(screen, [platform])
  return (
    normalized.layouts?.[platform] ??
    normalized.layouts?.mobile ??
    blankPlatformLayout(platform)
  )
}

/** Mirror a platform layout onto top-level screen fields for canvas/reflow. */
export function projectScreen(
  screen: MobileScreen,
  platform: TargetPlatform,
): MobileScreen {
  const normalized = normalizeScreen(screen, [platform])
  const layout = getLayout(normalized, platform)
  return {
    ...normalized,
    width: layout.width,
    height: layout.height,
    deviceId: layout.deviceId,
    orientation: layout.orientation,
    statusBar: layout.statusBar,
    homeIndicator: layout.homeIndicator,
    elements: cloneElements(layout.elements),
    landscapeElements: layout.landscapeElements
      ? cloneElements(layout.landscapeElements)
      : layout.landscapeElements,
  }
}

export function projectScene(
  scene: Scene,
  platform: TargetPlatform,
): Scene {
  return {
    ...scene,
    screens: scene.screens.map((s) => projectScreen(s, platform)),
  }
}

/** Ensure pages + pageId exist (legacy scenes had a flat screen list). */
export function normalizeScenePages(scene: Scene): Scene {
  const rawPages = Array.isArray(scene.pages) ? scene.pages : []
  const pages: ScenePage[] =
    rawPages.length > 0
      ? rawPages.map((p, i) => ({
          id: typeof p?.id === 'string' && p.id ? p.id : `page-${i + 1}`,
          name:
            typeof p?.name === 'string' && p.name.trim()
              ? p.name.trim()
              : `Page ${i + 1}`,
        }))
      : defaultPages()

  const pageIds = new Set(pages.map((p) => p.id))
  let activePageId =
    typeof scene.activePageId === 'string' && pageIds.has(scene.activePageId)
      ? scene.activePageId
      : pages[0]!.id

  const fallbackPageId = pages[0]?.id ?? DEFAULT_PAGE_ID
  const screens = (scene.screens ?? []).map((s) => {
    const pageId =
      typeof s.pageId === 'string' && pageIds.has(s.pageId)
        ? s.pageId
        : fallbackPageId
    return { ...s, pageId }
  })

  if (!pageIds.has(activePageId)) activePageId = fallbackPageId

  return { ...scene, pages, activePageId, screens }
}

export function normalizeScene(
  scene: Scene,
  platforms: TargetPlatform[] = ['mobile'],
): Scene {
  const withPages = normalizeScenePages(scene)
  return {
    ...withPages,
    screens: withPages.screens.map((s) => normalizeScreen(s, platforms)),
  }
}

/** Write top-level projection fields back into `layouts[platform]`. */
export function captureLayoutFromProjection(
  screen: MobileScreen,
  platform: TargetPlatform,
): PlatformLayout {
  const deviceId =
    screen.deviceId ??
    inferDeviceId(screen.width, screen.height, screen.orientation)
  return {
    deviceId,
    width: screen.width,
    height: screen.height,
    orientation:
      platform === 'mobile'
        ? (screen.orientation ?? screenOrientation(screen))
        : 'portrait',
    statusBar: screen.statusBar,
    homeIndicator: screen.homeIndicator,
    elements: cloneElements(screen.elements ?? []),
    landscapeElements:
      platform === 'mobile'
        ? screen.landscapeElements
          ? cloneElements(screen.landscapeElements)
          : []
        : undefined,
  }
}

export function setLayout(
  screen: MobileScreen,
  platform: TargetPlatform,
  layout: PlatformLayout,
): MobileScreen {
  return {
    ...screen,
    layouts: {
      ...(screen.layouts ?? {}),
      [platform]: layout,
    },
  }
}

/**
 * Apply projected (top-level) edits back into the active layout,
 * then re-project so top-level stays consistent.
 */
export function commitProjection(
  screen: MobileScreen,
  platform: TargetPlatform,
): MobileScreen {
  const withLayout = setLayout(
    screen,
    platform,
    captureLayoutFromProjection(screen, platform),
  )
  return projectScreen(withLayout, platform)
}

export function createBlankMultiPlatformScreen(args: {
  id: string
  name: string
  x: number
  y: number
  platforms: TargetPlatform[]
  orientation?: ScreenOrientation
  pageId?: string
}): MobileScreen {
  const platforms =
    args.platforms.length > 0 ? args.platforms : (['mobile'] as TargetPlatform[])
  const layouts: Partial<Record<TargetPlatform, PlatformLayout>> = {}
  for (const p of platforms) {
    layouts[p] = blankPlatformLayout(p, args.orientation ?? 'portrait')
  }
  const active = platforms.includes('mobile') ? 'mobile' : platforms[0]!
  return projectScreen(
    {
      id: args.id,
      name: args.name,
      pageId: args.pageId ?? DEFAULT_PAGE_ID,
      x: args.x,
      y: args.y,
      width: 0,
      height: 0,
      elements: [],
      layouts,
    },
    active,
  )
}

function mapElementInList(
  list: UIElement[],
  elementId: string,
  props: Record<string, unknown>,
): { list: UIElement[]; found: boolean } {
  let found = false
  const next = list.map((el) => {
    if (el.id !== elementId) return el
    found = true
    return { ...el, ...props, id: el.id, type: el.type } as UIElement
  })
  return { list: next, found }
}

/**
 * Update element: layout props only on `platform`; content props on all platforms.
 */
export function updateElementAcrossPlatforms(
  screen: MobileScreen,
  platforms: TargetPlatform[],
  platform: TargetPlatform,
  elementId: string,
  props: Record<string, unknown>,
  slot: 'elements' | 'landscapeElements' = 'elements',
): MobileScreen {
  const normalized = normalizeScreen(screen, platforms)
  const layoutKeys: Record<string, unknown> = {}
  const contentKeys: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(props)) {
    if (isLayoutProp(k)) layoutKeys[k] = v
    else contentKeys[k] = v
  }

  let layouts = { ...(normalized.layouts ?? {}) }
  let found = false

  for (const p of platforms) {
    const layout = layouts[p] ?? blankPlatformLayout(p)
    const applyLayout = p === platform && Object.keys(layoutKeys).length > 0
    const applyContent = Object.keys(contentKeys).length > 0
    if (!applyLayout && !applyContent) {
      layouts[p] = layout
      continue
    }

    const mergeProps = {
      ...(applyContent ? contentKeys : {}),
      ...(applyLayout ? layoutKeys : {}),
    }

    if (slot === 'landscapeElements' && p === 'mobile') {
      const land = layout.landscapeElements ?? []
      const result = mapElementInList(land, elementId, mergeProps)
      if (result.found) {
        found = true
        layouts[p] = { ...layout, landscapeElements: result.list }
        continue
      }
    }

    const result = mapElementInList(layout.elements, elementId, mergeProps)
    if (result.found) {
      found = true
      layouts[p] = { ...layout, elements: result.list }
      continue
    }

    if (p === 'mobile' && layout.landscapeElements) {
      const land = mapElementInList(
        layout.landscapeElements,
        elementId,
        mergeProps,
      )
      if (land.found) {
        found = true
        layouts[p] = { ...layout, landscapeElements: land.list }
      }
    }
  }

  if (!found) {
    throw new Error(`Element not found: ${screen.id}/${elementId}`)
  }

  return projectScreen({ ...normalized, layouts }, platform)
}

export function addElementAcrossPlatforms(
  screen: MobileScreen,
  platforms: TargetPlatform[],
  platform: TargetPlatform,
  element: UIElement,
  slot: 'elements' | 'landscapeElements' = 'elements',
): MobileScreen {
  const normalized = normalizeScreen(screen, platforms)
  let layouts = { ...(normalized.layouts ?? {}) }
  const source = layouts[platform] ?? blankPlatformLayout(platform)

  if (slot === 'landscapeElements' && platform === 'mobile') {
    const list = source.landscapeElements ?? []
    if (list.some((el) => el.id === element.id)) {
      throw new Error(`Element already exists: ${element.id}`)
    }
    layouts.mobile = {
      ...source,
      landscapeElements: [...list, element],
    }
    // Landscape-only add does not fan out to web/desktop
    return projectScreen({ ...normalized, layouts }, platform)
  }

  if (source.elements.some((el) => el.id === element.id)) {
    throw new Error(`Element already exists: ${element.id}`)
  }

  layouts[platform] = {
    ...source,
    elements: [...source.elements, element],
  }

  for (const p of platforms) {
    if (p === platform) continue
    const layout = layouts[p] ?? blankPlatformLayout(p)
    if (layout.elements.some((el) => el.id === element.id)) continue

    let sibling: UIElement = { ...element }
    if (platform === 'mobile' && p !== 'mobile') {
      const derived = deriveLayoutFromMobile(
        { ...source, elements: [element] },
        p,
      )
      sibling = derived.elements[0] ?? sibling
    } else if (p === 'mobile' && platform !== 'mobile') {
      // Place roughly inset on mobile from web/desktop coords
      const mobile = blankPlatformLayout('mobile')
      const scaleX = mobile.width / Math.max(1, source.width)
      const x = Math.max(24, Math.round(element.x * scaleX))
      const y = Math.max(58, Math.round(element.y * 0.85))
      if (element.type === 'icon') {
        sibling = { ...element, x, y }
      } else if ('width' in element && typeof element.width === 'number') {
        sibling = {
          ...element,
          x,
          y,
          width: Math.min(
            mobile.width - 48,
            Math.round(element.width * scaleX),
          ),
        }
      } else {
        sibling = { ...element, x, y }
      }
    }
    layouts[p] = {
      ...layout,
      elements: [...layout.elements, sibling],
    }
  }

  return projectScreen({ ...normalized, layouts }, platform)
}

export function removeElementAcrossPlatforms(
  screen: MobileScreen,
  platforms: TargetPlatform[],
  platform: TargetPlatform,
  elementId: string,
  slot: 'elements' | 'landscapeElements' = 'elements',
): MobileScreen {
  const normalized = normalizeScreen(screen, platforms)
  let layouts = { ...(normalized.layouts ?? {}) }
  let found = false

  if (slot === 'landscapeElements') {
    const mobile = layouts.mobile
    if (mobile?.landscapeElements) {
      const next = mobile.landscapeElements.filter((el) => el.id !== elementId)
      if (next.length !== mobile.landscapeElements.length) {
        found = true
        layouts.mobile = { ...mobile, landscapeElements: next }
      }
    }
  }

  for (const p of platforms) {
    const layout = layouts[p]
    if (!layout) continue
    const next = layout.elements.filter((el) => el.id !== elementId)
    if (next.length !== layout.elements.length) {
      found = true
      layouts[p] = { ...layout, elements: next }
    }
    if (p === 'mobile' && layout.landscapeElements) {
      const land = layout.landscapeElements.filter((el) => el.id !== elementId)
      if (land.length !== layout.landscapeElements.length) {
        found = true
        layouts[p] = {
          ...(layouts[p] ?? layout),
          landscapeElements: land,
        }
      }
    }
  }

  if (!found) {
    throw new Error(`Element not found: ${screen.id}/${elementId}`)
  }

  return projectScreen({ ...normalized, layouts }, platform)
}

export function syncScreenLayoutsFromProjection(
  screen: MobileScreen,
  platform: TargetPlatform,
  platforms: TargetPlatform[],
): MobileScreen {
  const normalized = normalizeScreen(screen, platforms)
  const captured = captureLayoutFromProjection(normalized, platform)
  return projectScreen(setLayout(normalized, platform, captured), platform)
}

export function layoutShowsStatusBar(layout: PlatformLayout): boolean {
  if (layout.statusBar === false) return false
  if (layout.statusBar === true) return true
  return deviceShowsStatusBar(layout.deviceId)
}

export function layoutShowsHomeIndicator(layout: PlatformLayout): boolean {
  if (layout.homeIndicator === false) return false
  const device = getDevice(layout.deviceId)
  if (targetPlatformOf(device) !== 'mobile') return false
  return device.homeIndicator === true
}
