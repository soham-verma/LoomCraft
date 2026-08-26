import { getPinPositions, getConnectorBounds, pinRadiusFor } from './connectorGeometry'

/**
 * Layout constants shared between the deterministic default layout and the
 * wiring-aware auto-arrange, so cards line up consistently either way.
 */

export const LAYOUT = {
  CARD_WIDTH: 220,
  HEADER_H: 40,
  ROW_H: 28,
  PAD_Y: 10,
  GAP_X: 120,
  GAP_Y: 36,
  MARGIN: 48,
  STAGGER_Y: 64,
  GROUP_PAD: 20,
  GROUP_HEADER: 26,
  GROUP_GAP_X: 64,
}

/** Padding around a connector drawing in the finished-harness Render view. */
export const RENDER_LAYOUT = {
  PAD: 18,
  LABEL_H: 34,
  GAP_X: 112,
  GAP_Y: 80,
  MARGIN: 64,
  CLUSTER_GAP: 72,
}

export function cardHeightFor(connector) {
  const pins = connector?.totalPins ?? 0
  return LAYOUT.HEADER_H + LAYOUT.PAD_Y * 2 + Math.max(pins, 1) * LAYOUT.ROW_H
}

/** Bounding box and pin positions for a connector drawing cell in Render. */
export function drawingBoxFor(connector) {
  if (!connector) {
    return {
      width: 120,
      height: 80 + RENDER_LAYOUT.LABEL_H,
      bounds: { x: 0, y: 0, width: 80, height: 60 },
      positions: [],
      pinR: 6,
    }
  }
  const bounds = getConnectorBounds(connector)
  const positions = getPinPositions(connector)
  return {
    width: bounds.width + RENDER_LAYOUT.PAD * 2,
    height: bounds.height + RENDER_LAYOUT.PAD * 2 + RENDER_LAYOUT.LABEL_H,
    bounds,
    positions,
    pinR: pinRadiusFor(connector),
  }
}

/** Simple default layout: left-to-right chain with a light vertical stagger. */
export function computeDefaultLayout(connectors) {
  const positions = {}
  let x = LAYOUT.MARGIN
  connectors.forEach((_, i) => {
    positions[i] = { x, y: LAYOUT.MARGIN + (i % 2 === 1 ? LAYOUT.STAGGER_Y : 0) }
    x += LAYOUT.CARD_WIDTH + LAYOUT.GAP_X
  })
  return positions
}

/**
 * Stack connectors by assembly group (columns), with ungrouped items in a
 * final column. Used when the user has defined named groups.
 */
export function computeGroupedLayout(connectors, _pinLinks, groupIds, groups) {
  const n = connectors.length
  if (n === 0) return {}
  const buckets = []
  const known = new Set()
  ;(groups || []).forEach((g) => {
    if (!g?.id) return
    known.add(g.id)
    buckets.push({ id: g.id, indices: [] })
  })
  const ungrouped = []
  for (let i = 0; i < n; i++) {
    const gid = groupIds?.[i]
    const bucket = gid && known.has(gid) ? buckets.find((b) => b.id === gid) : null
    if (bucket) bucket.indices.push(i)
    else ungrouped.push(i)
  }
  if (ungrouped.length) buckets.push({ id: null, indices: ungrouped })

  const positions = {}
  let x = LAYOUT.MARGIN
  buckets.forEach((bucket) => {
    if (!bucket.indices.length) return
    let y = LAYOUT.MARGIN + LAYOUT.GROUP_HEADER
    bucket.indices.forEach((i) => {
      positions[i] = { x, y }
      y += cardHeightFor(connectors[i]) + LAYOUT.GAP_Y
    })
    x += LAYOUT.CARD_WIDTH + LAYOUT.GROUP_GAP_X
  })
  return positions
}

/**
 * Connected clusters (hub = most-linked node) plus isolated connectors.
 * Shared by assembly auto-arrange and the finished-harness Render layout.
 */
export function collectWiringClusters(n, pinLinks) {
  const adj = Array.from({ length: n }, () => new Set())
  Object.entries(pinLinks || {}).forEach(([key, value]) => {
    const ci = parseInt(String(key).split(':')[0], 10)
    const cj = parseInt(String(value).split(':')[0], 10)
    if (Number.isFinite(ci) && Number.isFinite(cj) && ci !== cj && ci < n && cj < n) {
      adj[ci].add(cj)
      adj[cj].add(ci)
    }
  })

  const visited = new Array(n).fill(false)
  const components = []
  for (let i = 0; i < n; i++) {
    if (visited[i] || adj[i].size === 0) continue
    const compNodes = []
    const queue = [i]
    visited[i] = true
    while (queue.length) {
      const cur = queue.shift()
      compNodes.push(cur)
      adj[cur].forEach((nb) => {
        if (!visited[nb]) {
          visited[nb] = true
          queue.push(nb)
        }
      })
    }
    components.push(compNodes)
  }
  const isolated = []
  for (let i = 0; i < n; i++) if (!visited[i]) isolated.push(i)
  components.sort((a, b) => b.length - a.length)
  return { adj, components, isolated }
}

function layersFromHub(compNodes, adj, hub) {
  const layerOf = { [hub]: 0 }
  const q = [hub]
  while (q.length) {
    const cur = q.shift()
    adj[cur].forEach((nb) => {
      if (compNodes.includes(nb) && !(nb in layerOf)) {
        layerOf[nb] = layerOf[cur] + 1
        q.push(nb)
      }
    })
  }
  const byLayer = {}
  compNodes.forEach((nid) => {
    const l = layerOf[nid] ?? 0
    byLayer[l] = byLayer[l] || []
    byLayer[l].push(nid)
  })
  return byLayer
}

