// Export to Layr: writes the selected frames (or a page, or the whole file) as
// JSON in the shape of Figma's REST API (GET /v1/files/:key), which Layr's
// importer reads. Runs with the user's own Figma session: no token needed.
//
// Plain JS on purpose (no build step). Keep the syntax conservative: the
// plugin sandbox is not a full browser engine.

figma.showUI(__html__, { width: 320, height: 300, themeColors: true })

var MIXED = figma.mixed

function selectionInfo() {
  var sel = figma.currentPage.selection
  return {
    page: figma.currentPage.name,
    selected: sel.length,
    file: figma.root.name,
  }
}

figma.on('selectionchange', function () {
  figma.ui.postMessage({ type: 'info', info: selectionInfo() })
})
figma.on('currentpagechange', function () {
  figma.ui.postMessage({ type: 'info', info: selectionInfo() })
})
figma.ui.postMessage({ type: 'info', info: selectionInfo() })

figma.ui.onmessage = function (msg) {
  if (msg.type === 'export') {
    exportScope(msg.scope).then(
      function (result) {
        figma.ui.postMessage({ type: 'done', json: JSON.stringify(result.file), count: result.count, name: figma.root.name })
      },
      function (err) {
        figma.ui.postMessage({ type: 'error', message: String((err && err.message) || err) })
      },
    )
  } else if (msg.type === 'notify') {
    figma.notify(msg.text)
  } else if (msg.type === 'close') {
    figma.closePlugin()
  }
}

async function exportScope(scope) {
  var ctx = { components: {}, componentSets: {}, count: 0 }
  var pages = []
  if (scope === 'file') {
    await figma.loadAllPagesAsync()
    for (var i = 0; i < figma.root.children.length; i++) {
      pages.push(await serializePage(figma.root.children[i], figma.root.children[i].children, ctx))
    }
  } else if (scope === 'page') {
    pages.push(await serializePage(figma.currentPage, figma.currentPage.children, ctx))
  } else {
    var sel = figma.currentPage.selection
    if (!sel.length) throw new Error('Select one or more frames first')
    pages.push(await serializePage(figma.currentPage, sel, ctx))
  }
  var file = {
    name: figma.root.name,
    document: { id: '0:0', name: 'Document', type: 'DOCUMENT', children: pages },
    components: ctx.components,
    componentSets: ctx.componentSets,
    layr: {
      source: 'figma-plugin',
      version: 1,
      exportedAt: new Date().toISOString(),
      scope: scope,
      fileKey: figma.fileKey || undefined,
    },
  }
  return { file: file, count: ctx.count }
}

async function serializePage(page, nodes, ctx) {
  var children = []
  for (var i = 0; i < nodes.length; i++) {
    var n = await serialize(nodes[i], ctx)
    if (n) children.push(n)
  }
  return { id: page.id, name: page.name, type: 'CANVAS', children: children }
}

function rect(node) {
  if (node.absoluteBoundingBox) {
    var b = node.absoluteBoundingBox
    return { x: b.x, y: b.y, width: b.width, height: b.height }
  }
  if (node.absoluteTransform && typeof node.width === 'number') {
    var t = node.absoluteTransform
    return { x: t[0][2], y: t[1][2], width: node.width, height: node.height }
  }
  return null
}

function paint(p) {
  var out = { type: p.type }
  if (p.visible === false) out.visible = false
  if (typeof p.opacity === 'number' && p.opacity !== 1) out.opacity = p.opacity
  if (p.color) out.color = { r: p.color.r, g: p.color.g, b: p.color.b, a: 1 }
  if (p.type === 'IMAGE' && p.imageHash) out.imageRef = p.imageHash
  return out
}

function paints(list) {
  if (!list || list === MIXED || !list.length) return undefined
  var out = []
  for (var i = 0; i < list.length; i++) out.push(paint(list[i]))
  return out
}

function copy(out, node, keys) {
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i]
    if (k in node && node[k] !== MIXED && node[k] !== undefined && node[k] !== null) out[k] = node[k]
  }
}

