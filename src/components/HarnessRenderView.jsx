import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ConnectorDrawing, ConnectorDrawingDefs } from './ConnectorDrawing'
import { computeHarnessRenderLayout, RENDER_LAYOUT } from '../connectors/autoLayout'
import { displayConnectorName } from '../utils/connectorLabels'
import { panForZoomAround, wheelZoomFactor } from '../utils/viewportZoom'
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

function wireStripe(a, b) {
  const ca = a?.color
  if (ca && ca !== UNASSIGNED) return a?.stripe || null
  return b?.stripe || a?.stripe || null
}

function wireInfo(a, b) {
  const src = a?.color && a.color !== UNASSIGNED ? a : b
  return [src?.colorName, src?.gauge || a?.gauge || b?.gauge].filter(Boolean).join(' · ')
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

function wireSwatchStyle(state) {
  const color = state?.color ?? UNASSIGNED
  return { '--wire': color, '--stripe': state?.stripe || color }
}

function PinDetailsCard({ selected, linked, connectors, getPinStateAt, getInstanceNameAt, onSelect, onClose }) {
  const conn = connectors[selected.ci]
  if (!conn) return null
  const state = getPinStateAt(selected.ci, selected.pn)
  const name = displayConnectorName(conn, getInstanceNameAt?.(selected.ci), selected.ci)
  const isSocket = Array.isArray(conn.socketPins) && conn.socketPins.includes(selected.pn)
  const contact = Array.isArray(conn.socketPins) ? (isSocket ? 'Socket' : 'Pin') : null
  const linkedConn = linked ? connectors[linked.connectorIndex] : null
  const linkedState = linked ? getPinStateAt(linked.connectorIndex, linked.pinNumber) : null
  const linkedName = linkedConn ? displayConnectorName(linkedConn, getInstanceNameAt?.(linked.connectorIndex), linked.connectorIndex) : ''
  const colorText = state?.colorName || (state?.color && state.color !== UNASSIGNED ? state.color : 'Unassigned')

  return (
    <aside className="harness-pin-card" aria-live="polite" onMouseDown={(e) => e.stopPropagation()}>
      <header className="harness-pin-card-head">
        <span className="harness-pin-card-ref">C{selected.ci + 1} · {name} — Pin {selected.pn}</span>
        <button type="button" className="harness-pin-card-close" onClick={onClose} aria-label="Close pin details">×</button>
      </header>
      <div className="harness-pin-card-label">{state?.label ?? `Pin ${selected.pn}`}</div>
      <dl className="harness-pin-card-grid">
        <dt>Wire</dt>
        <dd>
          <span className="harness-pin-card-swatch" style={wireSwatchStyle(state)} aria-hidden="true" />
          {colorText}
        </dd>
        <dt>Gauge</dt>
        <dd>{state?.gauge || '—'}</dd>
        {contact && (<><dt>Contact</dt><dd>{contact}</dd></>)}
        <dt>Connects to</dt>
        <dd>
          {linked && linkedConn ? (
            <button type="button" className="harness-pin-card-link" onClick={() => onSelect(linked.connectorIndex, linked.pinNumber)}>
              C{linked.connectorIndex + 1} · {linkedName} pin {linked.pinNumber}
              {linkedState?.label ? ` (${linkedState.label})` : ''}
            </button>
          ) : (
            'Not connected'
          )}
        </dd>
      </dl>
    </aside>
  )
}

function HarnessRenderViewImpl({
  connectors,
  getPinStateAt,
  pinLinks,
  getInstanceNameAt,
  getLinkedPin,
  /** In split view: the pin selected in the editor, mirrored here. */
  focusPin = null,
  /** Tell the editor which pin was picked here (null when cleared). */
  onPinSelect,
}) {
  const viewportRef = useRef(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const draggingRef = useRef(false)
  const lastPosRef = useRef({ x: 0, y: 0 })
  /** Pixels moved since mousedown — a pan, not a click, once past a few px. */
  const dragDistRef = useRef(0)
  /** Pin whose details card is open: { ci, pn } */
  const [selected, setSelected] = useState(null)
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
        stripe: wireStripe(getPinStateAt(w.ci, w.pn), getPinStateAt(w.cj, w.pn2)),
        info: wireInfo(getPinStateAt(w.ci, w.pn), getPinStateAt(w.cj, w.pn2)),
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
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    zoomAround(wheelZoomFactor(e, rect.height), e.clientX - rect.left, e.clientY - rect.top)
  }, [zoomAround])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [handleWheel])

  const handleMouseDown = useCallback((e) => {
    if (e.button !== 0) return
    draggingRef.current = true
    dragDistRef.current = 0
    lastPosRef.current = { x: e.clientX, y: e.clientY }
    if (viewportRef.current) viewportRef.current.style.cursor = 'grabbing'
  }, [])

  useEffect(() => {
    const handleMove = (e) => {
      if (!draggingRef.current) return
      const dx = e.clientX - lastPosRef.current.x
      const dy = e.clientY - lastPosRef.current.y
      lastPosRef.current = { x: e.clientX, y: e.clientY }
      dragDistRef.current += Math.abs(dx) + Math.abs(dy)
      const nextPan = { x: panRef.current.x + dx, y: panRef.current.y + dy }
      panRef.current = nextPan
      setPan(nextPan)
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

  const selectedRef = useRef(null)
  selectedRef.current = selected

  const selectPin = useCallback((ci, pn) => {
    if (dragDistRef.current > 4) return
    const prev = selectedRef.current
    const next = prev && prev.ci === ci && prev.pn === pn ? null : { ci, pn }
    setSelected(next)
    onPinSelect?.(next ? next.ci : null, next ? next.pn : null)
  }, [onPinSelect])

  const handleViewportClick = useCallback((e) => {
    if (dragDistRef.current > 4) return
    if (e.target.closest?.('.pin-group')) return
    setSelected(null)
    onPinSelect?.(null, null)
  }, [onPinSelect])

  // Mirror the editor's selection (and its clearing) here.
  useEffect(() => {
    setSelected(focusPin ? { ci: focusPin.connectorIndex, pn: focusPin.pinNumber } : null)
  }, [focusPin?.connectorIndex, focusPin?.pinNumber])

  // Drop the selection if its connector or pin no longer exists.
  useEffect(() => {
    if (!selected) return
    const conn = connectors[selected.ci]
    if (!conn || selected.pn > (conn.totalPins ?? 0)) setSelected(null)
  }, [connectors, selected])

  useEffect(() => {
    if (!selected) return
    const onKey = (e) => { if (e.key === 'Escape') setSelected(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected])

  const linkedOfSelected = selected ? getLinkedPin?.(selected.ci, selected.pn) ?? null : null

  const selectedWireKey = useMemo(() => {
    if (!selected || !linkedOfSelected) return null
    return [`${selected.ci}:${selected.pn}`, `${linkedOfSelected.connectorIndex}:${linkedOfSelected.pinNumber}`].sort().join('|')
  }, [selected, linkedOfSelected])

  const highlightedPinFor = (ci) => {
    if (selected?.ci === ci) return selected.pn
    if (linkedOfSelected?.connectorIndex === ci) return linkedOfSelected.pinNumber
    return null
  }

  const zoomIn = () => zoomAroundCenter(1.2)
  const zoomOut = () => zoomAroundCenter(1 / 1.2)

  if (!hasConnectors) {
    return (
      <div className="harness-render-view">
        <div className="harness-render-empty" role="status">
          <p>No connectors to render.</p>
          <p className="harness-render-empty-hint">Add a connector on the left to see it here.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="harness-render-view">
      {!hasWires && (
        <div className="harness-render-banner" role="status">
          {connectors.filter(Boolean).length < 2
            ? 'Single connector — click any pin for its details, or add another connector to start wiring.'
            : 'No connections yet — link pins on the left to see wiring between these connectors.'}
        </div>
      )}
      <div
        className="harness-render-viewport"
        ref={viewportRef}
        onMouseDown={handleMouseDown}
        onClick={handleViewportClick}
        role="region"
        aria-label="Harness drawing of all connectors and wiring — click a pin for details"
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
              {wires.map((w) => {
                const d = wirePath(w.start, w.end, w.bundle)
                return (
                  <g
                    key={w.key}
                    className={selectedWireKey ? (w.key === selectedWireKey ? 'harness-render-wire-active' : 'harness-render-wire-dim') : undefined}
                  >
                    {w.info && <title>{w.info}</title>}
                    <path className="harness-render-wire" d={d} fill="none" stroke={w.color} strokeWidth="2.6" strokeLinecap="round" />
                    {w.stripe && <path className="harness-render-wire" d={d} fill="none" stroke={w.stripe} strokeWidth="2.6" strokeDasharray="5 5" pointerEvents="none" />}
                  </g>
                )
              })}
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
                    interactive
                    selectedPinNumber={highlightedPinFor(cell.index)}
                    onSelectPin={(pinNumber) => selectPin(cell.index, pinNumber)}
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

      {selected && (
        <PinDetailsCard
          selected={selected}
          linked={linkedOfSelected}
          connectors={connectors}
          getPinStateAt={getPinStateAt}
          getInstanceNameAt={getInstanceNameAt}
          onSelect={(ci, pn) => { setSelected({ ci, pn }); onPinSelect?.(ci, pn) }}
          onClose={() => { setSelected(null); onPinSelect?.(null, null) }}
        />
      )}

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
