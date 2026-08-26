import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ConnectorDrawing, ConnectorDrawingDefs } from './ConnectorDrawing'
import { computeHarnessRenderLayout, RENDER_LAYOUT } from '../connectors/autoLayout'
import { displayConnectorName } from '../utils/connectorLabels'
import './HarnessRenderView.css'

const MIN_ZOOM = 0.25
const MAX_ZOOM = 2.4
const UNASSIGNED = '#6c757d'

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

function uniqueWires(pinLinks, connectorCount) {
  const seen = new Set()
  const wires = []
  Object.entries(pinLinks || {}).forEach(([key, value]) => {
    if (typeof key !== 'string' || typeof value !== 'string') return
    const canon = [key, value].sort().join('|')
    if (seen.has(canon)) return
    seen.add(canon)
    const [ci, pn] = key.split(':').map(Number)
    const [cj, pn2] = value.split(':').map(Number)
    if (!Number.isFinite(ci) || !Number.isFinite(cj)) return
    if (ci < 0 || cj < 0 || ci >= connectorCount || cj >= connectorCount) return
    if (ci === cj && pn === pn2) return
    wires.push({ ci, pn, cj, pn2, key: canon })
  })
  return wires
}

function wireColor(a, b) {
  const ca = a?.color
  const cb = b?.color
  if (ca && ca !== UNASSIGNED) return ca
  if (cb && cb !== UNASSIGNED) return cb
  return ca || cb || UNASSIGNED
}

function pinWorld(cell, pinNumber) {
  const pin = cell.pinPositions.find((p) => p.pinNumber === pinNumber)
  if (!pin) return null
  return { x: cell.originX + pin.x, y: cell.originY + pin.y }
}

function wirePath(start, end, bundle) {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const dist = Math.hypot(dx, dy) || 1
  const k = Math.min(90, Math.max(40, dist * 0.32))
  const bump = ((bundle % 7) - 3) * 10
  if (Math.abs(dx) >= Math.abs(dy)) {
    const dir = dx >= 0 ? 1 : -1
    return `M ${start.x} ${start.y} C ${start.x + dir * k} ${start.y + bump}, ${end.x - dir * k} ${end.y + bump}, ${end.x} ${end.y}`
  }
  const dir = dy >= 0 ? 1 : -1
  return `M ${start.x} ${start.y} C ${start.x + bump} ${start.y + dir * k}, ${end.x + bump} ${end.y - dir * k}, ${end.x} ${end.y}`
}

