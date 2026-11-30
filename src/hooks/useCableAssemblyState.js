import { useState, useEffect, useCallback, useMemo } from 'react'
import { useConnectorState } from './useConnectorState'
import { DB25_HYP_SEED_CONFIG } from '../connectors/config'
import { getConnectorType, getCustomConnectors, getPinDefault, mergeStoredPin } from '../connectors/registry'
import { computeAutoLayout, computeGroupedLayout } from '../connectors/autoLayout'

const CABLE_STORAGE_KEY = 'connector-cable-assembly'
const STORAGE_KEY = 'connector-pin-tool'
const PERSIST_DEBOUNCE_MS = 200

function loadMainStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

function loadSavedConfigs() {
  const data = loadMainStorage()
  return Array.isArray(data.savedConfigs) ? data.savedConfigs : []
}

function persistSavedConfigs(configs) {
  try {
    const data = loadMainStorage()
    data.savedConfigs = configs
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    return null
  } catch (err) {
    return err instanceof Error ? err : new Error('Storage write failed')
  }
}

let db25HypSeeded = false
function seedDb25HypConfigIfNeeded() {
  if (db25HypSeeded) return
  db25HypSeeded = true
  const configs = loadSavedConfigs()
  if (configs.some((c) => c.id === DB25_HYP_SEED_CONFIG.id || c.name === DB25_HYP_SEED_CONFIG.name)) return
  configs.unshift(DB25_HYP_SEED_CONFIG)
  persistSavedConfigs(configs)
}

