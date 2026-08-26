import React, { useMemo } from 'react'
import { getPinPositions, getConnectorBounds, pinRadiusFor, getCircularLayout, circularShellPath } from '../connectors/connectorGeometry'
import { getLabelColor } from '../utils/colorUtils'
import './ConnectorView.css'

const SVG_PADDING = 60

function ConnectorViewImpl({ connector, getPinState, selectedPinNumber, onSelectPin, getLinkInfo, getConnectorRef }) {
  // Geometry only depends on the connector identity; memoize so we don't
  // rebuild position arrays on every selection or pin update.
  const { positions, bounds, width, height, shape, pinR, circular } = useMemo(() => {
    if (!connector) return { positions: [], bounds: null, width: 0, height: 0, shape: 'dsub', pinR: 6, circular: null }
    const positions = getPinPositions(connector)
    const bounds = getConnectorBounds(connector)
    const isCircular = connector.shape === 'circular' || connector.layout === 'circular'
    return {
      positions,
      bounds,
      width: bounds.width + SVG_PADDING * 2,
      height: bounds.height + SVG_PADDING * 2,
      shape: connector.shape ?? 'dsub',
      pinR: pinRadiusFor(connector),
      circular: isCircular ? getCircularLayout(connector) : null,
    }
  }, [connector])

  const isBarrel = shape === 'jack35mm' && !!connector?.barrel

  // Contact-band rings for a 3.5mm-style plug (audio jack) — visually distinguishes
  // tip/ring/sleeve segments so the shape reads as "a jack", not a generic pill.
  const jackBands = useMemo(() => {
    if (shape !== 'jack35mm' || isBarrel || positions.length < 2) return []
    const sorted = [...positions].sort((a, b) => a.x - b.x)
    const bands = []
    for (let i = 0; i < sorted.length - 1; i++) {
      bands.push((sorted[i].x + sorted[i + 1].x) / 2)
    }
    return bands
  }, [shape, isBarrel, positions])

  if (!connector || !bounds) return null

  const svgPadding = SVG_PADDING
  const polarized = !!connector.polarized

  const handlePinKey = (e, pinNumber) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelectPin(pinNumber)
    }
  }

  // Triangle shell for 3-pin power: vertices in content coords, then to shell local
  const trianglePath =
    shape === 'power3Triangle' && positions.length === 3
      ? (() => {
          const cx = positions.reduce((s, p) => s + p.x, 0) / 3
          const cy = positions.reduce((s, p) => s + p.y, 0) / 3
          const r = Math.max(...positions.map((p) => Math.hypot(p.x - cx, p.y - cy))) + 14
          const angles = [-90, 150, 30].map((deg) => (deg * Math.PI) / 180)
          const verts = angles.map((a) => ({
            x: cx + r * Math.cos(a) - bounds.x,
            y: cy + r * Math.sin(a) - bounds.y,
          }))
          return `M ${verts[0].x} ${verts[0].y} L ${verts[1].x} ${verts[1].y} L ${verts[2].x} ${verts[2].y} Z`
        })()
      : null

  return (
    <div className="connector-view">
      <svg
        className="connector-svg"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <filter id="pin-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="1" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="shell-gradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#4a5d6f" />
            <stop offset="12%" stopColor="#3d4f5f" />
            <stop offset="100%" stopColor="#242e3a" />
          </linearGradient>
          <radialGradient id="pin-socket-gradient" cx="35%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#0a0e13" />
            <stop offset="70%" stopColor="#161d26" />
            <stop offset="100%" stopColor="#232d38" />
          </radialGradient>
          <radialGradient id="bullet-gradient" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#e8c874" />
            <stop offset="55%" stopColor="#b8944a" />
            <stop offset="100%" stopColor="#6e5527" />
          </radialGradient>
          <linearGradient id="barrel-gradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#c9ccd1" />
            <stop offset="50%" stopColor="#7d828b" />
            <stop offset="100%" stopColor="#4a4e56" />
          </linearGradient>
        </defs>

        {/* Connector shell: dsub, singleRow, jack35mm (pill/barrel), power3Triangle, or xtBullet */}
        <g
          className="connector-shell-group"
          transform={`translate(${svgPadding + bounds.x}, ${svgPadding + bounds.y})`}
        >
          {shape === 'xtBullet' ? (
            <>
              <rect
                className="connector-shell"
                x={0}
                y={0}
                width={bounds.width}
                height={bounds.height}
                rx={10}
                ry={10}
                fill="url(#shell-gradient)"
                stroke="var(--border)"
                strokeWidth="2"
              />
              {positions.map((p) => (
                <circle
                  key={p.pinNumber}
                  cx={p.x - bounds.x}
                  cy={p.y - bounds.y}
                  r={pinR + 3}
                  fill="url(#bullet-gradient)"
                  stroke="#4a3c1c"
                  strokeWidth="1"
                />
              ))}
            </>
          ) : shape === 'jack35mm' ? (
            <>
              {isBarrel ? (
                <>
                  {/* Barrel jack: cylindrical shaft with a solid tip cap on the left */}
                  <rect
                    className="connector-shell"
                    x={bounds.height / 2}
                    y={bounds.height * 0.18}
                    width={bounds.width - bounds.height / 2}
                    height={bounds.height * 0.64}
                    rx={4}
                    fill="url(#barrel-gradient)"
                    stroke="var(--border)"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx={bounds.height / 2}
                    cy={bounds.height / 2}
                    r={bounds.height / 2}
                    fill="url(#barrel-gradient)"
                    stroke="var(--border)"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx={bounds.height / 2}
                    cy={bounds.height / 2}
                    r={bounds.height / 5}
                    fill="#20262e"
                  />
                </>
              ) : (
                <>
                  <rect
                    className="connector-shell"
                    x={0}
                    y={0}
                    width={bounds.width}
                    height={bounds.height}
                    rx={bounds.height / 2}
                    ry={bounds.height / 2}
                    fill="url(#shell-gradient)"
                    stroke="var(--border)"
                    strokeWidth="2"
                  />
                  {/* Contact-band rings between pins so it reads as tip/ring/sleeve */}
                  {jackBands.map((bx, i) => (
                    <line
                      key={i}
                      x1={bx - bounds.x}
                      x2={bx - bounds.x}
                      y1={2}
                      y2={bounds.height - 2}
                      stroke="#0d1117"
                      strokeWidth="2.5"
                      opacity="0.7"
                    />
                  ))}
                  {/* Rounded tip cap on the left end of the plug */}
                  <circle
                    cx={bounds.height / 2}
                    cy={bounds.height / 2}
                    r={bounds.height / 2 - 3}
                    fill="none"
                    stroke="rgba(255,255,255,0.15)"
                    strokeWidth="1.5"
                  />
                </>
              )}
            </>
          ) : shape === 'power3Triangle' && trianglePath ? (
            <path
              className="connector-shell"
              d={trianglePath}
              fill="url(#shell-gradient)"
              stroke="var(--border)"
              strokeWidth="2"
            />
          ) : circular ? (
            <>
              <path
                className="connector-shell"
                d={circularShellPath({
                  cx: circular.cx - bounds.x,
                  cy: circular.cy - bounds.y,
                  shellR: circular.shellR,
                  keyway: circular.keyway
                    ? {
                        x: circular.keyway.x - bounds.x,
                        y: circular.keyway.y - bounds.y,
                        width: circular.keyway.width,
                        height: circular.keyway.height,
                      }
                    : null,
                })}
                fill="url(#shell-gradient)"
                stroke="var(--border)"
                strokeWidth="2"
              />
              {circular.ringRadii.filter((rad) => rad > 0).map((rad, i) => (
                <circle
                  key={i}
                  cx={circular.cx - bounds.x}
                  cy={circular.cy - bounds.y}
                  r={rad}
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="1"
                />
              ))}
            </>
          ) : shape === 'singleRow' ? (
            <rect
              className="connector-shell"
              x={0}
              y={0}
              width={bounds.width}
              height={bounds.height}
              rx={6}
              ry={6}
              fill="url(#shell-gradient)"
              stroke="var(--border)"
              strokeWidth="2"
            />
          ) : (
            <path
              className="connector-shell"
              d={`M 0 4 L ${bounds.width} 4 L ${bounds.width - 8} ${bounds.height - 4} L 8 ${bounds.height - 4} Z`}
              fill="url(#shell-gradient)"
              stroke="var(--border)"
              strokeWidth="2"
            />
          )}
          {/* Top-edge highlight for a beveled, less-flat metal look */}
          {shape === 'dsub' && (
            <path
              d={`M 6 5 L ${bounds.width - 6} 5`}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="1.5"
              fill="none"
            />
          )}
        </g>

        {/* Pins */}
        <g transform={`translate(${svgPadding}, ${svgPadding})`}>
          {positions.map(({ pinNumber, x, y }) => {
            const state = getPinState(pinNumber)
            const color = state?.color ?? '#6c757d'
            const label = state?.label ?? `Pin ${pinNumber}`
            const isSelected = selectedPinNumber === pinNumber
            const linkedTo = getLinkInfo?.(pinNumber) ?? null
            const socketShape = shape !== 'xtBullet'
            // PCB-footprint convention: pin 1 gets a square pad, every other
            // pin is round — the same cue used on the board silkscreen, so it
            // matches how these connectors are actually identified in practice.
            const isPinOneSquare = polarized && pinNumber === 1
            const socketR = pinR + 3
            return (
              <g
                key={pinNumber}
                className="pin-group"
                transform={`translate(${x}, ${y})`}
                onClick={() => onSelectPin(pinNumber)}
                onKeyDown={(e) => handlePinKey(e, pinNumber)}
                role="button"
                tabIndex={0}
                aria-label={`Pin ${pinNumber}: ${label}${isPinOneSquare ? ' (pin 1, square pad)' : ''}${linkedTo ? `, linked to connector ${linkedTo.connectorIndex + 1} pin ${linkedTo.pinNumber}` : ''}`}
                aria-pressed={isSelected}
              >
                <g className="pin-zoom">
                  {socketShape && (
                    isPinOneSquare ? (
                      <rect
                        className="pin-socket"
                        x={-socketR}
                        y={-socketR}
                        width={socketR * 2}
                        height={socketR * 2}
                        rx={3}
                        fill="url(#pin-socket-gradient)"
                      />
                    ) : (
                      <circle
                        className="pin-socket"
                        cx={0}
                        cy={0}
                        r={socketR}
                        fill="url(#pin-socket-gradient)"
                      />
                    )
                  )}
                  {isPinOneSquare ? (
                    <rect
                      className={`pin-circle ${isSelected ? 'pin-selected' : ''}`}
                      x={-pinR}
                      y={-pinR}
                      width={pinR * 2}
                      height={pinR * 2}
                      rx={2}
                      fill={color}
                      stroke={isSelected ? '#fff' : linkedTo ? 'var(--accent)' : 'rgba(0,0,0,0.3)'}
                      strokeWidth={isSelected ? 3 : linkedTo ? 2 : 1}
                      filter={isSelected ? 'url(#pin-glow)' : undefined}
                    />
                  ) : (
                    <circle
                      className={`pin-circle ${isSelected ? 'pin-selected' : ''}`}
                      cx={0}
                      cy={0}
                      r={pinR}
                      fill={color}
                      stroke={isSelected ? '#fff' : linkedTo ? 'var(--accent)' : 'rgba(0,0,0,0.3)'}
                      strokeWidth={isSelected ? 3 : linkedTo ? 2 : 1}
                      filter={isSelected ? 'url(#pin-glow)' : undefined}
                    />
                  )}
                  {linkedTo && !isSelected && (
                    <circle cx={0} cy={0} r={pinR + 4} fill="none" stroke="var(--accent)" strokeWidth="1" opacity="0.6" />
                  )}
                </g>
                <text
                  className="pin-number-label"
                  x={0}
                  y={-pinR - 4 - (shape !== 'xtBullet' ? 2 : 0)}
                  textAnchor="middle"
                  fill="var(--text-muted)"
                >
                  {pinNumber}
                </text>
              </g>
            )
          })}
        </g>
      </svg>

      {/* Pin labels in rows matching connector layout */}
      <div className="connector-labels">
        {[...new Set(positions.map((p) => p.row))].sort((a, b) => a - b).map((row) => (
          <div key={row} className="pin-label-row">
            {positions
              .filter((p) => p.row === row)
              .sort((a, b) => a.pinNumber - b.pinNumber)
              .map(({ pinNumber }) => {
                const state = getPinState(pinNumber)
                const label = state?.label ?? `Pin ${pinNumber}`
                const linkedTo = getLinkInfo?.(pinNumber) ?? null
                return (
                  <div
                    key={pinNumber}
                    className="pin-label-item"
                    style={{
                      marginLeft: circular ? 0 : (row % 2 === 1 ? 12 : 0),
                      color: getLabelColor(state?.color ?? '#6c757d'),
                    }}
                  >
                    <span className="pin-label-num">{pinNumber}</span>
                    <span className="pin-label-text" title={label}>{label}</span>
                    {linkedTo && (
                      <span className="pin-label-link" title={`Linked to connector ${linkedTo.connectorIndex + 1}, pin ${linkedTo.pinNumber}`}>
                        → {getConnectorRef ? getConnectorRef(linkedTo.connectorIndex) : `C${linkedTo.connectorIndex + 1}`}:{linkedTo.pinNumber}
                      </span>
                    )}
                  </div>
                )
              })}
          </div>
        ))}
      </div>
    </div>
  )
}

export const ConnectorView = React.memo(ConnectorViewImpl)
