import React, { useMemo, useRef, useState, useCallback, useEffect } from 'react'
import { ConnectorIcon } from './ConnectorPicker'
import { LAYOUT, cardHeightFor, computeDefaultLayout } from '../connectors/autoLayout'
import { displayConnectorName, shortConnectorRef } from '../utils/connectorLabels'
import { panForZoomAround, wheelZoomFactor } from '../utils/viewportZoom'
import { AssemblyContextMenu } from './AssemblyContextMenu'
import './CableAssemblyView.css'

const MIN_ZOOM = 0.4
const MAX_ZOOM = 2.2
const DRAG_LINK_THRESHOLD_PX = 4
const MARQUEE_THRESHOLD_PX = 4
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '')
const MOD = IS_MAC ? '⌘' : 'Ctrl+'

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

function isTextInput(el) {
  if (!el) return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (el.isContentEditable) return true
  return !!el.closest?.('input, textarea, select, [contenteditable="true"]')
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

function nextGroupName(groups) {
  const n = (groups || []).filter((g) => /^New group/.test(g.name)).length
  return n ? `New group ${n + 1}` : 'New group'
}

function rubberBandPath(start, end) {
  const midX = (start.x + end.x) / 2
  return `M ${start.x} ${start.y} C ${midX} ${start.y}, ${midX} ${end.y}, ${end.x} ${end.y}`
}

function pinRowAtClient(clientX, clientY) {
  const el = document.elementFromPoint(clientX, clientY)
  const row = el?.closest?.('.pin-row')
  if (!row) return null
  const connectorIndex = Number(row.dataset.connectorIndex)
  const pinNumber = Number(row.dataset.pinNumber)
  if (!Number.isFinite(connectorIndex) || !Number.isFinite(pinNumber)) return null
  return { connectorIndex, pinNumber }
}

function CableAssemblyViewImpl({
  connectors,
  getPinStateAt,
  pinLinks,
  selectedPin,
  onPinClick,
  onLinkPins,
  linkingFrom,
  selectedConnectorIndex,
  selectedIndices,
  onSelectConnector,
  onRequestChangeType,
  onRequestRemove,
  onRequestRemoveMany,
  onRequestAddConnector,
  onRequestRename,
  onRequestDuplicate,
  onRequestCopy,
  onRequestPaste,
  onRequestAssignGroup,
  onRequestAddGroup,
  onRequestAutoArrange,
  onRequestClearLinks,
  clipboardHasItems,
  onSelectionChange,
  positions,
  onMoveConnector,
  getInstanceNameAt,
  getGroupIdAt,
  groups,
}) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragOverride, setDragOverride] = useState(null) // { index, x, y } — live card drag, raw coords
  const draggingRef = useRef(false)
  const lastPosRef = useRef({ x: 0, y: 0 })
  const cardDragRef = useRef({ index: null, startClientX: 0, startClientY: 0, startPos: { x: 0, y: 0 } })
  const cardMovedRef = useRef(false)
  const viewportRef = useRef(null)
  const panRef = useRef(pan)
  const zoomRef = useRef(zoom)
  const pinWorldPosRef = useRef(null)
  const onLinkPinsRef = useRef(onLinkPins)
  const dragGestureRef = useRef(null)
  const skipPinClickRef = useRef(false)
  const [dragLink, setDragLink] = useState(null) // { fromIndex, fromPin, start, cursor, hoverTarget }
  const [selectedSet, setSelectedSet] = useState(() => new Set())
  const [marquee, setMarquee] = useState(null) // viewport px { x, y, w, h }
  const [spacePan, setSpacePan] = useState(false)
  const [contextMenu, setContextMenu] = useState(null) // { x, y, target: 'connector' | 'canvas' }
  const [zRank, setZRank] = useState({})
  const [renameMenu, setRenameMenu] = useState(false)
  const spaceHeldRef = useRef(false)
  const marqueeRef = useRef(null)
  const selectedSetRef = useRef(selectedSet)
  const zMaxRef = useRef(1)
  const layoutRef = useRef(null)
  const applySelectionRef = useRef(null)
  const onSelectionChangeRef = useRef(onSelectionChange)
  const skipIndicesSyncRef = useRef(false)
  onSelectionChangeRef.current = onSelectionChange

  // Raw (unnormalized) positions: explicit overrides win, otherwise fall back
  // to the deterministic chain layout. A card mid-drag uses its live position.
  const rawPositions = useMemo(() => {
    const defaults = computeDefaultLayout(connectors)
    const merged = {}
    connectors.forEach((_, i) => {
      const override = positions?.[String(i)]
      merged[i] = override ? { x: override.x, y: override.y } : defaults[i]
    })
    if (dragOverride) merged[dragOverride.index] = { x: dragOverride.x, y: dragOverride.y }
    return merged
  }, [connectors, positions, dragOverride])

  // Normalize so the top-left-most card always sits at MARGIN, regardless of
  // where cards have been dragged (including into negative space) — keeps
  // the SVG viewBox and wires from ever clipping dragged-out-of-bounds cards.
  const layout = useMemo(() => {
    if (!connectors || connectors.length === 0) return null
    const heights = connectors.map(cardHeightFor)
    const minX = Math.min(...connectors.map((_, i) => rawPositions[i].x))
    const minY = Math.min(...connectors.map((_, i) => rawPositions[i].y))
    const offsetX = LAYOUT.MARGIN - minX
    const offsetY = LAYOUT.MARGIN - minY
    const xs = connectors.map((_, i) => rawPositions[i].x + offsetX)
    const ys = connectors.map((_, i) => rawPositions[i].y + offsetY)
    const totalWidth = Math.max(...connectors.map((_, i) => xs[i] + LAYOUT.CARD_WIDTH)) + LAYOUT.MARGIN
    const totalHeight = Math.max(...connectors.map((_, i) => ys[i] + heights[i])) + LAYOUT.MARGIN
    return { xs, ys, heights, totalWidth, totalHeight }
  }, [connectors, rawPositions])

  const groupFrames = useMemo(() => {
    if (!layout || !groups?.length) return []
    const pad = LAYOUT.GROUP_PAD
    const header = LAYOUT.GROUP_HEADER
    const frames = []
    groups.forEach((g) => {
      const indices = connectors.map((_, i) => i).filter((i) => getGroupIdAt?.(i) === g.id)
      if (!indices.length) return
      const lefts = indices.map((i) => layout.xs[i])
      const tops = indices.map((i) => layout.ys[i])
      const bottoms = indices.map((i) => layout.ys[i] + layout.heights[i])
      const rights = indices.map((i) => layout.xs[i] + LAYOUT.CARD_WIDTH)
      frames.push({
        id: g.id,
        name: g.name,
        x: Math.min(...lefts) - pad,
        y: Math.min(...tops) - pad - header,
        width: Math.max(...rights) - Math.min(...lefts) + pad * 2,
        height: Math.max(...bottoms) - Math.min(...tops) + pad * 2 + header,
      })
    })
    return frames
  }, [layout, groups, connectors, getGroupIdAt])

  const pinWorldPos = useCallback(
    (connectorIndex, pinNumber, side) => {
      if (!layout) return null
      const cx = layout.xs[connectorIndex]
      const cy = layout.ys[connectorIndex]
      const rowIndex = pinNumber - 1
      const y = cy + LAYOUT.HEADER_H + LAYOUT.PAD_Y + rowIndex * LAYOUT.ROW_H + LAYOUT.ROW_H / 2
      const xPos = side === 'right' ? cx + LAYOUT.CARD_WIDTH : cx
      return { x: xPos, y }
    },
    [layout]
  )

  panRef.current = pan
  zoomRef.current = zoom
  pinWorldPosRef.current = pinWorldPos
  onLinkPinsRef.current = onLinkPins
  selectedSetRef.current = selectedSet
  layoutRef.current = layout

  const applySelection = useCallback((nextSet, primary) => {
    const next = nextSet instanceof Set ? nextSet : new Set(nextSet)
    skipIndicesSyncRef.current = true
    setSelectedSet(next)
    const focus = primary != null && next.has(primary)
      ? primary
      : (next.size ? [...next][next.size - 1] : null)
    onSelectConnector?.(focus)
    onSelectionChangeRef.current?.([...next])
  }, [onSelectConnector])

  applySelectionRef.current = applySelection

  useEffect(() => {
    if (!Array.isArray(selectedIndices)) return
    if (skipIndicesSyncRef.current) {
      skipIndicesSyncRef.current = false
      return
    }
    const next = new Set(selectedIndices)
    setSelectedSet((prev) => {
      if (prev.size === next.size && [...next].every((i) => prev.has(i))) return prev
      return next
    })
  }, [selectedIndices])

  const clientToViewport = useCallback((clientX, clientY) => {
    const el = viewportRef.current
    if (!el) return { x: 0, y: 0 }
    const rect = el.getBoundingClientRect()
    return { x: clientX - rect.left, y: clientY - rect.top }
  }, [])

  const worldToViewport = useCallback((pt) => ({
    x: pt.x * zoomRef.current + panRef.current.x,
    y: pt.y * zoomRef.current + panRef.current.y,
  }), [])

  const handlePinPointerDown = useCallback(
    (e, connectorIndex, pinNumber, blocked) => {
      if (blocked || e.button !== 0) return
      // Click-to-link is already in progress: let the existing click handler
      // complete it. Starting a new drag here would steal the gesture.
      if (linkingFrom && linkingFrom.connectorIndex !== connectorIndex) return
      e.stopPropagation()

      const gesture = {
        fromIndex: connectorIndex,
        fromPin: pinNumber,
        startClientX: e.clientX,
        startClientY: e.clientY,
        active: false,
        cancelled: false,
        startVp: null,
      }
      dragGestureRef.current = gesture

      const onMove = (ev) => {
        const g = dragGestureRef.current
        if (!g || g.cancelled) return
        const dist = Math.hypot(ev.clientX - g.startClientX, ev.clientY - g.startClientY)
        if (!g.active) {
          if (dist < DRAG_LINK_THRESHOLD_PX) return
          g.active = true
          const world = pinWorldPosRef.current?.(g.fromIndex, g.fromPin, 'right')
          g.startVp = world ? worldToViewport(world) : clientToViewport(g.startClientX, g.startClientY)
        }
        const cursor = clientToViewport(ev.clientX, ev.clientY)
        const hit = pinRowAtClient(ev.clientX, ev.clientY)
        const hoverTarget = hit && hit.connectorIndex !== g.fromIndex ? hit : null
        setDragLink({
          fromIndex: g.fromIndex,
          fromPin: g.fromPin,
          start: g.startVp,
          cursor,
          hoverTarget,
        })
      }

      const onUp = (ev) => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        const g = dragGestureRef.current
        dragGestureRef.current = null
        setDragLink(null)
        if (!g || g.cancelled || !g.active) return
        skipPinClickRef.current = true
        window.setTimeout(() => {
          skipPinClickRef.current = false
        }, 0)
        const hit = pinRowAtClient(ev.clientX, ev.clientY)
        if (hit && hit.connectorIndex !== g.fromIndex) {
          onLinkPinsRef.current?.(g.fromIndex, g.fromPin, hit.connectorIndex, hit.pinNumber)
        }
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    },
    [clientToViewport, worldToViewport, linkingFrom]
  )

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      if (!dragGestureRef.current && !dragLink) return
      if (dragGestureRef.current) dragGestureRef.current.cancelled = true
      setDragLink(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [dragLink])

  const linkPaths = useMemo(() => {
    if (!layout) return []
    const seen = new Set()
    const paths = []
    Object.entries(pinLinks || {}).forEach(([key, value]) => {
      const canon = [key, value].sort().join('|')
      if (seen.has(canon)) return
      seen.add(canon)
      const [ci, pn] = key.split(':').map(Number)
      const [cj, pn2] = String(value).split(':').map(Number)
      if (ci >= connectors.length || cj >= connectors.length) return
      const ciIsLeft = ci <= cj
      const start = pinWorldPos(ci, pn, ciIsLeft ? 'right' : 'left')
      const end = pinWorldPos(cj, pn2, ciIsLeft ? 'left' : 'right')
      if (!start || !end) return
      const st = getPinStateAt(ci, pn)
      const color = st?.color ?? '#6c757d'
      paths.push({ start, end, color, stripe: st?.stripe || null, key: canon })
    })
    return paths
  }, [layout, pinLinks, connectors, pinWorldPos, getPinStateAt])

  // --- Canvas pan, marquee, zoom ---
  const closeMenu = useCallback(() => {
    setContextMenu(null)
    setRenameMenu(false)
  }, [])

  /**
   * Zoom by `factor`, keeping the content under viewport point (x, y) still.
   * Reads and writes the refs directly so a burst of wheel events between
   * renders compounds correctly instead of using a stale pan.
   */
  const zoomAround = useCallback((factor, x, y) => {
    const z = zoomRef.current
    const next = clamp(z * factor, MIN_ZOOM, MAX_ZOOM)
    if (next === z) return
    const nextPan = panForZoomAround(z, panRef.current, next, x, y)
    zoomRef.current = next
    panRef.current = nextPan
    setZoom(next)
    setPan(nextPan)
  }, [])

  const zoomAroundCenter = useCallback((factor) => {
    const el = viewportRef.current
    if (!el) return
    zoomAround(factor, el.clientWidth / 2, el.clientHeight / 2)
  }, [zoomAround])

  const handleWheel = useCallback((e) => {
    e.preventDefault()
    closeMenu()
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    zoomAround(wheelZoomFactor(e, rect.height), e.clientX - rect.left, e.clientY - rect.top)
  }, [closeMenu, zoomAround])

  const hasLayout = layout != null
  // Native non-passive listener: React's onWheel is passive, so its
  // preventDefault can't stop the page (or browser pinch-zoom) from moving.
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [handleWheel, hasLayout])

  useEffect(() => {
    const onDown = (e) => {
      if (e.code !== 'Space' || e.repeat) return
      if (isTextInput(e.target)) return
      spaceHeldRef.current = true
      setSpacePan(true)
      if (viewportRef.current?.contains(e.target)) e.preventDefault()
    }
    const onUp = (e) => {
      if (e.code !== 'Space') return
      spaceHeldRef.current = false
      setSpacePan(false)
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
    }
  }, [])

  const finishMarquee = useCallback((additive) => {
    const m = marqueeRef.current
    marqueeRef.current = null
    setMarquee(null)
    if (!m) return
    const w = Math.abs(m.x - m.startX)
    const h = Math.abs(m.y - m.startY)
    if (w < MARQUEE_THRESHOLD_PX && h < MARQUEE_THRESHOLD_PX) {
      if (!additive) applySelectionRef.current?.(new Set(), null)
      return
    }
    const lay = layoutRef.current
    if (!lay) return
    const left = Math.min(m.startX, m.x)
    const top = Math.min(m.startY, m.y)
    const box = { x: left, y: top, w, h }
    const z = zoomRef.current
    const p = panRef.current
    const hit = new Set(additive ? selectedSetRef.current : [])
    connectors.forEach((_, i) => {
      const card = {
        x: lay.xs[i] * z + p.x,
        y: lay.ys[i] * z + p.y,
        w: LAYOUT.CARD_WIDTH * z,
        h: lay.heights[i] * z,
      }
      if (rectsOverlap(box, card)) hit.add(i)
    })
    applySelectionRef.current?.(hit, [...hit][hit.size - 1] ?? null)
  }, [connectors])

  const handleMouseDown = useCallback((e) => {
    if (dragGestureRef.current) return
    if (e.target.closest('.connector-card') || e.target.closest('.pin-link-handle')) return
    if (e.target.closest('.cable-zoom-controls') || e.target.closest('.assembly-context-menu')) return

    const middle = e.button === 1
    const space = spaceHeldRef.current
    if (middle || (e.button === 0 && space)) {
      e.preventDefault()
      draggingRef.current = true
      lastPosRef.current = { x: e.clientX, y: e.clientY }
      if (viewportRef.current) viewportRef.current.style.cursor = 'grabbing'
      return
    }
    if (e.button !== 0) return
    const vp = clientToViewport(e.clientX, e.clientY)
    marqueeRef.current = {
      startX: vp.x,
      startY: vp.y,
      x: vp.x,
      y: vp.y,
      additive: e.shiftKey || e.metaKey || e.ctrlKey,
    }
    setMarquee({ x: vp.x, y: vp.y, w: 0, h: 0 })
  }, [clientToViewport])

  useEffect(() => {
    const handleMove = (e) => {
      if (draggingRef.current) {
        const dx = e.clientX - lastPosRef.current.x
        const dy = e.clientY - lastPosRef.current.y
        lastPosRef.current = { x: e.clientX, y: e.clientY }
        const nextPan = { x: panRef.current.x + dx, y: panRef.current.y + dy }
        panRef.current = nextPan
        setPan(nextPan)
        return
      }
      const m = marqueeRef.current
      if (!m) return
      const vp = clientToViewport(e.clientX, e.clientY)
      m.x = vp.x
      m.y = vp.y
      setMarquee({
        x: Math.min(m.startX, vp.x),
        y: Math.min(m.startY, vp.y),
        w: Math.abs(vp.x - m.startX),
        h: Math.abs(vp.y - m.startY),
      })
    }
    const handleUp = () => {
      if (draggingRef.current) {
        draggingRef.current = false
        if (viewportRef.current) viewportRef.current.style.cursor = ''
      }
      if (marqueeRef.current) {
        const additive = marqueeRef.current.additive
        finishMarquee(additive)
      }
    }
    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    return () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
    }
  }, [clientToViewport, finishMarquee])

  // --- Card drag-to-move ---
  const handleCardHeaderMouseDown = useCallback(
    (e, index) => {
      if (e.button !== 0) return
      if (e.shiftKey || e.metaKey || e.ctrlKey) return
      if (!selectedSetRef.current.has(index)) {
        applySelectionRef.current?.(new Set([index]), index)
      }
      if (e.target.closest('button')) return
      e.stopPropagation()
      const start = rawPositions[index]
      cardDragRef.current = { index, startClientX: e.clientX, startClientY: e.clientY, startPos: { x: start.x, y: start.y } }
      setDragOverride({ index, x: start.x, y: start.y })
    },
    [rawPositions]
  )

  useEffect(() => {
    const handleMove = (e) => {
      const drag = cardDragRef.current
      if (drag.index == null) return
      const dx = (e.clientX - drag.startClientX) / zoom
      const dy = (e.clientY - drag.startClientY) / zoom
      if (Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 4) {
        cardMovedRef.current = true
      }
      setDragOverride({ index: drag.index, x: drag.startPos.x + dx, y: drag.startPos.y + dy })
    }
    const handleUp = () => {
      const drag = cardDragRef.current
      if (drag.index == null) return
      setDragOverride((cur) => {
        if (cur) onMoveConnector?.(drag.index, { x: cur.x, y: cur.y })
        return null
      })
      cardDragRef.current = { index: null }
      window.setTimeout(() => { cardMovedRef.current = false }, 0)
    }
    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    return () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
    }
  }, [zoom, onMoveConnector])

  const zoomIn = () => zoomAroundCenter(1.2)
  const zoomOut = () => zoomAroundCenter(1 / 1.2)
  const resetView = () => {
    zoomRef.current = 1
    panRef.current = { x: 0, y: 0 }
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  const handlePinKey = useCallback(
    (e, connectorIndex, pinNumber, blocked) => {
      if (blocked) return
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        onPinClick(connectorIndex, pinNumber)
      }
    },
    [onPinClick]
  )

  const selectedList = useMemo(() => [...selectedSet].sort((a, b) => a - b), [selectedSet])
  const hasSelection = selectedSet.size > 0
  const someGrouped = selectedList.some((i) => getGroupIdAt?.(i))
  const canDelete = selectedList.some((i) => i > 0)
  const canRename = selectedSet.size === 1
  const selectedHasLinks = selectedList.some((i) => (
    Object.keys(pinLinks || {}).some((k) => parseInt(k.split(':')[0], 10) === i)
  ))

  const selectAll = useCallback(() => {
    const all = new Set(connectors.map((_, i) => i))
    applySelection(all, 0)
  }, [connectors, applySelection])

  const selectNone = useCallback(() => {
    applySelection(new Set(), null)
  }, [applySelection])

  const toggleOrSelect = useCallback((index, additive) => {
    if (additive) {
      const next = new Set(selectedSetRef.current)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      applySelection(next, index)
      return
    }
    applySelection(new Set([index]), index)
  }, [applySelection])

  const handleCardPointerDownCapture = useCallback((e, index) => {
    if (e.button !== 0) return
    const additive = e.shiftKey || e.metaKey || e.ctrlKey
    if (!additive) return
    if (e.target.closest('.connector-card-remove')) return
    e.preventDefault()
    e.stopPropagation()
    toggleOrSelect(index, true)
  }, [toggleOrSelect])

  const handleCardClick = useCallback((e, index) => {
    if (cardMovedRef.current) return
    if (e.target.closest('.pin-row') || e.target.closest('button')) return
    toggleOrSelect(index, e.shiftKey || e.metaKey || e.ctrlKey)
  }, [toggleOrSelect])

  const handleContextMenu = useCallback((e) => {
    e.preventDefault()
    if (e.target.closest('.cable-zoom-controls')) return
    const card = e.target.closest('.connector-card')
    if (card) {
      const index = Number(card.dataset.connectorIndex)
      if (Number.isFinite(index) && !selectedSetRef.current.has(index)) {
        applySelection(new Set([index]), index)
      }
      setRenameMenu(false)
      setContextMenu({ x: e.clientX, y: e.clientY, target: 'connector' })
      return
    }
    setRenameMenu(false)
    setContextMenu({ x: e.clientX, y: e.clientY, target: 'canvas' })
  }, [applySelection])

  const runDuplicate = useCallback(() => {
    const indices = [...selectedSetRef.current]
    if (!indices.length) return
    const next = onRequestDuplicate?.(indices)
    if (next?.length) applySelection(new Set(next), next[0])
  }, [onRequestDuplicate, applySelection])

  const runDelete = useCallback(() => {
    const indices = [...selectedSetRef.current].filter((i) => i > 0)
    if (!indices.length) return
    if (onRequestRemoveMany) onRequestRemoveMany(indices)
    else indices.sort((a, b) => b - a).forEach((i) => onRequestRemove?.(i))
    applySelection(new Set(), null)
  }, [onRequestRemoveMany, onRequestRemove, applySelection])

  const runCopy = useCallback(() => {
    const indices = [...selectedSetRef.current]
    if (!indices.length) return
    onRequestCopy?.(indices)
  }, [onRequestCopy])

  const runPaste = useCallback(() => {
    const next = onRequestPaste?.()
    if (next?.length) applySelection(new Set(next), next[0])
  }, [onRequestPaste, applySelection])

  const assignToGroup = useCallback((groupId) => {
    const indices = [...selectedSetRef.current]
    if (!indices.length) return
    onRequestAssignGroup?.(indices, groupId)
    onRequestAutoArrange?.()
  }, [onRequestAssignGroup, onRequestAutoArrange])

  const createGroupWithName = useCallback((name) => {
    const indices = [...selectedSetRef.current]
    if (!indices.length) return
    const group = onRequestAddGroup?.(name || nextGroupName(groups))
    if (group?.id) onRequestAssignGroup?.(indices, group.id)
    onRequestAutoArrange?.()
  }, [onRequestAddGroup, onRequestAssignGroup, onRequestAutoArrange, groups])

  const bringToFront = useCallback(() => {
    setZRank((prev) => {
      const next = { ...prev }
      ;[...selectedSetRef.current].forEach((i) => {
        zMaxRef.current += 1
        next[i] = zMaxRef.current
      })
      return next
    })
  }, [])

  const sendToBack = useCallback(() => {
    setZRank((prev) => {
      const next = { ...prev }
      const min = Math.min(0, ...Object.values(prev), 0)
      ;[...selectedSetRef.current].forEach((i, n) => {
        next[i] = min - 1 - n
      })
      return next
    })
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (contextMenu) {
          e.preventDefault()
          closeMenu()
          return
        }
        if (isTextInput(e.target)) return
        if (selectedSetRef.current.size) {
          e.preventDefault()
          applySelectionRef.current?.(new Set(), null)
        }
        return
      }
      if (isTextInput(e.target)) return
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        selectAll()
        return
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        runDuplicate()
        return
      }
      if (mod && e.key.toLowerCase() === 'c') {
        if (!selectedSetRef.current.size) return
        e.preventDefault()
        runCopy()
        return
      }
      if (mod && e.key.toLowerCase() === 'v') {
        e.preventDefault()
        runPaste()
        return
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        if (!selectedSetRef.current.size) return
        e.preventDefault()
        runDelete()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [contextMenu, closeMenu, selectAll, runDuplicate, runCopy, runPaste, runDelete])

  const groupChildren = useMemo(() => {
    const children = [
      {
        id: 'new-group-form',
        type: 'form',
        label: 'New group name',
        placeholder: 'Group name',
        defaultValue: nextGroupName(groups),
        requireValue: true,
        submitLabel: 'Create group',
        onSubmit: createGroupWithName,
      },
    ]
    if (groups?.length) {
      children.push({ type: 'separator' })
      groups.forEach((g) => {
        children.push({
          id: `move-${g.id}`,
          label: g.name,
          onClick: () => assignToGroup(g.id),
        })
      })
    }
    return children
  }, [groups, createGroupWithName, assignToGroup])

  const contextMenuItems = useMemo(() => {
    if (!contextMenu) return []
    if (contextMenu.target === 'canvas') {
      const items = [
        { id: 'add', label: 'Add connector', onClick: () => onRequestAddConnector?.() },
      ]
      if (clipboardHasItems) {
        items.push({ id: 'paste', label: 'Paste', shortcut: `${MOD}V`, onClick: runPaste })
      }
      items.push(
        { type: 'separator' },
        { id: 'select-all', label: 'Select all', shortcut: `${MOD}A`, onClick: selectAll },
        { id: 'auto-arrange', label: 'Auto-arrange', onClick: () => onRequestAutoArrange?.() },
      )
      return items
    }

    const items = []
    if (selectedSet.size >= 2) {
      items.push({
        id: 'group-selected',
        label: 'Group selected',
        onClick: () => createGroupWithName(nextGroupName(groups)),
      })
    }
    items.push({
      id: 'group',
      label: selectedSet.size >= 2 ? 'Move to group…' : 'Group…',
      disabled: !hasSelection,
      children: groupChildren,
    })
    items.push({
      id: 'ungroup',
      label: 'Ungroup',
      disabled: !someGrouped,
      onClick: () => assignToGroup(null),
    })
    items.push({ type: 'separator' })
    items.push(
      { id: 'select-all', label: 'Select all', shortcut: `${MOD}A`, onClick: selectAll },
      { id: 'select-none', label: 'Select none', shortcut: 'Esc', disabled: !hasSelection, onClick: selectNone },
    )
    items.push({ type: 'separator' })
    items.push(
      { id: 'duplicate', label: 'Duplicate', shortcut: `${MOD}D`, disabled: !hasSelection, onClick: runDuplicate },
      { id: 'copy', label: 'Copy', shortcut: `${MOD}C`, disabled: !hasSelection, onClick: runCopy },
    )
    if (clipboardHasItems) {
      items.push({ id: 'paste', label: 'Paste', shortcut: `${MOD}V`, onClick: runPaste })
    }
    items.push({ type: 'separator' })
    if (canRename && renameMenu) {
      const only = selectedList[0]
      items.push({
        id: 'rename-form',
        type: 'form',
        label: 'Rename',
        placeholder: 'Connector name',
        defaultValue: getInstanceNameAt?.(only) ?? '',
        submitLabel: 'Rename',
        onSubmit: (name) => onRequestRename?.(only, name),
      })
    } else {
      items.push({
        id: 'rename',
        label: 'Rename',
        disabled: !canRename,
        keepOpen: true,
        onClick: () => setRenameMenu(true),
      })
    }
    items.push(
      { id: 'front', label: 'Bring to front', disabled: !hasSelection, onClick: bringToFront },
      { id: 'back', label: 'Send to back', disabled: !hasSelection, onClick: sendToBack },
    )
    items.push({ type: 'separator' })
    items.push({ id: 'auto-arrange', label: 'Auto-arrange', onClick: () => onRequestAutoArrange?.() })
    items.push({
      id: 'clear-links',
      label: 'Clear links on selected',
      disabled: !selectedHasLinks,
      onClick: () => onRequestClearLinks?.([...selectedSet]),
    })
    items.push({ type: 'separator' })
    items.push({
      id: 'delete',
      label: 'Delete',
      shortcut: '⌫',
      danger: true,
      disabled: !canDelete,
      onClick: runDelete,
    })
    return items
  }, [
    contextMenu,
    clipboardHasItems,
    runPaste,
    selectAll,
    onRequestAddConnector,
    onRequestAutoArrange,
    selectedSet,
    groups,
    createGroupWithName,
    hasSelection,
    groupChildren,
    someGrouped,
    assignToGroup,
    selectNone,
    runDuplicate,
    runCopy,
    canRename,
    renameMenu,
    selectedList,
    getInstanceNameAt,
    onRequestRename,
    bringToFront,
    sendToBack,
    selectedHasLinks,
    onRequestClearLinks,
    canDelete,
    runDelete,
  ])

  if (!layout) return null

  return (
    <div className="cable-assembly-view" onContextMenu={(e) => e.preventDefault()}>
      <div
        className={`cable-viewport${dragLink ? ' cable-viewport-pin-linking' : ''}${spacePan ? ' cable-viewport-space-pan' : ''}${marquee ? ' cable-viewport-marquee' : ''}`}
        ref={viewportRef}
        onMouseDown={handleMouseDown}
        onContextMenu={handleContextMenu}
        onAuxClick={(e) => { if (e.button === 1) e.preventDefault() }}
      >
        {dragLink && (
          <svg className="cable-drag-overlay" aria-hidden="true">
            <path className="cable-drag-link-path" d={rubberBandPath(dragLink.start, dragLink.cursor)} />
            <circle className="cable-drag-link-node" cx={dragLink.start.x} cy={dragLink.start.y} r="5" />
            <circle className="cable-drag-link-cursor" cx={dragLink.cursor.x} cy={dragLink.cursor.y} r="4.5" />
          </svg>
        )}
        {marquee && marquee.w + marquee.h > 0 && (
          <div
            className="cable-marquee"
            style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
          />
        )}
        <div
          className="cable-world"
          style={{
            width: layout.totalWidth,
            height: layout.totalHeight,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {groupFrames.map((f) => (
            <div
              key={f.id}
              className="assembly-group-frame"
              style={{ left: f.x, top: f.y, width: f.width, height: f.height }}
            >
              <span className="assembly-group-frame-label">{f.name}</span>
            </div>
          ))}

          <svg
            className="cable-wires-svg"
            width={layout.totalWidth}
            height={layout.totalHeight}
            viewBox={`0 0 ${layout.totalWidth} ${layout.totalHeight}`}
          >
            {linkPaths.map(({ start, end, color, stripe, key }) => {
              const d = `M ${start.x} ${start.y} C ${start.x + 50} ${start.y}, ${end.x - 50} ${end.y}, ${end.x} ${end.y}`
              return (
                <g key={key}>
                  <path className="cable-link-path" d={d} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" />
                  {stripe && <path d={d} fill="none" stroke={stripe} strokeWidth="3" strokeDasharray="6 6" pointerEvents="none" />}
                </g>
              )
            })}
          </svg>

          {connectors.map((connector, i) => {
            const height = layout.heights[i]
            const left = layout.xs[i]
            const top = layout.ys[i]
            const isDragging = dragOverride?.index === i
            const isDragSourceCard = dragLink?.fromIndex === i
            const isCardSelected = selectedSet.has(i)
            const isMulti = isCardSelected && selectedSet.size > 1
            const cardZ = (zRank[i] ?? i + 1) + (isCardSelected ? 20 : 0)
            if (!connector) {
              return (
                <div
                  key={i}
                  data-connector-index={i}
                  className={`connector-card connector-card-unknown${isCardSelected ? ' connector-card-selected' : ''}${isMulti ? ' connector-card-multi' : ''}`}
                  style={{ left, top, width: LAYOUT.CARD_WIDTH, height: LAYOUT.HEADER_H + LAYOUT.PAD_Y * 2, zIndex: cardZ }}
                  onClick={(e) => handleCardClick(e, i)}
                  onPointerDownCapture={(e) => handleCardPointerDownCapture(e, i)}
                >
                  <div className="connector-card-header" onMouseDown={(e) => handleCardHeaderMouseDown(e, i)}>
                    <span className="connector-card-type-btn">Connector {i + 1}</span>
                    {i > 0 && (
                      <button
                        type="button"
                        className="connector-card-remove"
                        onClick={() => onRequestRemove(i)}
                        aria-label={`Remove connector ${i + 1}`}
                      >
                        ×
                      </button>
                    )}
                  </div>
                  <p className="connector-card-error">Unknown connector type</p>
                </div>
              )
            }

            const pinNumbers = Array.from({ length: connector.totalPins }, (_, n) => n + 1)
            const instanceName = getInstanceNameAt?.(i) ?? ''
            const displayName = displayConnectorName(connector, instanceName, i)
            const canDragLink = connectors.filter(Boolean).length > 1

            return (
              <div
                key={i}
                data-connector-index={i}
                className={`connector-card ${isDragging ? 'connector-card-dragging' : ''} ${isDragSourceCard ? 'connector-card-link-source' : ''} ${isCardSelected ? 'connector-card-selected' : ''} ${isMulti ? 'connector-card-multi' : ''}`}
                style={{ left, top, width: LAYOUT.CARD_WIDTH, height, zIndex: cardZ }}
                onClick={(e) => handleCardClick(e, i)}
                onPointerDownCapture={(e) => handleCardPointerDownCapture(e, i)}
              >
                <div className="connector-card-header" onMouseDown={(e) => handleCardHeaderMouseDown(e, i)}>
                  <button
                    type="button"
                    className="connector-card-type-btn"
                    onClick={(e) => {
                      if (e.shiftKey || e.metaKey || e.ctrlKey) {
                        e.preventDefault()
                        e.stopPropagation()
                        return
                      }
                      onRequestChangeType(i)
                    }}
                    title={instanceName.trim() ? `${displayName} (${connector.name}) — change type` : 'Change connector type'}
                  >
                    <span className="connector-card-icon">
                      <ConnectorIcon shape={connector.shape ?? 'dsub'} totalPins={connector.totalPins} polarized={connector.polarized} barrel={connector.barrel} layout={connector.layout} rows={connector.rows} rings={connector.rings} keyway={connector.keyway} />
                    </span>
                    <span className="connector-card-index">C{i + 1}</span>
                    <span className="connector-card-label">{displayName}</span>
                  </button>
                  {i > 0 && (
                    <button
                      type="button"
                      className="connector-card-remove"
                      onClick={() => onRequestRemove(i)}
                      aria-label={`Remove connector ${i + 1}`}
                    >
                      ×
                    </button>
                  )}
                </div>
                <div className="connector-card-pins">
                  {pinNumbers.map((pinNumber) => {
                    const state = getPinStateAt(i, pinNumber)
                    const color = state?.color ?? '#6c757d'
                    const label = state?.label ?? `Pin ${pinNumber}`
                    const linkedKey = pinLinks?.[`${i}:${pinNumber}`]
                    const linked = linkedKey
                      ? { connectorIndex: parseInt(linkedKey.split(':')[0], 10), pinNumber: parseInt(linkedKey.split(':')[1], 10) }
                      : null

                    const isSelected =
                      !linkingFrom && !dragLink && selectedPin?.connectorIndex === i && selectedPin?.pinNumber === pinNumber
                    const isClickSource = linkingFrom?.connectorIndex === i && linkingFrom?.pinNumber === pinNumber
                    const isDragSource = dragLink?.fromIndex === i && dragLink?.fromPin === pinNumber
                    const isSource = isClickSource || isDragSource
                    const isBlockedDuringLinking = !!linkingFrom && linkingFrom.connectorIndex === i && !isClickSource
                    const isBlockedDuringDrag = !!dragLink && dragLink.fromIndex === i && !isDragSource
                    const isBlocked = isBlockedDuringLinking || isBlockedDuringDrag
                    const isEligibleTarget =
                      (!!linkingFrom && linkingFrom.connectorIndex !== i) ||
                      (!!dragLink && dragLink.fromIndex !== i)
                    const isDropHover =
                      dragLink?.hoverTarget?.connectorIndex === i && dragLink?.hoverTarget?.pinNumber === pinNumber

                    const rowClass = [
                      'pin-row',
                      isSelected && 'pin-row-selected',
                      isSource && 'pin-row-source',
                      isDragSource && 'pin-row-drag-source',
                      isEligibleTarget && 'pin-row-target',
                      isDropHover && 'pin-row-drop-hover',
                      isBlocked && 'pin-row-blocked',
                    ].filter(Boolean).join(' ')

                    return (
                      <div
                        key={pinNumber}
                        className={rowClass}
                        data-connector-index={i}
                        data-pin-number={pinNumber}
                        onPointerDown={(e) => handlePinPointerDown(e, i, pinNumber, isBlockedDuringLinking)}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          if (skipPinClickRef.current) return
                          if (!isBlockedDuringLinking) onPinClick(i, pinNumber)
                        }}
                        onKeyDown={(e) => handlePinKey(e, i, pinNumber, isBlockedDuringLinking)}
                        role="button"
                        tabIndex={isBlockedDuringLinking ? -1 : 0}
                        aria-label={`${displayName}, Pin ${pinNumber}: ${label}${state?.colorName ? `, ${state.colorName}` : ''}${state?.gauge ? `, ${state.gauge}` : ''}`}
                        aria-pressed={isSelected}
                        aria-disabled={isBlockedDuringLinking}
                      >
                        <span
                          className="pin-row-dot pin-row-dot-left"
                          style={linked && linked.connectorIndex <= i ? { background: color, borderColor: color } : undefined}
                        />
                        <span className="pin-row-index">{pinNumber}</span>
                        <span className="pin-row-label" title={label}>
                          {label}
                          {linked && <span className="pin-row-linked-tag"> → {shortConnectorRef(connectors[linked.connectorIndex], getInstanceNameAt?.(linked.connectorIndex), linked.connectorIndex)}:{linked.pinNumber}</span>}
                        </span>
                        {(state?.gauge || state?.stripe || state?.colorName) && (
                          <span className="pin-row-wire" title={[state?.colorName, state?.gauge].filter(Boolean).join(' · ')}>
                            <span className="pin-row-swatch" style={{ '--wire': color, '--stripe': state?.stripe || color }} aria-hidden="true" />
                            {state?.gauge && <span className="pin-row-gauge">{state.gauge.replace(/\s*AWG$/i, '')}<small>AWG</small></span>}
                          </span>
                        )}
                        <span
                          className="pin-row-dot pin-row-dot-right"
                          style={linked && linked.connectorIndex >= i ? { background: color, borderColor: color } : undefined}
                        />
                        {canDragLink && <span className="pin-link-handle" aria-hidden="true" />}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="cable-zoom-controls">
        <button type="button" onClick={zoomOut} aria-label="Zoom out">−</button>
        <button type="button" onClick={resetView} aria-label="Reset view">{Math.round(zoom * 100)}%</button>
        <button type="button" onClick={zoomIn} aria-label="Zoom in">+</button>
      </div>

      {contextMenu && (
        <AssemblyContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenuItems}
          onClose={closeMenu}
        />
      )}
    </div>
  )
}

export const CableAssemblyView = React.memo(CableAssemblyViewImpl)