function loadCableState() {
  try {
    const raw = localStorage.getItem(CABLE_STORAGE_KEY)
    if (!raw) return {}
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

function saveCableState(state) {
  try {
    localStorage.setItem(CABLE_STORAGE_KEY, JSON.stringify(state))
    return null
  } catch (err) {
    return err instanceof Error ? err : new Error('Storage write failed')
  }
}

function getDefaultPinOverrides(connector) {
  return Object.fromEntries(
    Array.from({ length: connector.totalPins }, (_, i) => {
      const pinNumber = i + 1
      return [pinNumber, getPinDefault(connector, pinNumber)]
    })
  )
}

/**
 * Migrate legacy A:/B: pinLinks (and stray non-string values) to the canonical
 * "ci:pn" -> "cj:pn2" string-pair format.
 */
function migratePinLinks(links) {
  if (!links || typeof links !== 'object') return {}
  const next = {}
  Object.entries(links).forEach(([key, value]) => {
    const k = key.replace(/^A:/, '0:').replace(/^B:/, '1:')
    if (typeof value === 'number') {
      const targetSide = key.startsWith('A:') ? '1' : key.startsWith('B:') ? '0' : null
      if (targetSide == null) return
      const targetKey = `${targetSide}:${value}`
      next[k] = targetKey
      next[targetKey] = k
    } else if (typeof value === 'string' && value.includes(':')) {
      next[k] = value
      next[value] = k
    }
  })
  return next
}

function sanitizePositions(obj) {
  if (!obj || typeof obj !== 'object') return {}
  const next = {}
  Object.entries(obj).forEach(([key, val]) => {
    const idx = Number(key)
    if (!Number.isFinite(idx) || idx < 0) return
    if (!val || typeof val !== 'object') return
    const x = Number(val.x)
    const y = Number(val.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    next[String(idx)] = { x, y }
  })
  return next
}

function sanitizeInstanceName(value) {
  return typeof value === 'string' ? value : ''
}

function sanitizeGroupId(value, validIds) {
  if (typeof value !== 'string' || !value) return null
  if (validIds && !validIds.has(value)) return null
  return value
}

function sanitizeAssemblyGroups(arr) {
  if (!Array.isArray(arr)) return []
  const seen = new Set()
  const next = []
  arr.forEach((g) => {
    if (!g || typeof g !== 'object') return
    const id = typeof g.id === 'string' && g.id.trim() ? g.id.trim() : null
    if (!id || seen.has(id)) return
    seen.add(id)
    const name = typeof g.name === 'string' && g.name.trim() ? g.name.trim() : 'Group'
    next.push({ id, name })
  })
  return next
}

function sanitizeSubtype(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function sanitizeHarnessCables(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {}
  const next = {}
  Object.entries(obj).forEach(([key, val]) => {
    if (!key || !val || typeof val !== 'object' || Array.isArray(val)) return
    const cable = {}
    ;['gauge', 'length', 'wirecount', 'colors', 'color_code', 'shield', 'type', 'notes', 'category', 'wirelabels'].forEach((k) => {
      if (val[k] != null) cable[k] = val[k]
    })
    next[key] = cable
  })
  return next
}

function emptyExtraConnector() {
  return { connectorTypeId: 'DB9', pinOverrides: {}, instanceName: '', groupId: null, gender: '' }
}

function sanitizeCableConnectors(arr, validGroupIds) {
  if (!Array.isArray(arr)) return null
  return arr.map((c) => ({
    connectorTypeId: c?.connectorTypeId && getConnectorType(c.connectorTypeId) ? c.connectorTypeId : 'DB9',
    pinOverrides: c?.pinOverrides && typeof c.pinOverrides === 'object' ? c.pinOverrides : {},
    instanceName: sanitizeInstanceName(c?.instanceName),
    groupId: sanitizeGroupId(c?.groupId, validGroupIds),
    gender: sanitizeSubtype(c?.gender ?? c?.subtype),
  }))
}

/**
 * Drop any links that reference an out-of-bounds connector index, an unknown
 * connector type, or a pin number outside the connector's range. Also drops
 * self-links and asymmetric pairs.
 */
function sanitizeLinks(links, baseConnectorTypeId, cableConnectors) {
  if (!links || typeof links !== 'object') return {}
  const totals = []
  const baseConn = baseConnectorTypeId ? getConnectorType(baseConnectorTypeId) : null
  totals.push(baseConn?.totalPins ?? 0)
  for (const c of cableConnectors) {
    const conn = c?.connectorTypeId ? getConnectorType(c.connectorTypeId) : null
    totals.push(conn?.totalPins ?? 0)
  }
  const isValid = (ci, pn) => Number.isFinite(ci) && ci >= 0 && ci < totals.length && pn >= 1 && pn <= totals[ci]

  const next = {}
  Object.entries(links).forEach(([k, v]) => {
    if (typeof k !== 'string' || typeof v !== 'string' || !v.includes(':')) return
    const [ci, pn] = k.split(':').map(Number)
    const [cj, pn2] = v.split(':').map(Number)
    if (!isValid(ci, pn) || !isValid(cj, pn2)) return
    if (ci === cj && pn === pn2) return
    next[k] = v
  })
  // Ensure bidirectional consistency: every link points back to itself.
  Object.entries({ ...next }).forEach(([k, v]) => {
    if (next[v] !== k) next[v] = k
  })
  return next
}

/**
 * Extends useConnectorState to support cable assembly mode: N connectors
 * with pin-to-pin links for point-to-point cable assemblies.
 */
export function useCableAssemblyState() {
  seedDb25HypConfigIfNeeded()
  const base = useConnectorState()
  // Destructure stable callback identities so we don't put the whole `base`
  // object (a fresh reference each render) into other useCallback deps.
  const {
    setConnectorTypeId,
    applyConnectorConfig,
    refreshSavedConfigs,
    connector: baseConnector,
    saveAsConfig: baseSaveAsConfig,
    loadConfig: baseLoadConfig,
    exportToFile: baseExportToFile,
    importFromFile: baseImportFromFile,
    getPinState: baseGetPinState,
    updatePin: baseUpdatePin,
    resetPin: baseResetPin,
    resetAllPins: baseResetAllPins,
    storageError: baseStorageError,
    clearStorageError,
    customConnectors,
    addCustomConnector,
    updateCustomConnector: baseUpdateCustomConnector,
    deleteCustomConnector: baseDeleteCustomConnector,
    connectorTypeId: baseConnectorTypeId,
  } = base

  const [cableConnectors, setCableConnectors] = useState(() => {
    const saved = loadCableState()
    const groups = sanitizeAssemblyGroups(saved.assemblyGroups)
    const validIds = new Set(groups.map((g) => g.id))
    const sanitized = sanitizeCableConnectors(saved.connectors, validIds)
    if (sanitized) return sanitized.length ? sanitized : [emptyExtraConnector()]
    if (saved.connectorTypeIdB && getConnectorType(saved.connectorTypeIdB)) {
      const overrides = saved.connectorB?.[saved.connectorTypeIdB]?.pinOverrides
      return [{
        connectorTypeId: saved.connectorTypeIdB,
        pinOverrides: overrides && typeof overrides === 'object' ? overrides : {},
        instanceName: '',
        groupId: null,
        gender: '',
      }]
    }
    return [emptyExtraConnector()]
  })

  const [pinLinks, setPinLinks] = useState(() => {
    const saved = loadCableState()
    const links = saved.pinLinks && typeof saved.pinLinks === 'object' ? saved.pinLinks : {}
    const migrated = migratePinLinks(links)
    const main = loadMainStorage()
    const baseTypeId = main.lastConnector && getConnectorType(main.lastConnector) ? main.lastConnector : 'DB25'
    const cableArr = sanitizeCableConnectors(saved.connectors, new Set(sanitizeAssemblyGroups(saved.assemblyGroups).map((g) => g.id))) ?? []
    return sanitizeLinks(migrated, baseTypeId, cableArr)
  })

  const [selectedCablePin, setSelectedCablePin] = useState(null)
  const [cableStorageError, setCableStorageError] = useState(null)
  const [assemblyName, setAssemblyName] = useState(() => {
    const saved = loadCableState()
    return typeof saved.assemblyName === 'string' ? saved.assemblyName : ''
  })
  const [baseInstanceName, setBaseInstanceName] = useState(() => {
    const saved = loadCableState()
    return sanitizeInstanceName(saved.baseInstanceName)
  })
  const [baseGroupId, setBaseGroupId] = useState(() => {
    const saved = loadCableState()
    const groups = sanitizeAssemblyGroups(saved.assemblyGroups)
    return sanitizeGroupId(saved.baseGroupId, new Set(groups.map((g) => g.id)))
  })
  const [assemblyGroups, setAssemblyGroups] = useState(() => {
    const saved = loadCableState()
    return sanitizeAssemblyGroups(saved.assemblyGroups)
  })
  const [baseGender, setBaseGender] = useState(() => {
    const saved = loadCableState()
    return sanitizeSubtype(saved.baseGender)
  })
  const [harnessCables, setHarnessCables] = useState(() => {
    const saved = loadCableState()
    return sanitizeHarnessCables(saved.harnessCables)
  })
  const [positions, setPositions] = useState(() => {
    const saved = loadCableState()
    return sanitizePositions(saved.positions)
  })
  const [assemblyClipboard, setAssemblyClipboard] = useState([])

  // Memoize derived list of resolved connector types for consumers.
  const cableConnectorTypes = useMemo(
    () => cableConnectors.map((c) => getConnectorType(c.connectorTypeId) ?? null),
    [cableConnectors, customConnectors]
  )

  const getConnector = useCallback(
    (index) => {
      if (index === 0) return baseConnector
      const c = cableConnectors[index - 1]
      return c ? getConnectorType(c.connectorTypeId) ?? null : null
    },
    [baseConnector, cableConnectors, customConnectors]
  )

  const getPinStateAt = useCallback(
    (connectorIndex, pinNumber) => {
      if (connectorIndex === 0) return baseGetPinState(pinNumber)
      const c = cableConnectors[connectorIndex - 1]
      if (!c) return { label: `Pin ${pinNumber}`, color: '#6c757d', presetId: 'unassigned' }
      const def = getPinDefault(getConnectorType(c.connectorTypeId), pinNumber)
      const override = c.pinOverrides[pinNumber]
      return override ? mergeStoredPin(def, override) : def
    },
    [baseGetPinState, cableConnectors, customConnectors]
  )

  const updatePinAt = useCallback(
    (connectorIndex, pinNumber, updates) => {
      if (connectorIndex === 0) return baseUpdatePin(pinNumber, updates)
      setCableConnectors((prev) => {
        const idx = connectorIndex - 1
        const target = prev[idx]
        if (!target) return prev
        const next = [...prev]
        next[idx] = {
          ...target,
          pinOverrides: {
            ...target.pinOverrides,
            [pinNumber]: {
              ...mergeStoredPin(getPinDefault(getConnectorType(target.connectorTypeId), pinNumber), target.pinOverrides[pinNumber]),
              ...updates,
            },
          },
        }
        return next
      })
    },
    [baseUpdatePin]
  )

  const setConnectorTypeAt = useCallback(
    (connectorIndex, connectorTypeId) => {
      if (connectorIndex === 0) return setConnectorTypeId(connectorTypeId)
      setCableConnectors((prev) => {
        const idx = connectorIndex - 1
        if (!prev[idx]) return prev
        const next = [...prev]
        const target = prev[idx]
        const conn = getConnectorType(connectorTypeId)
        const baseDefaults = conn ? getDefaultPinOverrides(conn) : {}
        next[idx] = {
          connectorTypeId,
          pinOverrides: baseDefaults,
          instanceName: target.instanceName ?? '',
          groupId: target.groupId ?? null,
          gender: target.gender ?? '',
        }
        return next
      })
      // When the type changes, drop any links targeting now-invalid pin numbers.
      setPinLinks((prev) => pruneLinksForConnector(prev, connectorIndex, getConnectorType(connectorTypeId)))
    },
    [setConnectorTypeId]
  )

  const deleteCustomConnector = useCallback((id) => {
    const db9 = getConnectorType('DB9')
    setCableConnectors((prev) => {
      const next = prev.map((c) =>
        c.connectorTypeId === id
          ? { connectorTypeId: 'DB9', pinOverrides: db9 ? getDefaultPinOverrides(db9) : {}, instanceName: c.instanceName ?? '', groupId: c.groupId ?? null, gender: c.gender ?? '' }
          : c
      )
      setPinLinks((links) => sanitizeLinks(links, baseConnectorTypeId === id ? 'DB25' : baseConnectorTypeId, next))
      return next
    })
    baseDeleteCustomConnector(id)
  }, [baseDeleteCustomConnector, baseConnectorTypeId])

  const updateCustomConnector = useCallback((id, params) => {
    const updated = baseUpdateCustomConnector(id, params)
    if (!updated) return null
    setPinLinks((prev) => {
      let next = prev
      if (baseConnectorTypeId === id) next = pruneLinksForConnector(next, 0, updated)
      cableConnectors.forEach((c, i) => {
        if (c.connectorTypeId === id) next = pruneLinksForConnector(next, i + 1, updated)
      })
      return next
    })
    return updated
  }, [baseUpdateCustomConnector, baseConnectorTypeId, cableConnectors])

  const addConnector = useCallback((connectorTypeId = 'DB9', extras = {}) => {
    const resolvedId = getConnectorType(connectorTypeId) ? connectorTypeId : 'DB9'
    const groupId = extras?.groupId && assemblyGroups.some((g) => g.id === extras.groupId) ? extras.groupId : null
    const instanceName = sanitizeInstanceName(extras?.instanceName)
    const pinOverrides = extras?.pinOverrides && typeof extras.pinOverrides === 'object' ? { ...extras.pinOverrides } : {}
    setCableConnectors((prev) => [...prev, {
      connectorTypeId: resolvedId,
      pinOverrides,
      instanceName,
      groupId,
      gender: sanitizeSubtype(extras?.gender ?? extras?.subtype),
    }])
  }, [assemblyGroups])

  const setConnectorName = useCallback((connectorIndex, name) => {
    const trimmed = sanitizeInstanceName(name)
    if (connectorIndex === 0) {
      setBaseInstanceName(trimmed)
      return
    }
    setCableConnectors((prev) => {
      const idx = connectorIndex - 1
      if (!prev[idx]) return prev
      const next = [...prev]
      next[idx] = { ...next[idx], instanceName: trimmed }
      return next
    })
  }, [])

  const setConnectorGender = useCallback((connectorIndex, gender) => {
    const trimmed = sanitizeSubtype(gender)
    if (connectorIndex === 0) {
      setBaseGender(trimmed)
      return
    }
    setCableConnectors((prev) => {
      const idx = connectorIndex - 1
      if (!prev[idx]) return prev
      const next = [...prev]
      next[idx] = { ...next[idx], gender: trimmed }
      return next
    })
  }, [])

  const setConnectorGroup = useCallback((connectorIndex, groupId) => {
    const resolved = groupId && assemblyGroups.some((g) => g.id === groupId) ? groupId : null
    if (connectorIndex === 0) {
      setBaseGroupId(resolved)
      return
    }
    setCableConnectors((prev) => {
      const idx = connectorIndex - 1
      if (!prev[idx]) return prev
      const next = [...prev]
      next[idx] = { ...next[idx], groupId: resolved }
      return next
    })
  }, [assemblyGroups])

  /** Assign many connectors to a group id (or null to ungroup). Skips existence
   *  checks so callers can pass a group created in the same tick. */
  const assignConnectorsToGroup = useCallback((indices, groupId) => {
    const resolved = groupId || null
    const set = new Set((indices || []).filter((i) => Number.isFinite(i)))
    if (!set.size) return
    if (set.has(0)) setBaseGroupId(resolved)
    setCableConnectors((prev) => prev.map((c, i) => (
      set.has(i + 1) ? { ...c, groupId: resolved } : c
    )))
  }, [])

  const addAssemblyGroup = useCallback((name) => {
    const trimmed = typeof name === 'string' && name.trim() ? name.trim() : 'New group'
    const id = `grp-${crypto.randomUUID?.() ?? Date.now().toString(36)}`
    const group = { id, name: trimmed }
    setAssemblyGroups((prev) => [...prev, group])
    return group
  }, [])

  const renameAssemblyGroup = useCallback((id, name) => {
    const trimmed = typeof name === 'string' && name.trim() ? name.trim() : 'Group'
    setAssemblyGroups((prev) => prev.map((g) => (g.id === id ? { ...g, name: trimmed } : g)))
  }, [])

  const deleteAssemblyGroup = useCallback((id) => {
    setAssemblyGroups((prev) => prev.filter((g) => g.id !== id))
    setBaseGroupId((prev) => (prev === id ? null : prev))
    setCableConnectors((prev) => prev.map((c) => (c.groupId === id ? { ...c, groupId: null } : c)))
  }, [])

  const removeConnector = useCallback((connectorIndex) => {
    if (connectorIndex === 0) return
    setCableConnectors((prev) => {
      if (prev.length <= 1) return prev
      return prev.filter((_, i) => i !== connectorIndex - 1)
    })
    setPinLinks((prev) => removeAndShiftLinks(prev, connectorIndex))
    setPositions((prev) => removeAndShiftPositions(prev, connectorIndex))
    setSelectedCablePin(null)
  }, [])

  const removeConnectors = useCallback((indices) => {
    const extraCount = cableConnectors.length
    const drop = new Set(
      [...new Set(indices || [])].filter((i) => i > 0 && i <= extraCount)
    )
    if (extraCount - drop.size < 1) drop.delete(1)
    if (!drop.size) return
    const removed = [...drop].sort((a, b) => b - a)
    setCableConnectors((prev) => {
      const extraDrop = new Set(removed.map((i) => i - 1))
      const next = prev.filter((_, i) => !extraDrop.has(i))
      return next.length >= 1 ? next : prev
    })
    setPinLinks((prev) => {
      let next = prev
      removed.forEach((idx) => {
        next = removeAndShiftLinks(next, idx)
      })
      return next
    })
    setPositions((prev) => {
      let next = prev
      removed.forEach((idx) => {
        next = removeAndShiftPositions(next, idx)
      })
      return next
    })
    setSelectedCablePin(null)
  }, [cableConnectors.length])

  const setConnectorPosition = useCallback((connectorIndex, pos) => {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return
    setPositions((prev) => ({ ...prev, [String(connectorIndex)]: { x: pos.x, y: pos.y } }))
  }, [])

  /** Re-lay-out every connector by wiring topology (connected clusters grouped,
   *  unwired connectors shelved together). `connectorsList` is the resolved
   *  [base, ...cable] connector type array the caller already has on hand. */
  const autoArrange = useCallback(
    (connectorsList) => {
      const groupIds = [baseGroupId, ...cableConnectors.map((c) => c.groupId ?? null)]
      const computed = assemblyGroups.length
        ? computeGroupedLayout(connectorsList, pinLinks, groupIds, assemblyGroups)
        : computeAutoLayout(connectorsList, pinLinks)
      const next = {}
      Object.entries(computed).forEach(([idx, pos]) => {
        next[idx] = pos
      })
      setPositions(next)
    },
    [pinLinks, assemblyGroups, baseGroupId, cableConnectors]
  )

  const snapshotConnectorAt = useCallback((index) => {
    if (index === 0) {
      const conn = baseConnector
      const overrides = {}
      if (conn) {
        for (let p = 1; p <= conn.totalPins; p++) {
          overrides[p] = { ...baseGetPinState(p) }
        }
      }
      return {
        connectorTypeId: baseConnectorTypeId,
        pinOverrides: overrides,
        instanceName: baseInstanceName,
        groupId: baseGroupId,
        gender: baseGender,
        x: positions?.[String(index)]?.x,
        y: positions?.[String(index)]?.y,
      }
    }
    const c = cableConnectors[index - 1]
    if (!c) return null
    return {
      connectorTypeId: c.connectorTypeId,
      pinOverrides: { ...c.pinOverrides },
      instanceName: c.instanceName ?? '',
      groupId: c.groupId ?? null,
      gender: c.gender ?? '',
      x: positions?.[String(index)]?.x,
      y: positions?.[String(index)]?.y,
    }
  }, [
    baseConnector,
    baseConnectorTypeId,
    baseGetPinState,
    baseInstanceName,
    baseGroupId,
    baseGender,
    cableConnectors,
    positions,
  ])

  const insertConnectorSnapshots = useCallback((snapshots, { nameSuffix = '' } = {}) => {
    const items = (snapshots || []).filter(Boolean)
    if (!items.length) return []
    const startIndex = cableConnectors.length + 1
    const newIndices = items.map((_, i) => startIndex + i)
    setCableConnectors((prev) => [
      ...prev,
      ...items.map((s) => {
        const groupId = s.groupId && assemblyGroups.some((g) => g.id === s.groupId) ? s.groupId : null
        const baseName = sanitizeInstanceName(s.instanceName)
        return {
          connectorTypeId: getConnectorType(s.connectorTypeId) ? s.connectorTypeId : 'DB9',
          pinOverrides: s.pinOverrides && typeof s.pinOverrides === 'object' ? { ...s.pinOverrides } : {},
          instanceName: nameSuffix && baseName ? `${baseName}${nameSuffix}` : baseName,
          groupId,
          gender: sanitizeSubtype(s.gender),
        }
      }),
    ])
    setPositions((prev) => {
      const next = { ...prev }
      items.forEach((s, i) => {
        const hasPos = Number.isFinite(s.x) && Number.isFinite(s.y)
        next[String(startIndex + i)] = hasPos
          ? { x: s.x + 32, y: s.y + 32 }
          : { x: 48 + i * 40, y: 48 + i * 24 }
      })
      return next
    })
    return newIndices
  }, [assemblyGroups, cableConnectors.length])

  const duplicateConnectors = useCallback((indices) => {
    const unique = [...new Set(indices || [])].filter((i) => Number.isFinite(i) && i >= 0).sort((a, b) => a - b)
    const snapshots = unique.map((i) => snapshotConnectorAt(i)).filter(Boolean)
    return insertConnectorSnapshots(snapshots, { nameSuffix: ' copy' })
  }, [insertConnectorSnapshots, snapshotConnectorAt])

  const copyConnectors = useCallback((indices) => {
    const unique = [...new Set(indices || [])].filter((i) => Number.isFinite(i) && i >= 0).sort((a, b) => a - b)
    const snapshots = unique.map((i) => snapshotConnectorAt(i)).filter(Boolean)
    setAssemblyClipboard(snapshots)
    return snapshots.length
  }, [snapshotConnectorAt])

  const pasteConnectors = useCallback(() => {
    if (!assemblyClipboard.length) return []
    return insertConnectorSnapshots(assemblyClipboard)
  }, [assemblyClipboard, insertConnectorSnapshots])

  const clearLinksOnConnectors = useCallback((indices) => {
    const set = new Set((indices || []).filter((i) => Number.isFinite(i)))
    if (!set.size) return
    setPinLinks((prev) => {
      const next = { ...prev }
      Object.keys(prev).forEach((k) => {
        const ci = parseInt(String(k).split(':')[0], 10)
        if (!set.has(ci)) return
        const v = next[k]
        delete next[k]
        if (v) delete next[v]
      })
      return next
    })
  }, [])

  const addLink = useCallback((connectorIndexFrom, pinFrom, connectorIndexTo, pinTo) => {
    setPinLinks((prev) => {
      const next = { ...prev }
      const keyFrom = `${connectorIndexFrom}:${pinFrom}`
      const keyTo = `${connectorIndexTo}:${pinTo}`
      const oldTarget = next[keyFrom]
      const oldFrom = next[keyTo]
      if (oldTarget) delete next[oldTarget]
      if (oldFrom) delete next[oldFrom]
      next[keyFrom] = keyTo
      next[keyTo] = keyFrom
      return next
    })
  }, [])

  const removeLink = useCallback((connectorIndex, pinNumber) => {
    setPinLinks((prev) => {
      const next = { ...prev }
      const key = `${connectorIndex}:${pinNumber}`
      const linked = next[key]
      if (linked) {
        delete next[key]
        delete next[linked]
      }
      return next
    })
  }, [])

  const getLinkedPin = useCallback(
    (connectorIndex, pinNumber) => {
      const key = `${connectorIndex}:${pinNumber}`
      const v = pinLinks[key]
      if (!v || typeof v !== 'string') return null
      const [ci, pn] = v.split(':')
      return { connectorIndex: parseInt(ci, 10), pinNumber: parseInt(pn, 10) }
    },
    [pinLinks]
  )

  const resetAllPinsAt = useCallback(
    (connectorIndex) => {
      if (connectorIndex === 0) return baseResetAllPins()
      setCableConnectors((prev) => {
        const c = prev[connectorIndex - 1]
        if (!c) return prev
        const conn = getConnectorType(c.connectorTypeId)
        if (!conn) return prev
        const next = [...prev]
        next[connectorIndex - 1] = { ...c, pinOverrides: getDefaultPinOverrides(conn) }
        return next
      })
    },
    [baseResetAllPins]
  )

  const resetPinAt = useCallback(
    (connectorIndex, pinNumber) => {
      if (connectorIndex === 0) return baseResetPin(pinNumber)
      setCableConnectors((prev) => {
        const c = prev[connectorIndex - 1]
        if (!c) return prev
        const conn = getConnectorType(c.connectorTypeId)
        const next = [...prev]
        next[connectorIndex - 1] = {
          ...c,
          pinOverrides: {
            ...c.pinOverrides,
            [pinNumber]: getPinDefault(conn, pinNumber),
          },
        }
        return next
      })
    },
    [baseResetPin]
  )

  // Debounced persistence of cable state.
  useEffect(() => {
    const handle = setTimeout(() => {
      const payload = {
        connectors: cableConnectors.map((c) => ({
          connectorTypeId: c.connectorTypeId,
          pinOverrides: c.pinOverrides,
          instanceName: c.instanceName ?? '',
          groupId: c.groupId ?? null,
          gender: c.gender ?? '',
        })),
        pinLinks,
        assemblyName,
        baseInstanceName,
        baseGroupId,
        baseGender,
        assemblyGroups,
        harnessCables,
        positions,
      }
      const err = saveCableState(payload)
      if (err) setCableStorageError(err.message || 'Failed to save cable assembly')
    }, PERSIST_DEBOUNCE_MS)
    return () => clearTimeout(handle)
  }, [cableConnectors, pinLinks, assemblyName, baseInstanceName, baseGroupId, baseGender, assemblyGroups, harnessCables, positions])

  /**
   * Replace cable state from a config or an import payload.
   * `baseTypeIdHint` lets callers (load/import) sanitize links against the
   * incoming base connector type, since base state is updated in parallel.
   */
  const applyCableState = useCallback((next, baseTypeIdHint) => {
    if (!next || typeof next !== 'object') {
      setCableConnectors([emptyExtraConnector()])
      setPinLinks({})
      setSelectedCablePin(null)
      setAssemblyName('')
      setBaseInstanceName('')
      setBaseGroupId(null)
      setBaseGender('')
      setHarnessCables({})
      setAssemblyGroups([])
      setPositions({})
      return
    }
    const groups = sanitizeAssemblyGroups(next.assemblyGroups)
    const validIds = new Set(groups.map((g) => g.id))
    const sanitized = sanitizeCableConnectors(next.connectors, validIds)
    const cableArr = sanitized && sanitized.length >= 1
      ? sanitized
      : [emptyExtraConnector()]
    setAssemblyGroups(groups)
    setCableConnectors(cableArr)
    const baseTypeId = baseTypeIdHint && getConnectorType(baseTypeIdHint) ? baseTypeIdHint : null
    setPinLinks(sanitizeLinks(migratePinLinks(next.pinLinks), baseTypeId, cableArr))
    setSelectedCablePin(null)
    setAssemblyName(typeof next.assemblyName === 'string' ? next.assemblyName : '')
    setBaseInstanceName(sanitizeInstanceName(next.baseInstanceName))
    setBaseGroupId(sanitizeGroupId(next.baseGroupId, validIds))
    setBaseGender(sanitizeSubtype(next.baseGender))
    setHarnessCables(sanitizeHarnessCables(next.harnessCables))
    setPositions(sanitizePositions(next.positions))
  }, [])

  const saveAsConfig = useCallback(
    (name) => {
      const extras = {
        cableConnectors: cableConnectors.map((c) => ({
          connectorTypeId: c.connectorTypeId,
          pinOverrides: { ...c.pinOverrides },
          instanceName: c.instanceName ?? '',
          groupId: c.groupId ?? null,
          gender: c.gender ?? '',
        })),
        pinLinks: { ...pinLinks },
        assemblyName,
        baseInstanceName,
        baseGroupId,
        baseGender,
        assemblyGroups,
        harnessCables,
        positions,
      }
      return baseSaveAsConfig(name, extras)
    },
    [baseSaveAsConfig, cableConnectors, pinLinks, assemblyName, baseInstanceName, baseGroupId, baseGender, assemblyGroups, harnessCables, positions]
  )

  const loadConfig = useCallback(
    (id) => {
      const config = baseLoadConfig(id)
      if (!config) return null
      if (Array.isArray(config.cableConnectors)) {
        applyCableState(
          { connectors: config.cableConnectors, pinLinks: config.pinLinks, assemblyName: config.assemblyName, positions: config.positions, baseInstanceName: config.baseInstanceName, baseGroupId: config.baseGroupId, baseGender: config.baseGender, assemblyGroups: config.assemblyGroups, harnessCables: config.harnessCables },
          config.connectorTypeId
        )
      } else {
        applyCableState(null)
      }
      refreshSavedConfigs?.()
      return config
    },
    [baseLoadConfig, applyCableState, refreshSavedConfigs]
  )

  const exportToFile = useCallback(() => {
    baseExportToFile({
      cableAssembly: {
        connectors: cableConnectors.map((c) => ({
          connectorTypeId: c.connectorTypeId,
          pinOverrides: c.pinOverrides,
          instanceName: c.instanceName ?? '',
          groupId: c.groupId ?? null,
          gender: c.gender ?? '',
        })),
        pinLinks,
        assemblyName,
        baseInstanceName,
        baseGroupId,
        baseGender,
        assemblyGroups,
        harnessCables,
        positions,
      },
    })
  }, [baseExportToFile, cableConnectors, pinLinks, assemblyName, baseInstanceName, baseGroupId, baseGender, assemblyGroups, harnessCables, positions])

  const importFromFile = useCallback(
    (file) =>
      baseImportFromFile(file, (data) => {
        const cable = data?.cableAssembly && typeof data.cableAssembly === 'object' ? data.cableAssembly : null
        const baseTypeIdHint = data?.lastConnector
        applyCableState(cable, baseTypeIdHint)
      }),
    [baseImportFromFile, applyCableState]
  )

  const storageError = baseStorageError || cableStorageError
  const clearAllStorageErrors = useCallback(() => {
    clearStorageError()
    setCableStorageError(null)
  }, [clearStorageError])

  const getInstanceNameAt = useCallback(
    (index) => (index === 0 ? baseInstanceName : (cableConnectors[index - 1]?.instanceName ?? '')),
    [baseInstanceName, cableConnectors]
  )

  const getGroupIdAt = useCallback(
    (index) => (index === 0 ? baseGroupId : (cableConnectors[index - 1]?.groupId ?? null)),
    [baseGroupId, cableConnectors]
  )

  const getGenderAt = useCallback(
    (index) => (index === 0 ? baseGender : (cableConnectors[index - 1]?.gender ?? '')),
    [baseGender, cableConnectors]
  )

  const applyHarness = useCallback((draft) => {
    const list = Array.isArray(draft?.connectors) ? draft.connectors : []
    if (!list.length) return

    const createdIds = new Map()
    const resolveTypeId = (c) => {
      if (c.typeId && getConnectorType(c.typeId)) return c.typeId
      if (c.createCustom) {
        const key = `${c.createCustom.name}|${c.createCustom.totalPins}|${c.createCustom.presetId || 'grid'}`
        if (createdIds.has(key)) return createdIds.get(key)
        const existing = getCustomConnectors().find((x) => (
          x.name === c.createCustom.name && x.totalPins === c.createCustom.totalPins
        ))
        if (existing) {
          createdIds.set(key, existing.id)
          return existing.id
        }
        const created = addCustomConnector(c.createCustom)
        createdIds.set(key, created.id)
        return created.id
      }
      return 'DB9'
    }

    const resolved = list.map((c) => ({ ...c, typeId: resolveTypeId(c) }))

    const oldNames = [baseInstanceName, ...cableConnectors.map((c) => c.instanceName)]
    const nameToOld = new Map()
    oldNames.forEach((n, i) => {
      if (n && !nameToOld.has(n)) nameToOld.set(n, i)
    })

    const overridesFor = (c, oldIndex) => {
      const overrides = {}
      const typeConn = getConnectorType(c.typeId)
      for (let i = 1; i <= c.pincount; i++) {
        const raw = c.pinLabels?.[i - 1]
        const def = getPinDefault(typeConn, i)
        const label = raw != null && String(raw).trim() ? String(raw).trim() : def.label
        // Keep the user's wire edits only when the connector keeps its type; a new type gets its own defaults.
        const prevTypeId = oldIndex == null ? null : oldIndex === 0 ? baseConnectorTypeId : cableConnectors[oldIndex - 1]?.connectorTypeId
        const prev = prevTypeId === c.typeId ? (oldIndex === 0 ? baseGetPinState(i) : cableConnectors[oldIndex - 1]?.pinOverrides?.[i]) : null
        overrides[i] = { ...mergeStoredPin(def, prev), label }
      }
      return overrides
    }

    const first = resolved[0]
    const firstOld = nameToOld.get(first.designator) ?? 0
    const firstOverrides = overridesFor(first, firstOld)
    if (first.typeId === baseConnectorTypeId) {
      Object.entries(firstOverrides).forEach(([n, o]) => baseUpdatePin(Number(n), { label: o.label }))
    } else {
      applyConnectorConfig({ connectorTypeId: first.typeId, pinOverrides: firstOverrides })
    }
    setBaseInstanceName(sanitizeInstanceName(first.designator))
    setBaseGender(sanitizeSubtype(first.subtype))

    const extras = resolved.slice(1).map((c) => {
      const oldIndex = nameToOld.has(c.designator) ? nameToOld.get(c.designator) : null
      const prev = oldIndex != null && oldIndex > 0 ? cableConnectors[oldIndex - 1] : null
      return {
        connectorTypeId: c.typeId,
        pinOverrides: overridesFor(c, oldIndex),
        instanceName: sanitizeInstanceName(c.designator),
        groupId: prev?.groupId ?? (oldIndex === 0 ? baseGroupId : null),
        gender: sanitizeSubtype(c.subtype),
      }
    })
    setCableConnectors(extras.length ? extras : [emptyExtraConnector()])

    const nameToIndex = Object.fromEntries(resolved.map((c, i) => [c.designator, i]))
    const nextLinks = {}
    ;(draft.links || []).forEach((link) => {
      const ci = nameToIndex[link.from]
      const cj = nameToIndex[link.to]
      if (ci == null || cj == null) return
      if (!Number.isFinite(link.fromPin) || !Number.isFinite(link.toPin)) return
      const k = `${ci}:${link.fromPin}`
      const v = `${cj}:${link.toPin}`
      nextLinks[k] = v
      nextLinks[v] = k
    })
    const extraForSanitize = extras.length ? extras : [emptyExtraConnector()]
    setPinLinks(sanitizeLinks(nextLinks, first.typeId, extraForSanitize))

    const nextPos = {}
    resolved.forEach((c, newIdx) => {
      const oldIdx = nameToOld.has(c.designator) ? nameToOld.get(c.designator) : (newIdx < oldNames.length ? newIdx : null)
      if (oldIdx == null) return
      const pos = positions?.[String(oldIdx)]
      if (pos) nextPos[String(newIdx)] = pos
    })
    setPositions(nextPos)

    if (typeof draft.assemblyName === 'string') setAssemblyName(draft.assemblyName)
    setHarnessCables(sanitizeHarnessCables(draft.cables))

    setSelectedCablePin((prev) => {
      if (!prev) return prev
      if (prev.connectorIndex >= resolved.length) return null
      if (prev.pinNumber > resolved[prev.connectorIndex].pincount) return null
      return prev
    })
  }, [
    addCustomConnector,
    applyConnectorConfig,
    baseConnectorTypeId,
    baseGetPinState,
    baseUpdatePin,
    baseInstanceName,
    baseGroupId,
    cableConnectors,
    positions,
  ])

  return {
    ...base,
    saveAsConfig,
    loadConfig,
    exportToFile,
    importFromFile,
    cableConnectors,
    cableConnectorTypes,
    getConnector,
    getPinStateAt,
    updatePinAt,
    setConnectorTypeAt,
    addConnector,
    removeConnector,
    removeConnectors,
    duplicateConnectors,
    copyConnectors,
    pasteConnectors,
    clipboardHasItems: assemblyClipboard.length > 0,
    assignConnectorsToGroup,
    clearLinksOnConnectors,
    pinLinks,
    addLink,
    removeLink,
    getLinkedPin,
    selectedCablePin,
    setSelectedCablePin,
    resetAllPinsAt,
    resetPinAt,
    storageError,
    clearStorageError: clearAllStorageErrors,
    assemblyName,
    setAssemblyName,
    baseInstanceName,
    baseGroupId,
    assemblyGroups,
    setConnectorName,
    setConnectorGroup,
    addAssemblyGroup,
    renameAssemblyGroup,
    deleteAssemblyGroup,
    getInstanceNameAt,
    getGroupIdAt,
    getGenderAt,
    setConnectorGender,
    applyHarness,
    harnessCables,
    positions,
    setConnectorPosition,
    autoArrange,
    addCustomConnector,
    updateCustomConnector,
    deleteCustomConnector,
  }
}

/** Drop links that target invalid pin numbers on the given connector after a type change. */
function pruneLinksForConnector(prev, connectorIndex, newConnector) {
  if (!prev || typeof prev !== 'object') return {}
  const max = newConnector?.totalPins ?? 0
  const next = {}
  Object.entries(prev).forEach(([k, v]) => {
    const [ci, pn] = k.split(':').map(Number)
    const [cj, pn2] = String(v).split(':').map(Number)
    const involvesThis = ci === connectorIndex || cj === connectorIndex
    if (!involvesThis) {
      next[k] = v
      return
    }
    const ourPin = ci === connectorIndex ? pn : pn2
    if (ourPin >= 1 && ourPin <= max) next[k] = v
  })
  return next
}

/** Remove all links touching `connectorIndex` and shift remaining indices > connectorIndex down by 1. */
function removeAndShiftLinks(prev, connectorIndex) {
  const pairs = []
  const seen = new Set()
  Object.entries(prev).forEach(([k, v]) => {
    const canon = [k, v].sort().join('|')
    if (seen.has(canon)) return
    seen.add(canon)
    const [ci, pn] = k.split(':').map(Number)
    const [cj, pn2] = String(v).split(':').map(Number)
    if (ci === connectorIndex || cj === connectorIndex) return
    const newCi = ci > connectorIndex ? ci - 1 : ci
    const newCj = cj > connectorIndex ? cj - 1 : cj
    pairs.push([`${newCi}:${pn}`, `${newCj}:${pn2}`])
  })
  const next = {}
  pairs.forEach(([a, b]) => {
    next[a] = b
    next[b] = a
  })
  return next
}

/** Drop the removed connector's stored position and shift higher indices down by 1,
 *  mirroring removeAndShiftLinks so drag placements survive a removal elsewhere. */
function removeAndShiftPositions(prev, connectorIndex) {
  if (!prev || typeof prev !== 'object') return {}
  const next = {}
  Object.entries(prev).forEach(([key, pos]) => {
    const idx = Number(key)
    if (!Number.isFinite(idx) || idx === connectorIndex) return
    const newIdx = idx > connectorIndex ? idx - 1 : idx
    next[String(newIdx)] = pos
  })
  return next
}
