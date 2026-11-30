/**
 * Compute pin positions for SVG. All values in the same scale (e.g. pixels).
 *
 * Supported layouts:
 * - rows: [n] — single row
 * - rows: [a, b, ...] — N rows, optionally staggered (D-sub) or aligned (IDC/header)
 * - layout: 'triangle' — 3-pin power
 * - layout: 'circular' — pins in concentric rings (rings: [1, 6, 12] = center + inner + outer)
 *
 * numbering: 'row' (left-to-right, top-to-bottom) or 'column' (IDC-style: down then across)
 */

export const PIN_RADIUS = 6
export const WIRE_LENGTH = 36

export function pinSpacingFor(connectorType) {
  if (connectorType?.layout === 'circular' || connectorType?.shape === 'circular') {
    const rings = normalizeRings(connectorType)
    const maxOnRing = rings.length ? Math.max(...rings) : (connectorType?.totalPins ?? 1)
    if (maxOnRing > 24) return 16
    if (maxOnRing > 16) return 18
    if (maxOnRing > 10) return 20
    return 24
  }
  const rows = connectorType?.rows
  const maxCols = Array.isArray(rows) && rows.length ? Math.max(...rows) : (connectorType?.totalPins ?? 1)
  if (maxCols > 32) return 16
  if (maxCols > 20) return 18
  if (maxCols > 13) return 20
  return 24
}

export function pinRadiusFor(connectorType) {
  const spacing = pinSpacingFor(connectorType)
  // Circular inserts print the pin number inside the contact, so pins need room for two digits.
  if (connectorType?.layout === 'circular' || connectorType?.shape === 'circular') {
    return Math.min(9, Math.max(6.5, spacing / 2.4))
  }
  return Math.min(PIN_RADIUS, Math.max(3.5, spacing / 3.2))
}

export function normalizeRings(connectorType) {
  if (Array.isArray(connectorType?.rings) && connectorType.rings.length) {
    const rings = connectorType.rings
      .map((n) => Math.max(0, Math.round(Number(n))))
      .filter((n) => n > 0)
    if (rings.length) return rings
  }
  const n = connectorType?.totalPins || (connectorType?.rows?.[0] ?? 0)
  return n > 0 ? [n] : []
}

/**
 * Polar layout for circular connectors.
 * rings: [1, 6, 12] → center pin, inner hexagon, outer 12.
 * Numbering matches Lemo / Fisher pinouts: counter-clockwise from 12 o'clock
 * on the outermost ring (first outer pin under the keyway). Inner rings are
 * rotated half a step so they sit in the gaps (e.g. 11 o'clock, not 12).
 */
export function getCircularLayout(connectorType) {
  const rings = normalizeRings(connectorType)
  const pinSpacing = pinSpacingFor(connectorType)
  const pinR = pinRadiusFor(connectorType)
  const minGap = Math.max(pinSpacing, pinR * 2 + 8)
  const keyway = connectorType?.keyway !== false

  const radii = []
  rings.forEach((count, i) => {
    if (count === 1 && i === 0) {
      radii.push(0)
      return
    }
    const minRForCount = (count * minGap) / (2 * Math.PI)
    const prev = radii.length ? radii[radii.length - 1] : 0
    const fromPrev = prev + minGap * 1.2
    radii.push(Math.max(minRForCount, fromPrev, 22))
  })

  const outerPinR = radii.length ? Math.max(...radii, 20) : 28
  const shellR = outerPinR + pinR + (keyway ? 18 : 14)
  const cx = shellR + 8
  const cy = shellR + 8

  const positions = []
  let pinNum = 1
  rings.forEach((count, ringIndex) => {
    const r = radii[ringIndex] ?? 0
    if (count === 1 && r === 0) {
      positions.push({ pinNumber: pinNum++, x: cx, y: cy, row: ringIndex, ring: ringIndex })
      return
    }
    const step = (2 * Math.PI) / count
    const isOuter = ringIndex === rings.length - 1
    // Outer ring: first pin at 12 o'clock. Inner rings: half-step toward 11 o'clock.
    // ringStart === 'straddle' (e.g. Fischer 11 series 19-pin): every ring starts
    // half a step counter-clockwise of 12, so pins straddle the keyway.
    const straddle = connectorType?.ringStart === 'straddle'
    const start = -Math.PI / 2 - (isOuter && !straddle ? 0 : step / 2)
    for (let j = 0; j < count; j++) {
      const a = start - j * step
      positions.push({
        pinNumber: pinNum++,
        x: cx + r * Math.cos(a),
        y: cy + r * Math.sin(a),
        row: ringIndex,
        ring: ringIndex,
      })
    }
  })

  const keywayRect = keyway ? keywayFor(cx, cy, shellR) : null

  return { positions, cx, cy, shellR, ringRadii: radii, keyway: keywayRect, rings }
}

