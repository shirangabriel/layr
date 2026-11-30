/**
 * The subset of the Figma REST API document we read (GET /v1/files/:key and
 * /v1/files/:key/nodes). Everything is optional: files in the wild vary.
 * https://www.figma.com/developers/api#node-types
 */
export interface FigmaColor {
  r: number
  g: number
  b: number
  a?: number
}

export interface FigmaPaint {
  type: 'SOLID' | 'IMAGE' | 'GRADIENT_LINEAR' | 'GRADIENT_RADIAL' | 'GRADIENT_ANGULAR' | 'GRADIENT_DIAMOND' | 'VIDEO' | 'EMOJI'
  visible?: boolean
  opacity?: number
  color?: FigmaColor
  imageRef?: string
}

export interface FigmaTypeStyle {
  fontFamily?: string
  fontWeight?: number
  fontSize?: number
  textAlignHorizontal?: 'LEFT' | 'RIGHT' | 'CENTER' | 'JUSTIFIED'
  textDecoration?: 'NONE' | 'UNDERLINE' | 'STRIKETHROUGH'
}

export interface FigmaReaction {
  action?: { type?: string; destinationId?: string | null; navigation?: string }
  actions?: { type?: string; destinationId?: string | null; navigation?: string }[]
  trigger?: { type?: string }
}

export interface FigmaNode {
  id: string
  name: string
  type: string
  visible?: boolean
  opacity?: number
  children?: FigmaNode[]
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number } | null
  // auto layout
  layoutMode?: 'NONE' | 'HORIZONTAL' | 'VERTICAL' | 'GRID'
  layoutWrap?: 'NO_WRAP' | 'WRAP'
  itemSpacing?: number
  paddingLeft?: number
  paddingRight?: number
  paddingTop?: number
  paddingBottom?: number
  primaryAxisAlignItems?: 'MIN' | 'CENTER' | 'MAX' | 'SPACE_BETWEEN'
  counterAxisAlignItems?: 'MIN' | 'CENTER' | 'MAX' | 'BASELINE'
  layoutGrow?: number
  layoutAlign?: 'INHERIT' | 'STRETCH' | 'MIN' | 'CENTER' | 'MAX'
  layoutSizingHorizontal?: 'FIXED' | 'HUG' | 'FILL'
  layoutSizingVertical?: 'FIXED' | 'HUG' | 'FILL'
  layoutPositioning?: 'AUTO' | 'ABSOLUTE'
  gridColumnCount?: number
  // visuals
  fills?: FigmaPaint[]
  strokes?: FigmaPaint[]
  cornerRadius?: number
  // text
  characters?: string
  style?: FigmaTypeStyle
  // components
  componentId?: string
  componentProperties?: Record<string, { type?: string; value?: string | boolean | number }>
  // prototype
  reactions?: FigmaReaction[]
  transitionNodeID?: string | null
  // connector arrows (drawn flows)
  connectorStart?: { endpointNodeId?: string }
  connectorEnd?: { endpointNodeId?: string }
}

export interface FigmaComponentMeta {
  name?: string
  componentSetId?: string
}

/** GET /v1/files/:key */
export interface FigmaFile {
  name?: string
  document: FigmaNode
  components?: Record<string, FigmaComponentMeta>
  componentSets?: Record<string, { name?: string }>
}

/** GET /v1/files/:key/nodes?ids=… */
export interface FigmaNodesResponse {
  name?: string
  nodes: Record<
    string,
    { document: FigmaNode; components?: Record<string, FigmaComponentMeta>; componentSets?: Record<string, { name?: string }> } | null
  >
}
