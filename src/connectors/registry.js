/**
 * Connector type registry: built-in types plus user-defined custom connectors.
 * Custom types live in the shared localStorage blob and are mirrored in a
 * module-level cache so lookups stay current even before React re-renders.
 */
import { CONNECTOR_TYPES, CONNECTOR_GROUPS } from './config'

const STORAGE_KEY = 'connector-pin-tool'

export const MIN_PINS = 1
export const MAX_PINS = 256
export const MIN_ROWS = 1
export const MAX_ROWS = 16
export const MIN_COLS = 1
export const MAX_COLS = 64
export const MAX_RINGS = 8
export const MAX_PINS_PER_RING = 64

export const SHELL_SHAPES = [
  { id: 'singleRow', label: 'Rectangle' },
  { id: 'dsub', label: 'D-Sub' },
  { id: 'circular', label: 'Circular' },
]

export const CIRCULAR_PRESETS = [
  { id: 'single', label: 'Single ring', rings: null, keyway: true },
  { id: 'lemo7', label: 'Lemo 7 (1+6)', rings: [1, 6], keyway: true },
  { id: 'lemo10', label: 'Lemo 10 (1+9)', rings: [1, 9], keyway: true },
  { id: 'lemo19', label: 'Lemo / Fisher 19 (1+6+12)', rings: [1, 6, 12], keyway: true },
]

export const LAYOUT_PRESETS = [
  { id: 'single', label: 'Single row', rowCount: 1, stagger: false, shape: 'singleRow', layout: 'grid', numbering: 'row' },
  { id: 'dsub2', label: 'D-Sub (2-row staggered)', rowCount: 2, stagger: true, shape: 'dsub', layout: 'dsub', numbering: 'row' },
  { id: 'dsub3', label: 'D-Sub (3-row staggered)', rowCount: 3, stagger: true, shape: 'dsub', layout: 'dsub', numbering: 'row' },
  { id: 'idc', label: 'IDC / ribbon (2-row)', rowCount: 2, stagger: false, shape: 'singleRow', layout: 'grid', numbering: 'column' },
  { id: 'header2', label: 'Pin header (2-row)', rowCount: 2, stagger: false, shape: 'singleRow', layout: 'grid', numbering: 'column', polarized: true },
  { id: 'grid', label: 'Grid (choose rows × cols)', rowCount: null, stagger: false, shape: 'singleRow', layout: 'grid', numbering: 'row' },
  { id: 'circular', label: 'Circular (single ring)', rowCount: 1, stagger: false, shape: 'circular', layout: 'circular', numbering: 'row', keyway: true },
  { id: 'lemo7', label: 'Lemo 7 (1+6)', rowCount: 1, stagger: false, shape: 'circular', layout: 'circular', numbering: 'row', rings: [1, 6], keyway: true },
  { id: 'lemo10', label: 'Lemo 10 (1+9)', rowCount: 1, stagger: false, shape: 'circular', layout: 'circular', numbering: 'row', rings: [1, 9], keyway: true },
  { id: 'lemo19', label: 'Lemo / Fisher 19 (1+6+12)', rowCount: 1, stagger: false, shape: 'circular', layout: 'circular', numbering: 'row', rings: [1, 6, 12], keyway: true },
]

export function pinLabels(n) {
  return Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, `Pin ${i + 1}`]))
}

export function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export function normalizeRingsInput(rings, totalPinsFallback) {
  if (Array.isArray(rings) && rings.length) {
    const next = rings
      .map((n) => clampInt(n, 1, MAX_PINS_PER_RING, 0))
      .filter((n) => n > 0)
      .slice(0, MAX_RINGS)
    if (next.length) return next
  }
  const n = clampInt(totalPinsFallback, MIN_PINS, MAX_PINS, 0)
  return n > 0 ? [n] : [1]
}