function HarnessRenderViewImpl({
  connectors,
  getPinStateAt,
  pinLinks,
  getInstanceNameAt,
  getLinkedPin,
}) {
  const viewportRef = useRef(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const draggingRef = useRef(false)
  const lastPosRef = useRef({ x: 0, y: 0 })
  const zoomRef = useRef(zoom)
  const panRef = useRef(pan)
  zoomRef.current = zoom
  panRef.current = pan

  const layout = useMemo(
    () => computeHarnessRenderLayout(connectors, pinLinks),
    [connectors, pinLinks]
  )

  const wires = useMemo(() => {
    const list = uniqueWires(pinLinks, connectors.length)
    return list.map((w, i) => {
      const from = layout.cells[w.ci]
      const to = layout.cells[w.cj]
      if (!from || !to) return null
      const start = pinWorld(from, w.pn)
      const end = pinWorld(to, w.pn2)
      if (!start || !end) return null
      return {
        ...w,
        start,
        end,
        color: wireColor(getPinStateAt(w.ci, w.pn), getPinStateAt(w.cj, w.pn2)),
        bundle: i,
      }
    }).filter(Boolean)
  }, [pinLinks, connectors.length, layout.cells, getPinStateAt])

  const hasConnectors = connectors.some(Boolean)
  const hasWires = wires.length > 0

  const fitToView = useCallback(() => {
    const el = viewportRef.current
    if (!el) return
    const { clientWidth: vw, clientHeight: vh } = el
    if (vw < 8 || vh < 8) return
    const pad = 36
    const zw = (vw - pad * 2) / Math.max(layout.totalWidth, 1)
    const zh = (vh - pad * 2) / Math.max(layout.totalHeight, 1)
    const nextZoom = clamp(Math.min(zw, zh, 1.25), MIN_ZOOM, MAX_ZOOM)
    setZoom(nextZoom)
    setPan({
      x: (vw - layout.totalWidth * nextZoom) / 2,
      y: (vh - layout.totalHeight * nextZoom) / 2,
    })
  }, [layout.totalWidth, layout.totalHeight])

  useEffect(() => {
    fitToView()
  }, [fitToView, connectors.length, wires.length])

  useEffect(() => {
    const el = viewportRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => fitToView())
    ro.observe(el)
    return () => ro.disconnect()
  }, [fitToView])

  const handleWheel = useCallback((e) => {
    e.preventDefault()
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const delta = -e.deltaY * 0.0012
    setZoom((z) => {
      const next = clamp(z + delta, MIN_ZOOM, MAX_ZOOM)
      const wx = (mx - panRef.current.x) / z
      const wy = (my - panRef.current.y) / z
      setPan({ x: mx - wx * next, y: my - wy * next })
      return next
    })
  }, [])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [handleWheel])

  const handleMouseDown = useCallback((e) => {
    if (e.button !== 0) return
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

  const zoomIn = () => setZoom((z) => clamp(z * 1.2, MIN_ZOOM, MAX_ZOOM))
  const zoomOut = () => setZoom((z) => clamp(z / 1.2, MIN_ZOOM, MAX_ZOOM))

  if (!hasConnectors) {
    return (
      <div className="harness-render-view">
        <div className="harness-render-empty" role="status">
          <p>No connectors to render.</p>
          <p className="harness-render-empty-hint">Add connectors in Assembly, then come back to see the harness.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="harness-render-view">
      {!hasWires && (
        <div className="harness-render-banner" role="status">
          No connections yet — link pins in Assembly to see wiring between these connectors.
        </div>
      )}
      <div
        className="harness-render-viewport"
        ref={viewportRef}
        onMouseDown={handleMouseDown}
        role="img"
        aria-label="Harness drawing of all connectors and wiring"
      >
        <div
          className="harness-render-world"
          style={{
            width: layout.totalWidth,
            height: layout.totalHeight,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          <svg
            className="harness-render-svg"
            width={layout.totalWidth}
            height={layout.totalHeight}
            viewBox={`0 0 ${layout.totalWidth} ${layout.totalHeight}`}
          >
            <ConnectorDrawingDefs prefix="hr" />
            <g className="harness-render-wires">
              {wires.map((w) => (
                <path
                  key={w.key}
                  className="harness-render-wire"
                  d={wirePath(w.start, w.end, w.bundle)}
                  fill="none"
                  stroke={w.color}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              ))}
            </g>
            {layout.cells.map((cell) => {
              if (!cell.connector) {
                return (
                  <g key={cell.index} transform={`translate(${cell.x}, ${cell.y})`}>
                    <rect
                      x={0}
                      y={0}
                      width={cell.width}
                      height={cell.height - RENDER_LAYOUT.LABEL_H}
                      rx="8"
                      fill="var(--bg-panel)"
                      stroke="#dc3545"
                    />
                    <text
                      x={cell.width / 2}
                      y={(cell.height - RENDER_LAYOUT.LABEL_H) / 2}
                      textAnchor="middle"
                      fill="#ffb4b4"
                      fontSize="11"
                    >
                      Unknown type
                    </text>
                  </g>
                )
              }
              const name = displayConnectorName(cell.connector, getInstanceNameAt?.(cell.index), cell.index)
              return (
                <g key={cell.index}>
                  <ConnectorDrawing
                    connector={cell.connector}
                    getPinState={(pinNumber) => getPinStateAt(cell.index, pinNumber)}
                    getLinkInfo={(pinNumber) => getLinkedPin?.(cell.index, pinNumber)}
                    interactive={false}
                    prefix="hr"
                    originX={cell.originX}
                    originY={cell.originY}
                  />
                  <text
                    className="harness-render-label"
                    x={cell.x + cell.width / 2}
                    y={cell.y + cell.height - 10}
                    textAnchor="middle"
                  >
                    C{cell.index + 1} · {name}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      </div>

      <div className="harness-render-zoom">
        <button type="button" onClick={zoomOut} aria-label="Zoom out">−</button>
        <button type="button" onClick={fitToView} aria-label="Zoom to fit" title="Zoom to fit">
          Fit {Math.round(zoom * 100)}%
        </button>
        <button type="button" onClick={zoomIn} aria-label="Zoom in">+</button>
      </div>
    </div>
  )
}

export const HarnessRenderView = React.memo(HarnessRenderViewImpl)
