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

  const kw = Math.max(8, Math.min(14, shellR * 0.18))
  const kh = Math.max(7, Math.min(12, shellR * 0.14))
  const keywayRect = keyway
    ? {
        x: cx - kw / 2,
        y: cy - shellR,
        width: kw,
        height: kh,
      }
    : null

  return { positions, cx, cy, shellR, ringRadii: radii, keyway: keywayRect, rings }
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
  return cells.flat()
}

/**
 * Bounding box for the connector body.
 */
export function getConnectorBounds(connectorType) {
  if (connectorType.layout === 'circular' || connectorType.shape === 'circular') {
    const { cx, cy, shellR } = getCircularLayout(connectorType)
    const padding = 8
    return {
      x: cx - shellR - padding,
      y: cy - shellR - padding,
      width: 2 * shellR + padding * 2,
      height: 2 * shellR + padding * 2,
    }
  }

  const positions = getPinPositions(connectorType)
  if (positions.length === 0) return { x: 0, y: 0, width: 80, height: 60 }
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
