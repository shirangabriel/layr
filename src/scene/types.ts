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

export interface MobileScreen {
  id: string
  name: string
  /** Canvas position (world coords) */
  x: number
  y: number
  width: number
  height: number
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

/** Default iPhone-ish frame */
export const MOBILE_FRAME = { width: 390, height: 844 } as const