/**
 * Spread `totalPins` across `rowCount` rows. When `stagger` is set (D-sub),
 * leftover pins go to even-indexed rows first so 50/3 → [17, 16, 17].
 */
export function distributePinCounts(totalPins, rowCount, stagger) {
  const rows = clampInt(rowCount, MIN_ROWS, MAX_ROWS, 1)
  const pins = clampInt(totalPins, MIN_PINS, MAX_PINS, 1)
  const base = Math.floor(pins / rows)
  let remainder = pins % rows
  const counts = Array(rows).fill(base)
  if (stagger && rows >= 2) {
    const order = []
    for (let i = 0; i < rows; i += 2) order.push(i)
    for (let i = 1; i < rows; i += 2) order.push(i)
    for (const i of order) {
      if (remainder <= 0) break
      counts[i]++
      remainder--
    }
  } else {
    for (let i = 0; remainder > 0; i++, remainder--) counts[i]++
  }
  return counts
}

/** Fit `totalPins` into a rowCount × colCount grid. */
export function rowsFromGrid(totalPins, rowCount, colCount, stagger) {
  const rowsN = clampInt(rowCount, MIN_ROWS, MAX_ROWS, 1)
  const colsN = clampInt(colCount, MIN_COLS, MAX_COLS, 1)
  const capacity = rowsN * colsN
  const pins = clampInt(totalPins, MIN_PINS, Math.min(MAX_PINS, capacity), capacity)
  if (stagger) {
    return distributePinCounts(pins, rowsN, true).map((c) => Math.min(c, colsN))
  }
  const counts = []
  let remaining = pins
  for (let r = 0; r < rowsN; r++) {
    const n = Math.min(colsN, remaining)
    counts.push(n)
    remaining -= n
  }
  return counts
}

export function mergeConnectorTypes(customList) {
  const types = { ...CONNECTOR_TYPES }
  if (Array.isArray(customList)) {
    for (const c of customList) {
      if (c?.id) types[c.id] = c
    }
  }
  return types
}

export function mergeConnectorGroups(customList) {
  const groups = CONNECTOR_GROUPS.map((g) => ({ ...g, ids: [...g.ids] }))
  const customIds = (Array.isArray(customList) ? customList : []).filter((c) => c?.id).map((c) => c.id)
  groups.push({ label: 'Custom', ids: customIds })
  return groups
}

function loadStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

export function normalizeCustomConnector(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : null
  if (!id) return null
  const layout = typeof raw.layout === 'string' ? raw.layout : 'grid'
  const shape = typeof raw.shape === 'string'
    ? raw.shape
    : (layout === 'circular' ? 'circular' : layout === 'dsub' ? 'dsub' : 'singleRow')
  const stagger = !!raw.stagger
  const numbering = raw.numbering === 'column' ? 'column' : 'row'
  const isCircular = layout === 'circular' || shape === 'circular'

  let totalPins
  let rows
  let rings
  let keyway
  let colCount

  if (isCircular) {
    rings = normalizeRingsInput(raw.rings, raw.totalPins)
    totalPins = rings.reduce((a, b) => a + b, 0)
    if (!totalPins) return null
    rows = [totalPins]
    keyway = raw.keyway !== false
  } else {
    const rowCount = Array.isArray(raw.rows) && raw.rows.length ? raw.rows.length : 1
    colCount = clampInt(
      raw.colCount ?? (Array.isArray(raw.rows) && raw.rows.length ? Math.max(...raw.rows) : raw.totalPins),
      MIN_COLS,
      MAX_COLS,
      1,
    )
    const capacity = rowCount * colCount
    totalPins = clampInt(raw.totalPins, MIN_PINS, Math.min(MAX_PINS, Math.max(capacity, 1)), 0)
    if (!totalPins) return null
    if (totalPins > capacity) totalPins = capacity
    if (Array.isArray(raw.rows) && raw.rows.length && raw.rows.every((n) => Number.isFinite(Number(n)) && Number(n) >= 0)) {
      rows = raw.rows.map((n) => Math.max(0, Math.round(Number(n))))
      const sum = rows.reduce((a, b) => a + b, 0)
      if (sum !== totalPins || rows.some((n) => n > colCount)) {
        rows = rowsFromGrid(totalPins, rows.length || 1, colCount, stagger)
      }
    } else {
      rows = rowsFromGrid(totalPins, rowCount, colCount, stagger)
    }
  }

  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : `${totalPins}-pin custom`
  return {
    id,
    name,
    shape: isCircular ? 'circular' : shape,
    layout: isCircular ? 'circular' : layout,
    stagger: isCircular ? false : stagger,
    numbering,
    polarized: !!raw.polarized,
    barrel: !!raw.barrel,
    rows,
    totalPins,
    colCount: isCircular ? undefined : colCount,
    rings: isCircular ? rings : undefined,
    keyway: isCircular ? keyway : undefined,
    defaultLabels: raw.defaultLabels && typeof raw.defaultLabels === 'object' ? raw.defaultLabels : pinLabels(totalPins),
    custom: true,
    presetId: typeof raw.presetId === 'string' ? raw.presetId : undefined,
  }
}