/**
 * Arrange connectors by wiring topology: connected clusters are laid out as
 * hub-and-spoke chains (hub = most-linked connector in the cluster, spokes
 * fan out left-to-right by hop distance), and connectors with no links at
 * all are shelved together in one row underneath.
 */
export function computeAutoLayout(connectors, pinLinks) {
  const n = connectors.length
  if (n === 0) return {}

  const { adj, components, isolated } = collectWiringClusters(n, pinLinks)
  const positions = {}
  let yCursor = LAYOUT.MARGIN

  components.forEach((compNodes) => {
    let hub = compNodes[0]
    compNodes.forEach((nid) => {
      if (adj[nid].size > adj[hub].size) hub = nid
    })

    const byLayer = layersFromHub(compNodes, adj, hub)
    const maxLayer = Math.max(...Object.keys(byLayer).map(Number))
    let compHeight = 0
    Object.values(byLayer).forEach((nodes) => {
      const h = nodes.reduce((sum, nid) => sum + cardHeightFor(connectors[nid]) + LAYOUT.GAP_Y, 0)
      if (h > compHeight) compHeight = h
    })

    for (let l = 0; l <= maxLayer; l++) {
      const nodes = byLayer[l] || []
      let y = yCursor
      nodes.forEach((nid) => {
        positions[nid] = { x: LAYOUT.MARGIN + l * (LAYOUT.CARD_WIDTH + LAYOUT.GAP_X), y }
        y += cardHeightFor(connectors[nid]) + LAYOUT.GAP_Y
      })
    }

    yCursor += compHeight + 48
  })

  if (isolated.length) {
    isolated.forEach((nid, idx) => {
      positions[nid] = {
        x: LAYOUT.MARGIN + idx * (LAYOUT.CARD_WIDTH + LAYOUT.GAP_X),
        y: yCursor,
      }
    })
  }

  return positions
}

/**
 * Finished-harness layout: same wiring topology as auto-arrange, but sized to
 * each connector's actual drawing (circular rings, D-sub shells, etc.) so
 * wires can meet real pin positions.
 */
export function computeHarnessRenderLayout(connectors, pinLinks) {
  const n = connectors.length
  if (n === 0) {
    return { cells: [], totalWidth: RENDER_LAYOUT.MARGIN * 2, totalHeight: RENDER_LAYOUT.MARGIN * 2 }
  }

  const sizes = connectors.map(drawingBoxFor)
  const { adj, components, isolated } = collectWiringClusters(n, pinLinks)
  const positions = {}
  let yCursor = RENDER_LAYOUT.MARGIN

  components.forEach((compNodes) => {
    let hub = compNodes[0]
    compNodes.forEach((nid) => {
      if (adj[nid].size > adj[hub].size) hub = nid
    })

    const byLayer = layersFromHub(compNodes, adj, hub)
    const maxLayer = Math.max(0, ...Object.keys(byLayer).map(Number))
    const layerWidths = []
    for (let l = 0; l <= maxLayer; l++) {
      const nodes = byLayer[l] || []
      layerWidths[l] = nodes.reduce((w, nid) => Math.max(w, sizes[nid].width), 0)
    }

    let xCursor = RENDER_LAYOUT.MARGIN
    let compHeight = 0
    for (let l = 0; l <= maxLayer; l++) {
      const nodes = byLayer[l] || []
      let y = yCursor
      const layerW = layerWidths[l] || 0
      nodes.forEach((nid) => {
        positions[nid] = { x: xCursor, y }
        y += sizes[nid].height + RENDER_LAYOUT.GAP_Y
      })
      const colH = nodes.reduce((sum, nid) => sum + sizes[nid].height + RENDER_LAYOUT.GAP_Y, 0)
      if (colH > compHeight) compHeight = colH
      xCursor += layerW + RENDER_LAYOUT.GAP_X
    }

    yCursor += compHeight + RENDER_LAYOUT.CLUSTER_GAP
  })

  if (isolated.length) {
    let x = RENDER_LAYOUT.MARGIN
    let rowH = 0
    isolated.forEach((nid) => {
      positions[nid] = { x, y: yCursor }
      x += sizes[nid].width + RENDER_LAYOUT.GAP_X
      rowH = Math.max(rowH, sizes[nid].height)
    })
    yCursor += rowH + RENDER_LAYOUT.CLUSTER_GAP
  }

  const cells = connectors.map((connector, i) => {
    const size = sizes[i]
    const pos = positions[i] || { x: RENDER_LAYOUT.MARGIN, y: RENDER_LAYOUT.MARGIN }
    const originX = pos.x + RENDER_LAYOUT.PAD
    const originY = pos.y + RENDER_LAYOUT.PAD
    return {
      index: i,
      x: pos.x,
      y: pos.y,
      width: size.width,
      height: size.height,
      bounds: size.bounds,
      pinPositions: size.positions,
      pinR: size.pinR,
      originX,
      originY,
      connector,
    }
  })

  const maxRight = Math.max(RENDER_LAYOUT.MARGIN, ...cells.map((c) => c.x + c.width))
  const maxBottom = Math.max(RENDER_LAYOUT.MARGIN, ...cells.map((c) => c.y + c.height))
  return {
    cells,
    totalWidth: maxRight + RENDER_LAYOUT.MARGIN,
    totalHeight: maxBottom + RENDER_LAYOUT.MARGIN,
  }
}
