export type ElementType = 'label' | 'button' | 'textfield' | 'image'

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

export type UIElement =
  | LabelElement
  | ButtonElement
  | TextFieldElement
  | ImageElement

export type ScreenOrientation = 'portrait' | 'landscape'

export interface MobileScreen {
  id: string
  name: string
  /** Canvas position (world coords) */
  x: number
  y: number
  width: number
  height: number
  /** Explicit orientation; derived from width/height when omitted */
  orientation?: ScreenOrientation
  background?: string
  elements: UIElement[]
}

export interface Scene {
  /** Document schema version for future migrations */
  version: 1
  screens: MobileScreen[]
}

export const EMPTY_SCENE: Scene = { version: 1, screens: [] }

export type Selection =
  | { kind: 'screen'; screenId: string }
  | { kind: 'element'; screenId: string; elementId: string }
  | null

/** Default iPhone-ish frames */
export const MOBILE_FRAME = { width: 390, height: 844 } as const
export const MOBILE_FRAME_LANDSCAPE = {
  width: MOBILE_FRAME.height,
  height: MOBILE_FRAME.width,
} as const

export function screenOrientation(screen: Pick<MobileScreen, 'width' | 'height' | 'orientation'>): ScreenOrientation {
  if (screen.orientation) return screen.orientation
  return screen.width >= screen.height ? 'landscape' : 'portrait'
}

export function frameForOrientation(orientation: ScreenOrientation) {
  return orientation === 'landscape' ? MOBILE_FRAME_LANDSCAPE : MOBILE_FRAME
}