export function loadCustomConnectors() {
  const data = loadStorage()
  const list = Array.isArray(data.customConnectors) ? data.customConnectors : []
  return list.map(normalizeCustomConnector).filter(Boolean)
}

export function persistCustomConnectors(list) {
  try {
    const data = loadStorage()
    data.customConnectors = list
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    return null
  } catch (err) {
    return err instanceof Error ? err : new Error('Failed to save custom connectors')
  }
}

let customCache = []
try {
  customCache = loadCustomConnectors()
} catch {
  customCache = []
}

export function getCustomConnectors() {
  return customCache
}

export function setCustomConnectorsCache(list) {
  customCache = Array.isArray(list) ? list.map(normalizeCustomConnector).filter(Boolean) : []
  return customCache
}

export function getConnectorTypes() {
  return mergeConnectorTypes(customCache)
}

export const UNASSIGNED_COLOR = '#6c757d'

/**
 * Default state for one pin: label plus any per-pin wire spec the type ships with
 * (`defaultPins[n]` → color, stripe, colorName, gauge).
 */
export function getPinDefault(connector, pinNumber) {
  const label = connector?.defaultLabels?.[pinNumber] ?? `Pin ${pinNumber}`
  const spec = connector?.defaultPins?.[pinNumber]
  const base = { label, color: UNASSIGNED_COLOR, presetId: 'unassigned' }
  return spec ? { ...base, ...spec, presetId: '' } : base
}

/**
 * Merge a stored pin over its type default. Pins saved before a type gained wire
 * specs (still grey/unassigned, no gauge or stripe) pick up the default colour code,
 * and a generic "Pin N" label gives way to the type's named label.
 */
export function mergeStoredPin(def, stored) {
  if (!stored || typeof stored !== 'object') return def
  const merged = { ...def, ...stored }
  const untouchedWire =
    (stored.color == null || stored.color === UNASSIGNED_COLOR) &&
    (!stored.presetId || stored.presetId === 'unassigned') &&
    !stored.stripe &&
    !stored.gauge
  if (untouchedWire && def.color !== UNASSIGNED_COLOR) {
    merged.color = def.color
    merged.presetId = def.presetId
    if (def.stripe) merged.stripe = def.stripe
    if (def.gauge) merged.gauge = def.gauge
    if (def.colorName) merged.colorName = def.colorName
  }
  if (typeof stored.label === 'string' && /^Pin \d+$/.test(stored.label.trim()) && def.label !== stored.label) {
    merged.label = def.label
  }
  return merged
}

export function getConnectorType(id) {
  if (!id) return null
  return CONNECTOR_TYPES[id] ?? customCache.find((c) => c.id === id) ?? null
}