/** Rectangular keyway notch at 12 o'clock of a round insert of radius `r`. */
function keywayFor(cx, cy, r) {
  const kw = Math.max(8, Math.min(14, r * 0.18))
  const kh = Math.max(7, Math.min(12, r * 0.14))
  return { x: cx - kw / 2, y: cy - r, width: kw, height: kh }
}

/** Circular shell outline, with an optional rectangular keyway notch at 12 o'clock. */
export function circularShellPath({ cx, cy, shellR, keyway }) {
  if (!keyway) {
    return `M ${cx} ${cy - shellR} A ${shellR} ${shellR} 0 1 1 ${cx} ${cy + shellR} A ${shellR} ${shellR} 0 1 1 ${cx} ${cy - shellR} Z`
  }
  const leftX = keyway.x
  const rightX = keyway.x + keyway.width
  const half = (rightX - leftX) / 2
  const dy = Math.sqrt(Math.max(0, shellR * shellR - half * half))
  const iy = cy - dy
  const innerY = keyway.y + keyway.height
  return `M ${rightX} ${iy} A ${shellR} ${shellR} 0 1 1 ${leftX} ${iy} L ${leftX} ${innerY} L ${rightX} ${innerY} Z`
}

function shouldStagger(connectorType) {
  if (connectorType.stagger === true) return true
  if (connectorType.stagger === false) return false
  if (connectorType.layout === 'grid' || connectorType.layout === 'circular') return false
  return (connectorType.rows?.length ?? 0) > 1 && (connectorType.shape ?? 'dsub') === 'dsub'
}

function assignPinNumbers(cells, numbering) {
  if (numbering === 'column') {
    const cols = Math.max(0, ...cells.map((row) => row.length))
    let n = 1
    for (let col = 0; col < cols; col++) {
      for (let row = 0; row < cells.length; row++) {
        if (cells[row][col]) {
          cells[row][col].pinNumber = n++
        }
      }
    }
    return
  }
  let n = 1
  for (const row of cells) {
    for (const cell of row) {
      cell.pinNumber = n++
    }
  }
}

/** DC barrel plug seen face-on: centre contact inside a bore, outer metal sleeve, moulded body. */
const BARREL_FACE = { cx: 52, cy: 52, plasticR: 44, sleeveR: 34, sleeveInR: 18, boreR: 12.5, sleeveMidR: 26 }

function isBarrelPlug(t) {
  return t?.shape === 'jack35mm' && !!t.barrel && (t.totalPins ?? t.rows?.[0]) === 2
}

export function getPinPositions(connectorType) {
  const { rows, layout } = connectorType
  const pinSpacing = pinSpacingFor(connectorType)
  const rowGap = Math.max(22, pinSpacing + 4)
  const startX = 8
  const topY = 24
  const numbering = connectorType.numbering === 'column' ? 'column' : 'row'

  if (layout === 'triangle' && connectorType.totalPins === 3) {
    const cx = startX + pinSpacing
    const cy = topY + 20
    const r = 28
    const angles = [-90, 150, 30].map((deg) => (deg * Math.PI) / 180)
    return angles.map((a, i) => ({
      pinNumber: i + 1,
      x: cx + r * Math.cos(a),
      y: cy + r * Math.sin(a),
      row: 0,
    }))
  }

  if (layout === 'circular' || connectorType.shape === 'circular') {
    return getCircularLayout(connectorType).positions
  }

  if (isBarrelPlug(connectorType)) {
    const { cx, cy, sleeveMidR } = BARREL_FACE
    return [
      { pinNumber: 1, x: cx, y: cy, row: 0 },
      { pinNumber: 2, x: cx + sleeveMidR, y: cy, row: 0 },
    ]
  }

  const rowCounts = Array.isArray(rows) && rows.length ? rows : [connectorType.totalPins || 0]
  const stagger = shouldStagger(connectorType)
  const cells = []

  for (let r = 0; r < rowCounts.length; r++) {
    const count = rowCounts[r]
    const y = topY + r * rowGap
    const xOffset = stagger && r % 2 === 1 ? pinSpacing / 2 : 0
    const rowCells = []
    for (let i = 0; i < count; i++) {
      rowCells.push({
        pinNumber: 0,
        x: startX + xOffset + i * pinSpacing,
        y,
        row: r,
      })
    }
    cells.push(rowCells)
  }

  assignPinNumbers(cells, numbering)
  const flat = cells.flat()
  // Female / socket face: the mating view is the mirror image of the pin face.
  if (connectorType.mirrored && flat.length) {
    const xs = flat.map((p) => p.x)
    const sum = Math.min(...xs) + Math.max(...xs)
    return flat.map((p) => ({ ...p, x: sum - p.x }))
  }
  return flat
}

