import type { TargetPlatform } from '../projects/types.ts'
import type { ComponentDef } from './tree/components.ts'
import type { ScreenState } from './tree/states.ts'
import type { NodeMap } from './tree/types.ts'

export type ElementType =
  | 'label'
  | 'button'
  | 'textfield'
  | 'image'
  | 'icon'
  | 'pagination'

export interface LabelElement {
  id: string
  type: 'label'
  x: number
  y: number
  width?: number
  text: string
  fontSize?: number
  fontWeight?: number | string
  color?: string
  align?: 'left' | 'center' | 'right'
}

export interface ButtonElement {
  id: string
  type: 'button'
  x: number
  y: number
  width: number
  height?: number
  label: string
  background?: string
  color?: string
  borderRadius?: number
}

export interface TextFieldElement {
  id: string
  type: 'textfield'
  x: number
  y: number
  width: number
  height?: number
  placeholder?: string
  value?: string
  borderRadius?: number
  borderColor?: string
  background?: string
}

export interface ImageElement {
  id: string
  type: 'image'
  x: number
  y: number
  width: number
  height: number
  /** Image URL; omit for a placeholder block */
  src?: string
  alt?: string
  borderRadius?: number
  background?: string
  objectFit?: 'cover' | 'contain' | 'fill'
}

/**
 * Outline glyph from the curated set in `src/icons/glyphs.ts`.
 * Use `name` from `ICON_NAMES` (e.g. `search`, `heart`, `chevron-left`).
 */
export interface IconElement {
  id: string
  type: 'icon'
  x: number
  y: number
  /** Glyph id from `ICON_NAMES` */
  name: string
  /** Box size in px (width = height). Defaults to 24. */
  size?: number
  color?: string
  /** SVG stroke width at 24×24. Defaults to 2. */
  strokeWidth?: number
}

export interface PaginationElement {
  id: string
  type: 'pagination'
  x: number
  y: number
  width: number
  height: number
  steps: number
  /** One-based current page. */
  current: number
}

export type UIElement =
  | LabelElement
  | ButtonElement
  | TextFieldElement
  | ImageElement
  | IconElement
  | PaginationElement

export type ScreenOrientation = 'portrait' | 'landscape'

/** Per-platform frame + element lists for one logical screen. */
export interface PlatformLayout {
  deviceId: string
  width: number
  height: number
  /** Mobile only; ignored for web/desktop. */
  orientation?: ScreenOrientation
  statusBar?: boolean
  homeIndicator?: boolean
  elements: UIElement[]
  /** Mobile only. */
  landscapeElements?: UIElement[]
}

export interface MobileScreen {
  id: string
  name: string
  /** Page this screen belongs to (`Scene.pages`). */
  pageId: string
  /** Canvas position (world coords) */
  x: number
  y: number
  background?: string
  /**
   * Per-platform layouts. Canonical storage after migration.
   * When missing, legacy top-level fields are treated as `mobile`.
   */
  layouts?: Partial<Record<TargetPlatform, PlatformLayout>>
  /**
   * Active-platform projection (mirrored from `layouts[active]` for canvas).
   * Also used as legacy mobile fields when `layouts` is absent.
   */
  width: number
  height: number
  orientation?: ScreenOrientation
  deviceId?: string
  statusBar?: boolean
  /**
   * Content runs under the status bar (edge to edge) and the bar draws over it, in `light` or
   * `dark` text for what's behind it. For full-bleed headers; never fake a status bar in the tree.
   */
  statusBarOverlay?: 'light' | 'dark' | null
  homeIndicator?: boolean
  elements: UIElement[]
  landscapeElements?: UIElement[]
  /**
   * Scene v2 content (docs/architecture-v2.md): semantic layout tree, shared by
   * every platform and orientation (differences via node `overrides`). When
   * `root` is set it replaces `elements` / `landscapeElements` for rendering.
   */
  root?: string
  nodes?: NodeMap
  /** Named states (`loading`, `empty`, `error`…) that patch nodes of the tree; see tree/states.ts. */
  states?: ScreenState[]
  /** Where the screen came from (e.g. a Figma import), for traceability. */
  source?: { figma?: { fileKey: string; nodeId: string; /** One id per import run, so an import can be removed as a whole. */ importId?: string } }
}

/** Named canvas within a project (Figma-style page). */
export interface ScenePage {
  id: string
  name: string
}

export const DEFAULT_PAGE_ID = 'page-1'
export const DEFAULT_PAGE_NAME = 'Page 1'

export function defaultPages(): ScenePage[] {
  return [{ id: DEFAULT_PAGE_ID, name: DEFAULT_PAGE_NAME }]
}

/** Device status bar height inside mockup frames (logical px). */
export const STATUS_BAR_HEIGHT = 54
/** Bottom home-indicator / gesture-bar chrome height (logical px). */
export const HOME_INDICATOR_HEIGHT = 34
/** Comfortable bottom inset for primary CTAs (home indicator). */
export const SAFE_BOTTOM = 34

/**
 * A named user journey: an ordered path through screens (may cross pages),
 * e.g. "First run: Welcome → Pick habits → Reminder → Today". Each step should
 * be reachable from the previous one through a node `action` (lint checks).
 */
export interface Journey {
  id: string
  name: string
  description?: string
  /** Screen ids in order. A screen may appear more than once. */
  steps: string[]
}

export interface Scene {
  /** Document schema version for future migrations */
  version: 1
  pages: ScenePage[]
  /** Which page the canvas shows; screens on other pages stay in the document. */
  activePageId: string
  screens: MobileScreen[]
  /** User journeys (flows) through the screens. */
  journeys?: Journey[]
  /** Project components (reusable trees with props, variants, slots); placed with `Instance` nodes. */
  components?: ComponentDef[]
}

export const EMPTY_SCENE: Scene = {
  version: 1,
  pages: defaultPages(),
  activePageId: DEFAULT_PAGE_ID,
  screens: [],
}

/** Screens visible on the active page (canvas / device-all scope). */
export function screensOnActivePage(scene: Scene): MobileScreen[] {
  const pageId = scene.activePageId
  return scene.screens.filter((s) => s.pageId === pageId)
}

export function screensOnPage(
  scene: Scene,
  pageId: string,
): MobileScreen[] {
  return scene.screens.filter((s) => s.pageId === pageId)
}

export type Selection =
  | { kind: 'screen'; screenId: string }
  | { kind: 'element'; screenId: string; elementId: string }
  | null

/** Default iPhone 14/15 frames (also `DEFAULT_DEVICE_ID`) */
export const MOBILE_FRAME = { width: 390, height: 844 } as const
export const MOBILE_FRAME_LANDSCAPE = {
  width: MOBILE_FRAME.height,
  height: MOBILE_FRAME.width,
} as const

export function screenOrientation(
  screen: Pick<MobileScreen, 'width' | 'height' | 'orientation'>,
): ScreenOrientation {
  if (screen.orientation) return screen.orientation
  return screen.width >= screen.height ? 'landscape' : 'portrait'
}

export function frameForOrientation(orientation: ScreenOrientation) {
  return orientation === 'landscape' ? MOBILE_FRAME_LANDSCAPE : MOBILE_FRAME
}