export function getConnectorGroups() {
  return mergeConnectorGroups(customCache)
}

export function buildCustomConnector({
  name,
  totalPins,
  presetId = 'grid',
  rowCount,
  colCount,
  stagger,
  numbering,
  shape,
  layout,
  polarized,
  rings,
  keyway,
  id,
} = {}) {
  const preset = LAYOUT_PRESETS.find((p) => p.id === presetId) ?? LAYOUT_PRESETS.find((p) => p.id === 'grid')
  const resolvedLayout = layout ?? preset.layout
  const resolvedShape = shape ?? preset.shape
  const isCircular = resolvedLayout === 'circular' || resolvedShape === 'circular'
  const resolvedStagger = isCircular ? false : (stagger != null ? !!stagger : !!preset.stagger)
  const resolvedNumbering = numbering ?? preset.numbering ?? 'row'
  const resolvedKeyway = keyway != null ? !!keyway : preset.keyway !== false

  let pins
  let rows
  let resolvedRings
  let resolvedCols

  if (isCircular) {
    resolvedRings = normalizeRingsInput(rings ?? preset.rings, totalPins)
    pins = resolvedRings.reduce((a, b) => a + b, 0)
    rows = [pins]
  } else {
    const rowsN = clampInt(rowCount ?? preset.rowCount ?? 2, MIN_ROWS, MAX_ROWS, 2)
    resolvedCols = clampInt(
      colCount ?? Math.max(1, Math.ceil(clampInt(totalPins, MIN_PINS, MAX_PINS, rowsN) / rowsN)),
      MIN_COLS,
      MAX_COLS,
      1,
    )
    const capacity = rowsN * resolvedCols
    pins = clampInt(totalPins, MIN_PINS, Math.min(MAX_PINS, capacity), capacity)
    rows = rowsFromGrid(pins, rowsN, resolvedCols, resolvedStagger)
  }

  const trimmed = typeof name === 'string' ? name.trim() : ''
  return normalizeCustomConnector({
    id: id || `custom-${crypto.randomUUID?.() ?? Date.now().toString(36)}`,
    name: trimmed || `${pins}-pin custom`,
    shape: isCircular ? 'circular' : resolvedShape,
    layout: isCircular ? 'circular' : resolvedLayout,
    stagger: resolvedStagger,
    numbering: resolvedNumbering,
    polarized: polarized != null ? !!polarized : !!preset.polarized,
    rows,
    colCount: resolvedCols,
    rings: resolvedRings,
    keyway: isCircular ? resolvedKeyway : undefined,
    totalPins: pins,
    defaultLabels: pinLabels(pins),
    custom: true,
    presetId: preset.id,
  })
}

export function inferCircularPresetId(rings) {
  if (!Array.isArray(rings) || !rings.length) return 'single'
  const key = rings.join(',')
  if (key === '1,6,12') return 'lemo19'
  if (key === '1,9') return 'lemo10'
  if (key === '1,6') return 'lemo7'
  if (rings.length === 1) return 'single'
  return 'custom'
}

export function inferPresetId(connector) {
  if (!connector) return 'grid'
  if (connector.presetId && LAYOUT_PRESETS.some((p) => p.id === connector.presetId)) return connector.presetId
  if (connector.layout === 'circular' || connector.shape === 'circular') {
    const circ = inferCircularPresetId(connector.rings)
    return circ === 'single' || circ === 'custom' ? 'circular' : circ
  }
  const rowCount = connector.rows?.length ?? 1
  if (rowCount === 1 && connector.layout !== 'circular') return 'single'
  if (connector.shape === 'dsub' && rowCount === 2) return 'dsub2'
  if (connector.shape === 'dsub' && rowCount === 3) return 'dsub3'
  if (connector.numbering === 'column' && rowCount === 2 && connector.polarized) return 'header2'
  if (connector.numbering === 'column' && rowCount === 2) return 'idc'
  return 'grid'
}