/**
 * Bounding box for the connector body.
 */
export function getConnectorBounds(connectorType) {
  const positions = getPinPositions(connectorType)
  if (positions.length === 0) return { x: 0, y: 0, width: 80, height: 60 }
  const body = getBodyGeometry(connectorType, positions)
  if (body) return body.bounds
  const padding = 20

  if (connectorType.layout === 'triangle' && positions.length === 3) {
    const cx = (positions[0].x + positions[1].x + positions[2].x) / 3
    const cy = (positions[0].y + positions[1].y + positions[2].y) / 3
    const rad = Math.max(...positions.map((p) => Math.hypot(p.x - cx, p.y - cy))) + 14
    return {
      x: cx - rad - padding,
      y: cy - rad - padding,
      width: 2 * rad + padding * 2,
      height: 2 * rad + padding * 2,
    }
  }

  const xs = positions.map((p) => p.x)
  const ys = positions.map((p) => p.y)
  return {
    x: Math.min(...xs) - padding,
    y: Math.min(...ys) - 14,
    width: Math.max(...xs) - Math.min(...xs) + padding * 2,
    height: Math.max(...ys) - Math.min(...ys) + padding + 10,
  }
}

/* ------------------------------------------------------------------------ */
/* Realistic connector bodies                                                */
/* Each body style returns absolute-coordinate geometry (same space as the   */
/* pin positions), its own bounds, and where each pin number label goes.     */
/* ------------------------------------------------------------------------ */

/** Which realistic body to draw for a connector type, or null for the generic shell. */
export function bodyStyleFor(t) {
  if (!t) return null
  if (t.shape === 'dsub') return 'dsub'
  if (t.shape === 'xtBullet') return 'xt'
  if (t.shape === 'circular' || t.layout === 'circular') return 'circular'
  if (t.shape === 'power3Triangle' || t.layout === 'triangle') return 'round3'
  if (t.shape === 'jack35mm') return isBarrelPlug(t) ? 'barrel' : 'trs'
  const id = String(t.id || '')
  if (/^JST_/.test(id)) return 'jst'
  if (/^MOLEX_/.test(id)) return 'molex'
  if (/^SERVO/.test(id)) return 'servo'
  if (/^TERM_BLOCK/.test(id)) return 'terminal'
  if (/^IDC_/.test(id)) return 'idc'
  if (/^HEADER_/.test(id)) return 'header'
  if (id === 'RJ45') return 'rj45'
  if (id === 'USB2') return 'usbA'
  return null
}

/** Closed polygon path with rounded corners (quadratic corner fillets). */
export function roundedPolyPath(pts, r) {
  const n = pts.length
  let d = ''
  for (let i = 0; i < n; i++) {
    const p = pts[i]
    const a = pts[(i - 1 + n) % n]
    const b = pts[(i + 1) % n]
    const da = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1
    const db = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1
    const ra = Math.min(r, da / 2)
    const rb = Math.min(r, db / 2)
    const s = [p[0] + ((a[0] - p[0]) * ra) / da, p[1] + ((a[1] - p[1]) * ra) / da]
    const e = [p[0] + ((b[0] - p[0]) * rb) / db, p[1] + ((b[1] - p[1]) * rb) / db]
    d += `${i === 0 ? 'M' : 'L'} ${s[0]} ${s[1]} Q ${p[0]} ${p[1]} ${e[0]} ${e[1]} `
  }
  return `${d}Z`
}