function textStyle(node) {
  var style = {}
  var font = node.fontName === MIXED ? node.getRangeFontName(0, 1) : node.fontName
  if (font && font.family) style.fontFamily = font.family
  var weight = node.fontWeight === MIXED ? node.getRangeFontWeight(0, 1) : node.fontWeight
  if (typeof weight === 'number') style.fontWeight = weight
  var size = node.fontSize === MIXED ? node.getRangeFontSize(0, 1) : node.fontSize
  if (typeof size === 'number') style.fontSize = size
  if (node.textAlignHorizontal) style.textAlignHorizontal = node.textAlignHorizontal
  var deco = node.textDecoration === MIXED ? node.getRangeTextDecoration(0, 1) : node.textDecoration
  if (deco) style.textDecoration = deco
  return style
}

function action(a) {
  if (!a) return undefined
  return { type: a.type, destinationId: a.destinationId || null, navigation: a.navigation }
}

function reactions(node) {
  if (!node.reactions || !node.reactions.length) return undefined
  var out = []
  for (var i = 0; i < node.reactions.length; i++) {
    var r = node.reactions[i]
    var item = { trigger: r.trigger ? { type: r.trigger.type } : undefined }
    if (r.actions && r.actions.length) item.actions = r.actions.map(action)
    else if (r.action) item.action = action(r.action)
    out.push(item)
  }
  return out
}

async function component(node, out, ctx) {
  var main = await node.getMainComponentAsync()
  if (!main) return
  out.componentId = main.id
  if (!ctx.components[main.id]) {
    var meta = { name: main.name }
    if (main.parent && main.parent.type === 'COMPONENT_SET') {
      meta.componentSetId = main.parent.id
      ctx.componentSets[main.parent.id] = { name: main.parent.name }
    }
    ctx.components[main.id] = meta
  }
  if (node.componentProperties) {
    var props = {}
    for (var key in node.componentProperties) {
      var p = node.componentProperties[key]
      props[key] = { type: p.type, value: p.value }
    }
    out.componentProperties = props
  }
}

var LAYOUT_KEYS = [
  'layoutMode',
  'layoutWrap',
  'itemSpacing',
  'paddingLeft',
  'paddingRight',
  'paddingTop',
  'paddingBottom',
  'primaryAxisAlignItems',
  'counterAxisAlignItems',
]
var CHILD_KEYS = ['layoutGrow', 'layoutAlign', 'layoutSizingHorizontal', 'layoutSizingVertical', 'layoutPositioning']

async function serialize(node, ctx) {
  ctx.count += 1
  var out = { id: node.id, name: node.name, type: node.type }
  if (node.visible === false) out.visible = false
  if (typeof node.opacity === 'number' && node.opacity !== 1) out.opacity = node.opacity
  var box = rect(node)
  if (box) out.absoluteBoundingBox = box

  if ('layoutMode' in node) {
    copy(out, node, LAYOUT_KEYS)
    if (node.layoutMode === 'GRID' && typeof node.gridColumnCount === 'number') out.gridColumnCount = node.gridColumnCount
  }
  copy(out, node, CHILD_KEYS)

  if ('fills' in node) {
    var fills = paints(node.fills)
    if (fills) out.fills = fills
  }
  if ('strokes' in node) {
    var strokes = paints(node.strokes)
    if (strokes) out.strokes = strokes
  }
  if (typeof node.cornerRadius === 'number') out.cornerRadius = node.cornerRadius

  if (node.type === 'TEXT') {
    out.characters = node.characters
    out.style = textStyle(node)
  }
  if (node.type === 'INSTANCE') await component(node, out, ctx)

  if (node.type === 'CONNECTOR') {
    // Arrows drawn between frames: Layr turns element → frame arrows into tap actions.
    if (node.connectorStart && node.connectorStart.endpointNodeId) out.connectorStart = { endpointNodeId: node.connectorStart.endpointNodeId }
    if (node.connectorEnd && node.connectorEnd.endpointNodeId) out.connectorEnd = { endpointNodeId: node.connectorEnd.endpointNodeId }
  }

  var r = 'reactions' in node ? reactions(node) : undefined
  if (r) out.reactions = r

  if ('children' in node && node.children.length) {
    var kids = []
    for (var i = 0; i < node.children.length; i++) {
      var c = await serialize(node.children[i], ctx)
      if (c) kids.push(c)
    }
    out.children = kids
  }
  return out
}
