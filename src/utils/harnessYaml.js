/**
 * Harness YAML subset for LoomCraft assemblies.
 * Parse ⇄ canvas (connectors, pin labels, pin-to-pin links, optional cables).
 */
import { load, CORE_SCHEMA } from 'js-yaml'
import { CONNECTOR_TYPES } from '../connectors/config'
import { mergeConnectorTypes, getCustomConnectors } from '../connectors/registry'

const DSUB_BY_PINS = { 9: 'DB9', 15: 'DA15', 25: 'DB25', 37: 'DC37', 50: 'DD50' }
const ARROW_RE = /^(<)?(=){1,2}(>)?$|^(<)?(-){1,2}(>)?$/

export const HARNESS_YAML_HINT =
  'connectors / cables / connections · ⌘/Ctrl+Enter applies'

export const EXAMPLE_YAML = `connectors:
  X1:
    type: D-Sub
    subtype: female
    pinlabels: [GND, VCC, D+, D-]
  X2:
    type: D-Sub
    subtype: female
    pinlabels: [GND, VCC, D+, D-]
connections:
  -
    - X1: [1-4]
    - X2: [1-4]
`

function fold(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function isPlainIdent(name) {
  return /^[A-Za-z_][A-Za-z0-9_-]*$/.test(name)
}

function quoteYaml(value) {
  if (value == null) return '""'
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  const s = String(value)
  if (s === '') return '""'
  if (/^(true|false|null|yes|no|on|off)$/i.test(s)) return JSON.stringify(s)
  if (/[:#{}[\],&*!|>'"%@`]/.test(s) || /^\s|\s$/.test(s) || /^-/.test(s)) return JSON.stringify(s)
  if (!/^[A-Za-z0-9_./+-][A-Za-z0-9 _./+-]*$/.test(s)) return JSON.stringify(s)
  return s
}

function quoteKey(name) {
  return isPlainIdent(name) ? name : JSON.stringify(String(name))
}

function coerceLabel(value) {
  if (value == null) return ''
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  return String(value)
}

function asList(value) {
  if (value == null) return []
  if (Array.isArray(value)) return value
  return [value]
}

function expandPinToken(token) {
  if (token == null || token === '') return []
  if (typeof token === 'number' && Number.isFinite(token)) return [token]
  const s = String(token).trim()
  if (s === 's' || s === 'S') return [{ shield: true }]
  const range = s.match(/^(\d+)\s*-\s*(\d+)$/)
  if (range) {
    const a = Number(range[1])
    const b = Number(range[2])
    const step = a <= b ? 1 : -1
    const out = []
    for (let i = a; step > 0 ? i <= b : i >= b; i += step) out.push(i)
    return out
  }
  if (/^\d+$/.test(s)) return [Number(s)]
  return [{ label: s }]
}

function expandPinSpec(spec) {
  if (spec == null || spec === '') return null
  const out = []
  for (const item of asList(spec)) {
    out.push(...expandPinToken(item))
  }
  return out
}

function resolvePinRefs(tokens, connector, warnings, where) {
  if (!tokens) return null
  const labels = connector.pinLabels || []
  const resolved = []
  for (const tok of tokens) {
    if (tok && tok.shield) {
      warnings.push(`${where}: shield (s) is ignored — LoomCraft has no cable shield object.`)
      continue
    }
    if (tok && tok.label) {
      const matches = []
      labels.forEach((lab, i) => {
        if (lab === tok.label) matches.push(i + 1)
      })
      if (matches.length === 1) {
        resolved.push(matches[0])
      } else if (matches.length > 1) {
        warnings.push(`${where}: pin label "${tok.label}" is not unique on ${connector.designator}.`)
      } else {
        warnings.push(`${where}: unknown pin "${tok.label}" on ${connector.designator}.`)
      }
      continue
    }
    if (typeof tok === 'number') resolved.push(tok)
  }
  return resolved
}

function catalogList(customConnectors) {
  return Object.values(mergeConnectorTypes(customConnectors))
}

/**
 * Map a YAML `type` string + pin count onto a catalog key, existing custom
 * type, or a new custom grid/circular type.
 */
export function resolveConnectorType(typeStr, pincount, customConnectors = getCustomConnectors()) {
  const types = catalogList(customConnectors)
  const pins = Number.isFinite(pincount) && pincount >= 1 ? Math.round(pincount) : null
  const folded = typeStr ? fold(typeStr) : ''

  const pinMismatch = (hit) => ({
    typeId: null,
    createCustom: customParams(typeStr || hit.name, pins, folded),
    warning: `"${typeStr || hit.id}" is ${hit.totalPins}-pin in the catalog; using a custom ${pins}-pin type instead of mutating it.`,
  })

  const accept = (hit) => {
    if (pins && hit.totalPins !== pins) return pinMismatch(hit)
    return { typeId: hit.id, pincount: hit.totalPins }
  }

  if (folded) {
    const byId = types.find((t) => fold(t.id) === folded)
    if (byId) return accept(byId)
    const byName = types.find((t) => fold(t.name) === folded)
    if (byName) return accept(byName)
  }

  const family = matchFamily(folded, pins, types)
  if (family) return family

  if (folded) {
    const scored = types.map((t) => {
      const fid = fold(t.id)
      const fname = fold(t.name)
      let score = 0
      if (fid === folded || fname === folded) score = 100
      else if (folded.length >= 3 && (fname.includes(folded) || folded.includes(fid))) score = 40
      if (pins && t.totalPins === pins) score += 8
      return { t, score }
    }).filter((x) => x.score >= 40)
    scored.sort((a, b) => b.score - a.score)
    if (scored.length === 1 || (scored[0] && scored[0].score >= scored[1]?.score + 8)) {
      return accept(scored[0].t)
    }
  }

  const existingCustom = (customConnectors || []).find((c) => (
    (typeStr && fold(c.name) === folded && (!pins || c.totalPins === pins))
    || (typeStr && fold(c.id) === folded)
  ))
  if (existingCustom && (!pins || existingCustom.totalPins === pins)) {
    return { typeId: existingCustom.id, pincount: existingCustom.totalPins }
  }

  const n = pins || 4
  const params = customParams(typeStr, n, folded)
  const warning = typeStr
    ? `Unknown type "${typeStr}" — using a custom ${n}-pin ${params.presetId === 'circular' ? 'circular' : 'grid'}.`
    : `No type given — using a custom ${n}-pin grid.`
  return { typeId: null, createCustom: params, warning, pincount: n }
}

function customParams(typeStr, pins, folded) {
  const n = pins || 4
  let presetId = 'grid'
  if (folded.includes('circular') || folded.includes('milspec') || folded.includes('milcirc')) presetId = 'circular'
  else if (n <= 8) presetId = 'single'
  else if (folded.includes('dsub')) presetId = n > 15 ? 'dsub3' : 'dsub2'
  return {
    name: (typeStr && String(typeStr).trim()) || `${n}-pin custom`,
    totalPins: n,
    presetId,
  }
}

function matchFamily(folded, pins, types) {
  const check = (id) => {
    const hit = types.find((t) => t.id === id) || CONNECTOR_TYPES[id]
    if (!hit) return null
    if (pins && hit.totalPins !== pins) {
      return {
        typeId: null,
        createCustom: customParams(hit.name, pins, folded),
        warning: `"${hit.name}" is ${hit.totalPins}-pin; using a custom ${pins}-pin type.`,
        pincount: pins,
      }
    }
    return { typeId: hit.id, pincount: hit.totalPins }
  }

  if (folded === 'de9' || folded === 'db9' || folded === 'db9de9' || folded === 'dsub9') return check('DB9')
  if (folded === 'da15' || folded === 'db15' || folded === 'dsub15') return check('DA15')
  if (folded === 'hd15' || folded === 'vga' || folded === 'hd15vga') return check('HD15')
  if (folded === 'db25' || folded === 'dsub25') return check('DB25')
  if (folded === 'dc37' || folded === 'db37' || folded === 'dsub37') return check('DC37')
  if (folded === 'dd50' || folded === 'db50' || folded === 'dsub50') return check('DD50')
  if (folded === 'rs232' || folded === 'rs2329pin') return check('RS232')
  if (folded === 'usb' || folded === 'usb2' || folded === 'usb20') return check('USB2')
  if (folded === 'rj45' || folded === 'ethernet') return check('RJ45')
  if (folded === 'xt30') return check('XT30')
  if (folded === 'xt60') return check('XT60')

  if (folded === 'dsub' || folded === 'dsubminiature' || folded === 'subd' || folded === 'dsubconnector') {
    if (pins && DSUB_BY_PINS[pins]) return check(DSUB_BY_PINS[pins])
    if (!pins) {
      return { typeId: 'DB9', pincount: 9, warning: 'D-Sub with no pin count — using DE-9 (DB9).' }
    }
    return {
      typeId: null,
      createCustom: customParams('D-Sub', pins, folded),
      warning: `No ${pins}-pin D-Sub in the catalog — using a custom type.`,
      pincount: pins,
    }
  }

  if (folded.includes('circular')) {
    const n = pins || 6
    return {
      typeId: null,
      createCustom: { name: 'Circular', totalPins: n, presetId: 'circular' },
      warning: `Circular layout — using a custom ${n}-pin circular type.`,
      pincount: n,
    }
  }

  const familyId = (prefix) => {
    if (!pins) return null
    const id = `${prefix}${pins}`
    return types.find((t) => t.id === id) ? check(id) : null
  }

  if (folded.includes('idc') || folded.includes('ribbon')) return familyId('IDC_') || null
  if (folded.includes('jstgh') || (folded.includes('jst') && folded.includes('gh'))) return familyId('JST_GH_')
  if (folded.includes('jstph') || (folded.includes('jst') && folded.includes('ph'))) return familyId('JST_PH_')
  if (folded.includes('jstxh') || (folded.includes('jst') && folded.includes('xh'))) return familyId('JST_XH_')
  if (folded.includes('microfit') || (folded.includes('molex') && folded.includes('micro'))) {
    return familyId('MOLEX_MICROFIT_')
  }
  if (folded.includes('header') || folded.includes('pinheader')) {
    if (pins && pins % 2 === 0) {
      const cols = pins / 2
      const id = `HEADER_2X${cols}`
      if (types.find((t) => t.id === id)) return check(id)
    }
  }
  return null
}

function parseConnectorEntry(designator, raw, customConnectors, warnings) {
  const spec = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const pinlabelsRaw = spec.pinlabels
  let pinLabels = []
  if (Array.isArray(pinlabelsRaw)) {
    pinLabels = pinlabelsRaw.map(coerceLabel)
  } else if (pinlabelsRaw && typeof pinlabelsRaw === 'object') {
    const keys = Object.keys(pinlabelsRaw).map(Number).filter((n) => n >= 1).sort((a, b) => a - b)
    const max = keys.length ? keys[keys.length - 1] : 0
    pinLabels = Array.from({ length: max }, (_, i) => coerceLabel(pinlabelsRaw[i + 1] ?? pinlabelsRaw[String(i + 1)] ?? ''))
  }

  const pincountRaw = Number.parseInt(spec.pincount, 10)
  let pincount = Number.isFinite(pincountRaw) && pincountRaw >= 1 ? pincountRaw : null
  if (!pincount && pinLabels.length) pincount = pinLabels.length

  const typeStr = spec.type != null ? String(spec.type).trim() : ''
  const resolved = resolveConnectorType(typeStr, pincount, customConnectors)
  if (resolved.warning) warnings.push(`${designator}: ${resolved.warning}`)

  const finalCount = resolved.createCustom?.totalPins
    || resolved.pincount
    || pincount
    || pinLabels.length
    || 4

  if (pinLabels.length > finalCount) {
    warnings.push(`${designator}: extra pinlabels beyond ${finalCount} were dropped.`)
    pinLabels = pinLabels.slice(0, finalCount)
  }
  while (pinLabels.length < finalCount) pinLabels.push('')

  const subtype = spec.subtype != null ? String(spec.subtype).trim() : (spec.gender != null ? String(spec.gender).trim() : '')

  return {
    designator: String(designator),
    typeId: resolved.typeId,
    createCustom: resolved.createCustom || null,
    subtype,
    pincount: finalCount,
    pinLabels,
    typeStr,
  }
}

function classifyConnectionItem(item, connectorMap, cableMap) {
  if (item == null) return null
  if (typeof item === 'string') {
    const s = item.trim()
    if (ARROW_RE.test(s) || s === '--' || s === '==' || s === '<-->' || s === '<==>') {
      return { kind: 'arrow', value: s }
    }
    if (connectorMap[s]) return { kind: 'connector', name: s, pins: null }
    if (cableMap[s]) return { kind: 'cable', name: s, wires: null }
    return { kind: 'unknown', raw: s }
  }
  if (typeof item === 'object' && !Array.isArray(item)) {
    const keys = Object.keys(item)
    if (!keys.length) return null
    const name = keys[0]
    const spec = item[name]
    if (cableMap[name]) return { kind: 'cable', name, wires: expandPinSpec(spec) }
    return { kind: 'connector', name, pins: expandPinSpec(spec) }
  }
  return { kind: 'unknown', raw: item }
}

function zipLinks(left, right, links, warnings, where) {
  const n = Math.min(left.pins.length, right.pins.length)
  if (left.pins.length !== right.pins.length) {
    warnings.push(`${where}: pin lists differ in length (${left.pins.length} vs ${right.pins.length}); linking the first ${n}.`)
  }
  for (let i = 0; i < n; i++) {
    if (left.name === right.name && left.pins[i] === right.pins[i]) continue
    links.push({ from: left.name, fromPin: left.pins[i], to: right.name, toPin: right.pins[i] })
  }
}

function parseConnections(rawList, connectorMap, cableMap, warnings) {
  const links = []
  if (!Array.isArray(rawList)) {
    if (rawList != null) warnings.push('connections: expected a list of connection sets.')
    return links
  }
  rawList.forEach((set, setIndex) => {
    const items = Array.isArray(set) ? set : [set]
    const classified = items.map((it) => classifyConnectionItem(it, connectorMap, cableMap)).filter(Boolean)
    const connectors = []
    classified.forEach((c) => {
      if (c.kind === 'connector') {
        const conn = connectorMap[c.name]
        if (!conn) {
          warnings.push(`connections[${setIndex}]: unknown connector ${c.name}.`)
          return
        }
        let pins = resolvePinRefs(c.pins, conn, warnings, `connections[${setIndex}] ${c.name}`)
        if (!pins) pins = conn.pincount === 1 ? [1] : null
        connectors.push({ name: c.name, pins, pincount: conn.pincount })
      } else if (c.kind === 'unknown') {
        warnings.push(`connections[${setIndex}]: ignored ${JSON.stringify(c.raw)}.`)
      }
    })
    if (connectors.length < 2) return
    for (let i = 0; i < connectors.length - 1; i++) {
      const a = connectors[i]
      const b = connectors[i + 1]
      const len = a.pins?.length || b.pins?.length || Math.min(a.pincount, b.pincount)
      const aPins = a.pins || Array.from({ length: len }, (_, n) => n + 1)
      const bPins = b.pins || Array.from({ length: len }, (_, n) => n + 1)
      zipLinks({ name: a.name, pins: aPins }, { name: b.name, pins: bPins }, links, warnings, `connections[${setIndex}]`)
    }
  })
  return links
}

function slimCable(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const cable = {}
  ;['gauge', 'length', 'wirecount', 'colors', 'color_code', 'shield', 'type', 'notes', 'category', 'wirelabels'].forEach((k) => {
    if (raw[k] != null) cable[k] = raw[k]
  })
  return cable
}

/**
 * @returns {{ ok: boolean, error?: string, warnings: string[], draft?: object }}
 */
export function parseHarnessYaml(text, { customConnectors } = {}) {
  const warnings = []
  const trimmed = String(text ?? '').trim()
  if (!trimmed) {
    return { ok: false, error: 'Empty document — add a connectors: map to apply.', warnings }
  }
  let doc
  try {
    doc = load(trimmed, { schema: CORE_SCHEMA })
  } catch (err) {
    return { ok: false, error: err?.message || 'Invalid YAML', warnings }
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return { ok: false, error: 'YAML root must be a mapping with connectors:, cables:, connections:.', warnings }
  }

  const customs = customConnectors ?? getCustomConnectors()
  const rawConnectors = doc.connectors
  if (!rawConnectors || typeof rawConnectors !== 'object' || Array.isArray(rawConnectors)) {
    return { ok: false, error: 'Need a connectors: map (e.g. X1: { pincount: 4 }).', warnings }
  }

  const connectors = []
  const seen = new Set()
  Object.entries(rawConnectors).forEach(([key, value]) => {
    const designator = String(key).trim()
    if (!designator) return
    if (seen.has(designator)) {
      warnings.push(`Duplicate connector "${designator}" ignored.`)
      return
    }
    seen.add(designator)
    connectors.push(parseConnectorEntry(designator, value, customs, warnings))
  })

  if (!connectors.length) {
    return { ok: false, error: 'connectors: is empty.', warnings }
  }

  const connectorMap = Object.fromEntries(connectors.map((c) => [c.designator, c]))
  const rawCables = doc.cables && typeof doc.cables === 'object' && !Array.isArray(doc.cables) ? doc.cables : {}
  const cables = {}
  Object.entries(rawCables).forEach(([name, spec]) => {
    cables[name] = slimCable(spec)
  })

  const links = parseConnections(doc.connections, connectorMap, cables, warnings)

  let assemblyName
  if (doc.metadata && typeof doc.metadata === 'object' && typeof doc.metadata.name === 'string') {
    assemblyName = doc.metadata.name
  }

  return {
    ok: true,
    warnings,
    draft: { connectors, cables, links, assemblyName },
  }
}

function uniqueDesignators(names) {
  const used = new Set()
  return names.map((raw, i) => {
    let base = String(raw || '').trim().replace(/\s+/g, '_') || `C${i + 1}`
    if (!/^[A-Za-z_]/.test(base)) base = `C_${base}`
    let name = base
    let n = 2
    while (used.has(name)) name = `${base}_${n++}`
    used.add(name)
    return name
  })
}

function compactPinList(pins) {
  if (!pins.length) return '[]'
  let isRange = true
  for (let i = 1; i < pins.length; i++) {
    if (pins[i] !== pins[i - 1] + 1) { isRange = false; break }
  }
  if (isRange && pins.length > 2) return `[${pins[0]}-${pins[pins.length - 1]}]`
  return `[${pins.join(', ')}]`
}

function groupPinLinks(pinLinks, designators) {
  const seen = new Set()
  const groups = new Map()
  Object.entries(pinLinks || {}).forEach(([key, value]) => {
    if (typeof key !== 'string' || typeof value !== 'string') return
    const canon = [key, value].sort().join('|')
    if (seen.has(canon)) return
    seen.add(canon)
    const [ci, pn] = key.split(':').map(Number)
    const [cj, pn2] = value.split(':').map(Number)
    if (!Number.isFinite(ci) || !Number.isFinite(cj)) return
    const a = ci <= cj ? { ci, pn } : { ci: cj, pn: pn2 }
    const b = ci <= cj ? { ci: cj, pn: pn2 } : { ci, pn }
    const gk = `${a.ci}->${b.ci}`
    if (!groups.has(gk)) groups.set(gk, { from: a.ci, to: b.ci, fromPins: [], toPins: [] })
    const g = groups.get(gk)
    g.fromPins.push(a.pn)
    g.toPins.push(b.pn)
  })
  return [...groups.values()].map((g) => ({
    ...g,
    fromName: designators[g.from],
    toName: designators[g.to],
  }))
}

/**
 * Snapshot: { assemblyName, connectors: [{ designator, typeName, subtype, pincount, pinLabels[] }], pinLinks, cables }
 */
export function serializeHarnessYaml(snapshot) {
  const connectors = snapshot?.connectors || []
  const designators = uniqueDesignators(connectors.map((c, i) => c.designator || `C${i + 1}`))
  const lines = []
  lines.push('# LoomCraft assembly YAML')
  lines.push('# connectors, optional cables, connections. ⌘/Ctrl+Enter applies.')
  lines.push('')
  if (snapshot?.assemblyName) {
    lines.push('metadata:')
    lines.push(`  name: ${quoteYaml(snapshot.assemblyName)}`)
    lines.push('')
  }
  lines.push('connectors:')
  connectors.forEach((c, i) => {
    const name = designators[i]
    lines.push(`  ${quoteKey(name)}:`)
    if (c.typeName) lines.push(`    type: ${quoteYaml(c.typeName)}`)
    if (c.subtype) lines.push(`    subtype: ${quoteYaml(c.subtype)}`)
    const count = c.pincount || c.pinLabels?.length || 0
    if (count) lines.push(`    pincount: ${count}`)
    const labels = Array.isArray(c.pinLabels) ? c.pinLabels.slice(0, count || c.pinLabels.length) : []
    if (labels.length) {
      lines.push(`    pinlabels: [${labels.map((l) => quoteYaml(l ?? '')).join(', ')}]`)
    }
  })
  lines.push('')

  const cables = snapshot?.cables && typeof snapshot.cables === 'object' ? snapshot.cables : {}
  const cableNames = Object.keys(cables)
  if (cableNames.length) {
    lines.push('cables:')
    cableNames.forEach((id) => {
      const cab = cables[id] || {}
      lines.push(`  ${quoteKey(id)}:`)
      Object.entries(cab).forEach(([k, v]) => {
        if (v == null || v === '') return
        if (Array.isArray(v)) lines.push(`    ${k}: [${v.map((x) => quoteYaml(x)).join(', ')}]`)
        else lines.push(`    ${k}: ${quoteYaml(v)}`)
      })
    })
    lines.push('')
  }

  const groups = groupPinLinks(snapshot?.pinLinks, designators)
  lines.push('connections:')
  if (!groups.length) {
    lines.push('  []')
  } else {
    groups.forEach((g) => {
      lines.push('  -')
      lines.push(`    - ${quoteKey(g.fromName)}: ${compactPinList(g.fromPins)}`)
      lines.push(`    - ${quoteKey(g.toName)}: ${compactPinList(g.toPins)}`)
    })
  }
  lines.push('')
  return lines.join('\n')
}

/** Locate a connector block in YAML for highlighting the selected canvas card. */
export function findConnectorBlock(text, designator) {
  if (!text || !designator) return null
  const lines = text.split('\n')
  let inConnectors = false
  let startLine = -1
  let startOffset = 0
  let offset = 0
  const keyRe = new RegExp(`^  (${escapeRe(designator)}|${escapeRe(JSON.stringify(designator))}):\\s*(?:#.*)?$`)

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const nextOffset = offset + line.length + 1
    if (/^connectors:\s*(?:#.*)?$/.test(line)) {
      inConnectors = true
      offset = nextOffset
      continue
    }
    if (inConnectors && line.length && !line.startsWith(' ') && !line.startsWith('#') && !line.startsWith('\t')) {
      if (startLine >= 0) return { startOffset, endOffset: offset, startLine }
      inConnectors = false
    }
    if (inConnectors) {
      if (keyRe.test(line) || line.startsWith(`  ${designator}:`)) {
        if (startLine >= 0) return { startOffset, endOffset: offset, startLine }
        startLine = i
        startOffset = offset
      } else if (startLine >= 0 && /^  \S/.test(line)) {
        return { startOffset, endOffset: offset, startLine }
      }
    }
    offset = nextOffset
  }
  if (startLine >= 0) return { startOffset, endOffset: text.length, startLine }
  return null
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function harnessFingerprint(draftOrSnapshot) {
  const connectors = draftOrSnapshot?.connectors || []
  const links = draftOrSnapshot?.links
    || groupPinLinks(draftOrSnapshot?.pinLinks, connectors.map((c) => c.designator)).flatMap((g) => (
      g.fromPins.map((pn, i) => `${g.fromName}:${pn}->${g.toName}:${g.toPins[i]}`)
    ))
  return JSON.stringify({
    name: draftOrSnapshot?.assemblyName ?? '',
    connectors: connectors.map((c) => ({
      d: c.designator,
      t: c.typeId || c.typeName,
      s: c.subtype || '',
      p: c.pincount,
      l: c.pinLabels,
    })),
    links,
    cables: draftOrSnapshot?.cables || {},
  })
}