function pinExtents(positions) {
  const xs = positions.map((p) => p.x)
  const ys = positions.map((p) => p.y)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

function pinRows(positions) {
  const map = new Map()
  positions.forEach((p) => {
    const key = p.row ?? 0
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(p)
  })
  return [...map.keys()].sort((a, b) => a - b).map((k) => map.get(k).sort((a, b) => a.x - b.x))
}

function boundsOf(x0, y0, x1, y1) {
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

function dsubBody(t, positions) {
  const s = pinSpacingFor(t)
  const pr = pinRadiusFor(t)
  const rows = pinRows(positions)
  const top = rows[0]
  const bot = rows[rows.length - 1]
  const { minY, maxY } = pinExtents(positions)
  const mx = s * 0.8
  const yTop = minY - s * 0.65
  const yBot = maxY + s * 0.65
  const lt = top[0].x - mx
  const rt = top[top.length - 1].x + mx
  let lb = bot[0].x - mx
  let rb = bot[bot.length - 1].x + mx
  if (rows.length < 2 || Math.abs(lb - lt) < 1) {
    const slant = (yBot - yTop) * 0.18
    lb = lt + slant
    rb = rt - slant
  }
  const k = 5
  const fy0 = yTop - 11
  const fy1 = yBot + 11
  const fx0 = lt - 40
  const fx1 = rt + 40
  const cy = (yTop + yBot) / 2
  const labelTop = fy0 - 13
  const labelBot = fy1 + 13
  const labels = {}
  positions.forEach((p) => {
    if (p.row === top[0].row) {
      labels[p.pinNumber] = { x: p.x, y: labelTop, badge: true, leader: [p.x, p.y - pr - 2, p.x, labelTop + 7] }
    } else if (rows.length > 1 && p.row === bot[0].row) {
      labels[p.pinNumber] = { x: p.x, y: labelBot, badge: true, leader: [p.x, p.y + pr + 2, p.x, labelBot - 7] }
    } else {
      labels[p.pinNumber] = { inside: true }
    }
  })
  return {
    style: 'dsub',
    outer: roundedPolyPath([[lt, yTop], [rt, yTop], [rb, yBot], [lb, yBot]], 10),
    inner: roundedPolyPath([[lt + k, yTop + k], [rt - k, yTop + k], [rb - k * 0.8, yBot - k], [lb + k * 0.8, yBot - k]], 7),
    flange: { x: fx0, y: fy0, w: fx1 - fx0, h: fy1 - fy0 },
    screws: [{ cx: lt - 20, cy }, { cx: rt + 20, cy }],
    hexR: Math.min(11, (fy1 - fy0) / 2 - 4),
    labels,
    bounds: boundsOf(fx0 - 2, labelTop - 9, fx1 + 2, labelBot + 9),
  }
}

function housingBody(style, t, positions) {
  const s = pinSpacingFor(t)
  const rows = pinRows(positions)
  const twoRow = rows.length > 1
  const { minX, maxX, minY, maxY } = pinExtents(positions)
  const x0 = minX - s * 0.85
  const x1 = maxX + s * 0.85
  const y0 = style === 'terminal' ? minY - s * 1.75 : minY - s * 0.8
  const y1 = maxY + s * 0.8
  const cx = (x0 + x1) / 2
  const cavW = s * 0.8
  const cavH = s * 0.82
  const cavities = []
  rows.forEach((row, ri) => {
    row.forEach((p, ci) => {
      let chamfer = null
      if (style === 'molex' && ci % 2 === 0) chamfer = ri === 0 ? 'top' : 'bottom'
      cavities.push({ x: p.x - cavW / 2, y: p.y - cavH / 2, w: cavW, h: cavH, chamfer, slot: style === 'jst' })
    })
  })

  const body = { style, housing: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, cavities }
  let topExtra = 3
  let sideExtra = 3
  if (style === 'jst') {
    const lw = (x1 - x0) * 0.62
    body.latch = { x: cx - lw / 2, y: y0 + 2.5, w: lw, h: Math.max(4, s * 0.28) }
    const win = Math.max(3.5, s * 0.2)
    body.windows = [{ x: x0 + 3, y: y0 + 3, w: win, h: win }, { x: x1 - 3 - win, y: y0 + 3, w: win, h: win }]
  } else if (style === 'molex') {
    body.tab = { x: cx - 6, y: y0 - 7, w: 12, h: 7 }
    const eh = (y1 - y0) * 0.5
    body.ears = [{ x: x0 - 5, y: y0 + (y1 - y0) * 0.25, w: 5, h: eh }, { x: x1, y: y0 + (y1 - y0) * 0.25, w: 5, h: eh }]
    // PCB pegs only on dual-row parts; on single-row ones they would read as extra numbered legs.
    if (twoRow) body.pegs = [x0 + s * 0.45, x1 - s * 0.45].map((x) => ({ x, y0: y1, y1: y1 + 9 }))
    topExtra = 10
    sideExtra = 8
  } else if (style === 'servo') {
    const c = Math.min(7, (y1 - y0) * 0.3)
    body.outline = roundedPolyPath([[x0 + c, y0], [x1, y0], [x1, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c]], 2)
  } else if (style === 'terminal') {
    const sr = s * 0.34
    body.screws = rows[0].map((p) => ({ cx: p.x, cy: minY - s * 1.05, r: sr }))
  }

  const labels = {}
  let bottom = y1 + 3
  let topLabel = null
  if (twoRow) {
    topLabel = y0 - topExtra - 8
    const botLabel = y1 + (style === 'molex' ? 14 : 11)
    positions.forEach((p) => {
      labels[p.pinNumber] = p.row === rows[0][0].row ? { x: p.x, y: topLabel } : { x: p.x, y: botLabel }
    })
    bottom = botLabel + 8
  } else {
    const legEnd = y1 + (style === 'molex' ? 12 : 9)
    positions.forEach((p) => {
      labels[p.pinNumber] = { x: p.x, y: legEnd + 9, leg: [p.x, y1, p.x, legEnd] }
    })
    bottom = legEnd + 17
  }
  body.labels = labels
  body.bounds = boundsOf(x0 - sideExtra, (topLabel != null ? topLabel - 8 : y0 - topExtra), x1 + sideExtra, bottom)
  return body
}

function gridBody(style, t, positions) {
  const s = pinSpacingFor(t)
  const rows = pinRows(positions)
  const { minX, maxX, minY, maxY } = pinExtents(positions)
  const pad = style === 'idc' ? s * 0.95 : s * 0.5
  const x0 = minX - pad
  const x1 = maxX + pad
  const y0 = minY - pad
  const y1 = maxY + pad
  const body = { style, housing: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } }
  if (style === 'idc') {
    const wall = 5
    body.well = { x: x0 + wall, y: y0 + wall, w: x1 - x0 - wall * 2, h: y1 - y0 - wall * 2 }
    const nw = s * 1.8
    body.notch = { x: (x0 + x1) / 2 - nw / 2, y: y1 - wall, w: nw, h: wall }
  } else {
    const cols = rows[0].map((p) => p.x)
    body.dividers = cols.slice(1).map((x, i) => (x + cols[i]) / 2)
    body.posts = positions.map((p) => ({ x: p.x - s * 0.28, y: p.y - s * 0.28, w: s * 0.56, h: s * 0.56 }))
  }
  const labels = {}
  const topLabel = y0 - 9
  const botLabel = y1 + 11
  positions.forEach((p) => {
    if (p.row === rows[0][0].row) labels[p.pinNumber] = { x: p.x, y: topLabel }
    else if (p.row === rows[rows.length - 1][0].row) labels[p.pinNumber] = { x: p.x, y: botLabel }
    else labels[p.pinNumber] = { inside: true }
  })
  body.labels = labels
  body.bounds = boundsOf(x0 - 3, topLabel - 8, x1 + 3, botLabel + 8)
  return body
}

function jackBody(style, t, positions) {
  const s = pinSpacingFor(t)
  const pr = pinRadiusFor(t)
  const { minX, maxX, minY } = pinExtents(positions)
  const body = { style }
  let x0
  let x1
  let y0
  let y1
  if (style === 'rj45') {
    x0 = minX - s * 1.1
    x1 = maxX + s * 1.1
    y0 = minY - s * 0.9
    y1 = minY + s * 2.8
    const ox0 = x0 + 5
    const ox1 = x1 - 5
    const oy0 = y0 + 5
    const notchH = s * 0.7
    const oy1 = y1 - 5 - notchH
    const cx = (x0 + x1) / 2
    const nw = s * 2.4
    body.opening = roundedPolyPath([
      [ox0, oy0], [ox1, oy0], [ox1, oy1], [cx + nw / 2, oy1], [cx + nw / 2, oy1 + notchH],
      [cx - nw / 2, oy1 + notchH], [cx - nw / 2, oy1], [ox0, oy1],
    ], 2)
  } else {
    x0 = minX - s * 0.95
    x1 = maxX + s * 0.95
    y0 = minY - s * 1.0
    y1 = minY + s * 1.5
    body.tongue = { x: minX - s * 0.55, y: minY - s * 0.5, w: maxX - minX + s * 1.1, h: s * 0.95 }
    const ww = Math.max(6, s * 0.35)
    body.windows = [
      { x: x0 + (x1 - x0) * 0.22 - ww / 2, y: y0 + 4, w: ww, h: 4 },
      { x: x0 + (x1 - x0) * 0.78 - ww / 2, y: y0 + 4, w: ww, h: 4 },
    ]
  }
  body.housing = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
  const labels = {}
  positions.forEach((p) => { labels[p.pinNumber] = { x: p.x, y: p.y + pr + 10 } })
  body.labels = labels
  body.bounds = boundsOf(x0 - 3, y0 - 3, x1 + 3, y1 + 3)
  return body
}

function xtBody(t, positions) {
  const s = pinSpacingFor(t)
  const { minX, maxX, minY, maxY } = pinExtents(positions)
  const scale = t.id === 'XT90' ? 1.25 : t.id === 'XT30' ? 0.85 : 1
  const padX = s * 0.95 * scale
  const padY = s * 0.75 * scale
  const x0 = minX - padX
  const x1 = maxX + padX
  const y0 = minY - padY
  const y1 = maxY + padY
  const c = (y1 - y0) * 0.38
  // Chamfered end marks the negative contact (pin 2, right); square end is positive.
  const outline = roundedPolyPath([[x0, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0, y1]], 3)
  const labels = {}
  positions.forEach((p) => { labels[p.pinNumber] = { x: p.x, y: y1 + 11 } })
  return {
    style: 'xt',
    outline,
    inset: roundedPolyPath([[x0 + 4, y0 + 4], [x1 - c - 2, y0 + 4], [x1 - 4, y0 + c + 1], [x1 - 4, y1 - c - 1], [x1 - c - 2, y1 - 4], [x0 + 4, y1 - 4]], 2),
    bulletR: s * 0.36 * scale,
    labels,
    bounds: boundsOf(x0 - 3, y0 - 3, x1 + 3, y1 + 20),
  }
}

/** Sawtooth knurl outline around a round shell. */
function knurlPath(cx, cy, rOuter, depth, pitch = 5) {
  const n = Math.max(24, Math.round((2 * Math.PI * rOuter) / pitch))
  const pts = []
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n
    const r = i % 2 ? rOuter - depth : rOuter
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`)
  }
  return `M ${pts.join(' L ')} Z`
}

/**
 * Round connector face (Lemo / Fischer style): knurled outer shell, smooth
 * metal collar, insulator insert with its keyway, red alignment dot over the key.
 */
function roundFaceBody(style, cx, cy, insertR, keyway, labels) {
  const collarR = insertR + 5
  const knurlR = insertR + 12
  return {
    style,
    cx,
    cy,
    collarR,
    knurl: knurlPath(cx, cy, knurlR, 2.6),
    insert: circularShellPath({ cx, cy, shellR: insertR, keyway }),
    dot: keyway ? { cx, cy: cy - insertR - 2.5, r: 2.2 } : null,
    labels,
    bounds: boundsOf(cx - knurlR - 3, cy - knurlR - 3, cx + knurlR + 3, cy + knurlR + 3),
  }
}

function circularBody(t) {
  const { cx, cy, shellR, keyway } = getCircularLayout(t)
  return roundFaceBody('circular', cx, cy, shellR, keyway, null)
}

/** Small round power connector: pins on a triangle inside a keyed round shell. */
function round3Body(t, positions) {
  const cx = positions.reduce((a, p) => a + p.x, 0) / positions.length
  const cy = positions.reduce((a, p) => a + p.y, 0) / positions.length
  const reach = Math.max(...positions.map((p) => Math.hypot(p.x - cx, p.y - cy)))
  const insertR = reach + pinRadiusFor(t) + 14
  const labels = Object.fromEntries(positions.map((p) => [p.pinNumber, { inside: true }]))
  return roundFaceBody('round3', cx, cy, insertR, keywayFor(cx, cy, insertR), labels)
}

function barrelBody(positions) {
  const f = BARREL_FACE
  const labels = Object.fromEntries(positions.map((p) => [p.pinNumber, { inside: true }]))
  return {
    style: 'barrel',
    ...f,
    labels,
    bounds: boundsOf(f.cx - f.plasticR - 3, f.cy - f.plasticR - 3, f.cx + f.plasticR + 3, f.cy + f.plasticR + 3),
  }
}

/**
 * 3.5 mm TRS / TRRS plug seen side-on: tip on the left (pin 1), insulator bands
 * between contacts, sleeve, collar, moulded handle, strain relief and cable.
 */
function trsBody(t, positions) {
  const s = pinSpacingFor(t)
  const sorted = [...positions].sort((a, b) => a.x - b.x)
  const { minX, maxX } = pinExtents(positions)
  const cy = sorted[0].y
  const half = 10
  const y0 = cy - half
  const y1 = cy + half
  const tipX = minX - s * 0.75
  const sleeveEnd = maxX + s * 0.85
  const nose = 10
  const shaft = `M ${sleeveEnd} ${y0} L ${tipX + nose} ${y0} Q ${tipX} ${y0} ${tipX} ${cy} Q ${tipX} ${y1} ${tipX + nose} ${y1} L ${sleeveEnd} ${y1} Z`
  const bands = sorted.slice(1).map((p, i) => (sorted[i].x + p.x) / 2)
  const collar = { x: sleeveEnd, y: cy - 13, w: 4, h: 26 }
  const hx0 = sleeveEnd + 4
  const hx1 = hx0 + 46
  const handle = { x: hx0, y: cy - 15, w: hx1 - hx0, h: 30 }
  const grips = [0.3, 0.42, 0.54, 0.66].map((k) => hx0 + (hx1 - hx0) * k)
  const reliefEnd = hx1 + 16
  const relief = `M ${hx1} ${cy - 11} L ${reliefEnd} ${cy - 6} L ${reliefEnd} ${cy + 6} L ${hx1} ${cy + 11} Z`
  const cable = { x: reliefEnd, y: cy - 4.5, w: 12, h: 9 }
  const labelY = y1 + 11
  const labels = Object.fromEntries(positions.map((p) => [p.pinNumber, { x: p.x, y: labelY }]))
  return {
    style: 'trs',
    shaft,
    bands: bands.map((x) => ({ x: x - 2.5, y: y0 + 0.75, w: 5, h: half * 2 - 1.5 })),
    collar,
    handle,
    grips,
    relief,
    cable,
    labels,
    bounds: boundsOf(tipX - 3, handle.y - 3, cable.x + cable.w + 3, labelY + 9),
  }
}

/** Body geometry for a connector type (or null when it uses the generic shell). */
export function getBodyGeometry(t, positions = getPinPositions(t)) {
  const style = bodyStyleFor(t)
  if (!style || !positions.length) return null
  if (style === 'dsub') return dsubBody(t, positions)
  if (style === 'xt') return xtBody(t, positions)
  if (style === 'jst' || style === 'molex' || style === 'servo' || style === 'terminal') return housingBody(style, t, positions)
  if (style === 'idc' || style === 'header') return gridBody(style, t, positions)
  if (style === 'rj45' || style === 'usbA') return jackBody(style, t, positions)
  if (style === 'circular') return circularBody(t)
  if (style === 'round3') return round3Body(t, positions)
  if (style === 'barrel') return barrelBody(positions)
  if (style === 'trs') return trsBody(t, positions)
  return null
}
