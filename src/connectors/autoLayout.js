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

export function cardHeightFor(connector) {
  const pins = connector?.totalPins ?? 0
  return LAYOUT.HEADER_H + LAYOUT.PAD_Y * 2 + Math.max(pins, 1) * LAYOUT.ROW_H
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
 * Arrange connectors by wiring topology: connected clusters are laid out as
 * hub-and-spoke chains (hub = most-linked connector in the cluster, spokes
 * fan out left-to-right by hop distance), and connectors with no links at
 * all are shelved together in one row underneath.
 */
export function computeAutoLayout(connectors, pinLinks) {
  const n = connectors.length
  if (n === 0) return {}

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

  const positions = {}
  let yCursor = LAYOUT.MARGIN

  components.forEach((compNodes) => {
    let hub = compNodes[0]
    compNodes.forEach((nid) => {
      if (adj[nid].size > adj[hub].size) hub = nid
    })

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
