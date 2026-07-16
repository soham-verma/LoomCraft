import React, { useMemo, useRef, useState, useCallback, useEffect } from 'react'
import { ConnectorIcon } from './ConnectorPicker'
import { LAYOUT, cardHeightFor, computeDefaultLayout } from '../connectors/autoLayout'
import './CableAssemblyView.css'

const MIN_ZOOM = 0.4
const MAX_ZOOM = 2.2

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

function CableAssemblyViewImpl({
  connectors,
  getPinStateAt,
  pinLinks,
  selectedPin,
  onPinClick,
  linkingFrom,
  onRequestChangeType,
  onRequestRemove,
  positions,
  onMoveConnector,
}) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragOverride, setDragOverride] = useState(null) // { index, x, y } — live card drag, raw coords
  const draggingRef = useRef(false)
  const lastPosRef = useRef({ x: 0, y: 0 })
  const cardDragRef = useRef({ index: null, startClientX: 0, startClientY: 0, startPos: { x: 0, y: 0 } })
  const viewportRef = useRef(null)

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
    if (e.target.closest('.connector-card') || e.button !== 0) return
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
        className="cable-viewport"
        ref={viewportRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
      >
        <div
          className="cable-world"
          style={{
            width: layout.totalWidth,
            height: layout.totalHeight,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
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
            if (!connector) {
              return (
                <div
                  key={i}
                  className="connector-card connector-card-unknown"
                  style={{ left, top, width: LAYOUT.CARD_WIDTH, height: LAYOUT.HEADER_H + LAYOUT.PAD_Y * 2 }}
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

            return (
              <div
                key={i}
                className={`connector-card ${isDragging ? 'connector-card-dragging' : ''}`}
                style={{ left, top, width: LAYOUT.CARD_WIDTH, height }}
              >
                <div className="connector-card-header" onMouseDown={(e) => handleCardHeaderMouseDown(e, i)}>
                  <button
                    type="button"
                    className="connector-card-type-btn"
                    onClick={() => onRequestChangeType(i)}
                    title="Change connector type"
                  >
                    <span className="connector-card-icon">
                      <ConnectorIcon shape={connector.shape ?? 'dsub'} totalPins={connector.totalPins} polarized={connector.polarized} barrel={connector.barrel} />
                    </span>
                    <span className="connector-card-index">C{i + 1}</span> {connector.name}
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
                      !linkingFrom && selectedPin?.connectorIndex === i && selectedPin?.pinNumber === pinNumber
                    const isSource = linkingFrom?.connectorIndex === i && linkingFrom?.pinNumber === pinNumber
                    const isBlockedDuringLinking = !!linkingFrom && linkingFrom.connectorIndex === i && !isSource
                    const isEligibleTarget = !!linkingFrom && linkingFrom.connectorIndex !== i

                    const rowClass = [
                      'pin-row',
                      isSelected && 'pin-row-selected',
                      isSource && 'pin-row-source',
                      isEligibleTarget && 'pin-row-target',
                      isBlockedDuringLinking && 'pin-row-blocked',
                    ].filter(Boolean).join(' ')

                    return (
                      <div
                        key={pinNumber}
                        className={rowClass}
                        onClick={() => { if (!isBlockedDuringLinking) onPinClick(i, pinNumber) }}
                        onKeyDown={(e) => handlePinKey(e, i, pinNumber, isBlockedDuringLinking)}
                        role="button"
                        tabIndex={isBlockedDuringLinking ? -1 : 0}
                        aria-label={`Connector ${i + 1}, Pin ${pinNumber}: ${label}`}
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
                          {linked && <span className="pin-row-linked-tag"> → C{linked.connectorIndex + 1}:{linked.pinNumber}</span>}
                        </span>
                        <span
                          className="pin-row-dot pin-row-dot-right"
                          style={linked && linked.connectorIndex >= i ? { background: color, borderColor: color } : undefined}
                        />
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
