import React, { useMemo, useRef, useState, useCallback, useEffect } from 'react'
import { ConnectorIcon } from './ConnectorPicker'
import { LAYOUT, cardHeightFor, computeDefaultLayout } from '../connectors/autoLayout'
import { displayConnectorName, shortConnectorRef } from '../utils/connectorLabels'
import './CableAssemblyView.css'

const MIN_ZOOM = 0.4
const MAX_ZOOM = 2.2
const DRAG_LINK_THRESHOLD_PX = 4

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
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
  onSelectConnector,
  onRequestChangeType,
  onRequestRemove,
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
  const viewportRef = useRef(null)
  const panRef = useRef(pan)
  const zoomRef = useRef(zoom)
  const pinWorldPosRef = useRef(null)
  const onLinkPinsRef = useRef(onLinkPins)
  const dragGestureRef = useRef(null)
  const skipPinClickRef = useRef(false)
  const [dragLink, setDragLink] = useState(null) // { fromIndex, fromPin, start, cursor, hoverTarget }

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
      const color = getPinStateAt(ci, pn)?.color ?? '#6c757d'
      paths.push({ start, end, color, key: canon })
    })
    return paths
  }, [layout, pinLinks, connectors, pinWorldPos, getPinStateAt])

  // --- Canvas pan & zoom ---
  const handleWheel = useCallback((e) => {
    e.preventDefault()
    const delta = -e.deltaY * 0.0012
    setZoom((z) => clamp(z + delta, MIN_ZOOM, MAX_ZOOM))
  }, [])

  const handleMouseDown = useCallback((e) => {
    if (dragGestureRef.current || e.target.closest('.connector-card') || e.target.closest('.pin-link-handle') || e.button !== 0) return
    draggingRef.current = true
    lastPosRef.current = { x: e.clientX, y: e.clientY }
    if (viewportRef.current) viewportRef.current.style.cursor = 'grabbing'
  }, [])

  useEffect(() => {
    const handleMove = (e) => {
      if (!draggingRef.current) return
      const dx = e.clientX - lastPosRef.current.x
      const dy = e.clientY - lastPosRef.current.y
      lastPosRef.current = { x: e.clientX, y: e.clientY }
      setPan((p) => ({ x: p.x + dx, y: p.y + dy }))
    }
    const handleUp = () => {
      draggingRef.current = false
      if (viewportRef.current) viewportRef.current.style.cursor = 'grab'
    }
    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    return () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
    }
  }, [])

  // --- Card drag-to-move ---
  const handleCardHeaderMouseDown = useCallback(
    (e, index) => {
      if (e.target.closest('button') || e.button !== 0) return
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
    }
    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    return () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
    }
  }, [zoom, onMoveConnector])

  const zoomIn = () => setZoom((z) => clamp(z * 1.2, MIN_ZOOM, MAX_ZOOM))
  const zoomOut = () => setZoom((z) => clamp(z / 1.2, MIN_ZOOM, MAX_ZOOM))
  const resetView = () => {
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

  if (!layout) return null

  return (
    <div className="cable-assembly-view">
      <div
        className={`cable-viewport${dragLink ? ' cable-viewport-pin-linking' : ''}`}
        ref={viewportRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
      >
        {dragLink && (
          <svg className="cable-drag-overlay" aria-hidden="true">
            <path className="cable-drag-link-path" d={rubberBandPath(dragLink.start, dragLink.cursor)} />
            <circle className="cable-drag-link-node" cx={dragLink.start.x} cy={dragLink.start.y} r="5" />
            <circle className="cable-drag-link-cursor" cx={dragLink.cursor.x} cy={dragLink.cursor.y} r="4.5" />
          </svg>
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
            {linkPaths.map(({ start, end, color, key }) => (
              <path
                key={key}
                className="cable-link-path"
                d={`M ${start.x} ${start.y} C ${start.x + 50} ${start.y}, ${end.x - 50} ${end.y}, ${end.x} ${end.y}`}
                fill="none"
                stroke={color}
                strokeWidth="3"
                strokeLinecap="round"
              />
            ))}
          </svg>

          {connectors.map((connector, i) => {
            const height = layout.heights[i]
            const left = layout.xs[i]
            const top = layout.ys[i]
            const isDragging = dragOverride?.index === i
            const isDragSourceCard = dragLink?.fromIndex === i
            const isCardSelected = selectedConnectorIndex === i
            if (!connector) {
              return (
                <div
                  key={i}
                  className={`connector-card connector-card-unknown${isCardSelected ? ' connector-card-selected' : ''}`}
                  style={{ left, top, width: LAYOUT.CARD_WIDTH, height: LAYOUT.HEADER_H + LAYOUT.PAD_Y * 2 }}
                  onClick={() => onSelectConnector?.(i)}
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
                className={`connector-card ${isDragging ? 'connector-card-dragging' : ''} ${isDragSourceCard ? 'connector-card-link-source' : ''} ${isCardSelected ? 'connector-card-selected' : ''}`}
                style={{ left, top, width: LAYOUT.CARD_WIDTH, height }}
                onClick={(e) => {
                  if (e.target.closest('.pin-row') || e.target.closest('button')) return
                  onSelectConnector?.(i)
                }}
              >
                <div className="connector-card-header" onMouseDown={(e) => handleCardHeaderMouseDown(e, i)}>
                  <button
                    type="button"
                    className="connector-card-type-btn"
                    onClick={() => onRequestChangeType(i)}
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
                        aria-label={`${displayName}, Pin ${pinNumber}: ${label}`}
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
    </div>
  )
}

export const CableAssemblyView = React.memo(CableAssemblyViewImpl)
