import React, { useMemo } from 'react'
import { getPinPositions, getConnectorBounds, pinRadiusFor, getCircularLayout, getBodyGeometry } from '../connectors/connectorGeometry'
import { ConnectorBody } from './ConnectorBody'
import './ConnectorView.css'

export function ConnectorDrawingDefs({ prefix = 'cd' }) {
  return (
    <defs>
      <filter id={`${prefix}-pin-glow`} x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur in="SourceGraphic" stdDeviation="1" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <linearGradient id={`${prefix}-shell`} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#5b4d78" />
        <stop offset="12%" stopColor="#46395f" />
        <stop offset="100%" stopColor="#251c39" />
      </linearGradient>
      <radialGradient id={`${prefix}-socket`} cx="35%" cy="35%" r="65%">
        <stop offset="0%" stopColor="#0a0812" />
        <stop offset="70%" stopColor="#17112a" />
        <stop offset="100%" stopColor="#241b3a" />
      </radialGradient>
      <radialGradient id={`${prefix}-bullet`} cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#e8c874" />
        <stop offset="55%" stopColor="#b8944a" />
        <stop offset="100%" stopColor="#6e5527" />
      </radialGradient>
      <linearGradient id={`${prefix}-barrel`} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#c9ccd1" />
        <stop offset="50%" stopColor="#7d828b" />
        <stop offset="100%" stopColor="#4a4e56" />
      </linearGradient>
    </defs>
  )
}

/** Dark or light text, whichever reads better on a solid pin of `hex`. */
function textOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? ''))
  if (!m) return '#fff'
  const n = parseInt(m[1], 16)
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.6 ? '#0b0f14' : '#fff'
}

export function useConnectorDrawingModel(connector) {
  return useMemo(() => {
    if (!connector) return null
    const positions = getPinPositions(connector)
    const bounds = getConnectorBounds(connector)
    const isCircular = connector.shape === 'circular' || connector.layout === 'circular'
    return {
      positions,
      bounds,
      shape: connector.shape ?? 'dsub',
      pinR: pinRadiusFor(connector),
      circular: isCircular ? getCircularLayout(connector) : null,
      socketPins: new Set(Array.isArray(connector.socketPins) ? connector.socketPins : []),
      allSockets: !!connector.mirrored,
      body: getBodyGeometry(connector, positions),
      polarized: !!connector.polarized,
    }
  }, [connector])
}

function ConnectorDrawingImpl({
  connector,
  model: modelProp,
  getPinState,
  getLinkInfo,
  selectedPinNumber = null,
  onSelectPin,
  interactive = false,
  prefix = 'cd',
  originX = 0,
  originY = 0,
}) {
  const computed = useConnectorDrawingModel(connector)
  const model = modelProp || computed
  if (!connector || !model?.bounds) return null

  const { positions, bounds, shape, pinR, circular, polarized } = model
  const socketPins = model.socketPins ?? new Set()
  const body = model.body ?? null
  const numberInside = !!circular

  const handlePinKey = (e, pinNumber) => {
    if (!interactive || !onSelectPin) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelectPin(pinNumber)
    }
  }

  const fill = (id) => `url(#${prefix}-${id})`

  return (
    <g
      className={`connector-drawing${interactive ? '' : ' connector-drawing-readonly'}`}
      transform={`translate(${originX}, ${originY})`}
    >
      {body && <ConnectorBody body={body} fill={fill} />}
      {!body && (
      <g className="connector-shell-group" transform={`translate(${bounds.x}, ${bounds.y})`}>
        {shape === 'singleRow' ? (
          <rect
            className="connector-shell"
            x={0}
            y={0}
            width={bounds.width}
            height={bounds.height}
            rx={6}
            ry={6}
            fill={fill('shell')}
            stroke="var(--border)"
            strokeWidth="2"
          />
        ) : (
          <path
            className="connector-shell"
            d={`M 0 4 L ${bounds.width} 4 L ${bounds.width - 8} ${bounds.height - 4} L 8 ${bounds.height - 4} Z`}
            fill={fill('shell')}
            stroke="var(--border)"
            strokeWidth="2"
          />
        )}
        {shape === 'dsub' && (
          <path
            d={`M 6 5 L ${bounds.width - 6} 5`}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.5"
            fill="none"
          />
        )}
      </g>
      )}

      <g>
        {positions.map(({ pinNumber, x, y }) => {
          const state = getPinState?.(pinNumber)
          const color = state?.color ?? '#6c757d'
          const label = state?.label ?? `Pin ${pinNumber}`
          const isSelected = interactive && selectedPinNumber === pinNumber
          const linkedTo = getLinkInfo?.(pinNumber) ?? null
          const socketShape = shape !== 'xtBullet'
          const isPinOneSquare = polarized && pinNumber === 1
          const isSocketContact = socketPins.has(pinNumber) || model.allSockets
          const lab = body?.labels?.[pinNumber] ?? null
          const inside = numberInside || !!lab?.inside
          const outsideLabel = lab && !lab.inside ? { x: lab.x - x, y: lab.y - y } : null
          const stripe = state?.stripe || null
          const wireInfo = [state?.colorName, state?.gauge].filter(Boolean).join(' · ')
          const socketR = pinR + 3
          const pinProps = interactive
            ? {
                onClick: () => onSelectPin?.(pinNumber),
                onKeyDown: (e) => handlePinKey(e, pinNumber),
                role: 'button',
                tabIndex: 0,
                'aria-pressed': isSelected,
              }
            : { style: { pointerEvents: 'none' } }
          return (
            <g
              key={pinNumber}
              className="pin-group"
              transform={`translate(${x}, ${y})`}
              aria-label={`Pin ${pinNumber}${isSocketContact ? ' (socket)' : ''}: ${label}${wireInfo ? ` (${wireInfo})` : ''}${isPinOneSquare ? ' (pin 1, square pad)' : ''}${linkedTo ? `, linked to connector ${linkedTo.connectorIndex + 1} pin ${linkedTo.pinNumber}` : ''}`}
              {...pinProps}
            >
              <title>{`Pin ${pinNumber}: ${label}${wireInfo ? ` — ${wireInfo}` : ''}`}</title>
              <g className="pin-zoom">
                {body?.style === 'xt' && (
                  <circle cx={0} cy={0} r={body.bulletR} fill={fill('bullet')} stroke="#4a3c1c" strokeWidth="1" />
                )}
                {socketShape && (
                  isPinOneSquare ? (
                    <rect
                      className="pin-socket"
                      x={-socketR}
                      y={-socketR}
                      width={socketR * 2}
                      height={socketR * 2}
                      rx={3}
                      fill={fill('socket')}
                    />
                  ) : (
                    <circle
                      className="pin-socket"
                      cx={0}
                      cy={0}
                      r={socketR}
                      fill={fill('socket')}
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
                    filter={isSelected ? `url(#${prefix}-pin-glow)` : undefined}
                  />
                ) : (
                  <circle
                    className={`pin-circle ${isSelected ? 'pin-selected' : ''}`}
                    cx={0}
                    cy={0}
                    r={isSocketContact ? pinR - 1 : pinR}
                    fill={isSocketContact ? fill('socket') : color}
                    stroke={isSelected ? '#fff' : isSocketContact ? color : linkedTo ? 'var(--accent)' : 'rgba(0,0,0,0.3)'}
                    strokeWidth={isSelected ? 3 : isSocketContact ? 2.5 : linkedTo ? 2 : 1}
                    filter={isSelected ? `url(#${prefix}-pin-glow)` : undefined}
                  />
                )}
                {stripe && !isPinOneSquare && (
                  <path
                    d={`M 0 ${-(isSocketContact ? pinR - 1 : pinR)} A ${isSocketContact ? pinR - 1 : pinR} ${isSocketContact ? pinR - 1 : pinR} 0 0 1 0 ${isSocketContact ? pinR - 1 : pinR} Z`}
                    fill={isSocketContact ? 'none' : stripe}
                    stroke={isSocketContact ? stripe : 'none'}
                    strokeWidth={isSocketContact ? 2.5 : 0}
                    pointerEvents="none"
                  />
                )}
                {linkedTo && !isSelected && (
                  <circle cx={0} cy={0} r={pinR + 4} fill="none" stroke="var(--accent)" strokeWidth="1" opacity="0.6" />
                )}
              </g>
              {outsideLabel && lab.leader && (
                <line
                  x1={lab.leader[0] - x}
                  y1={lab.leader[1] - y}
                  x2={lab.leader[2] - x}
                  y2={lab.leader[3] - y}
                  stroke="var(--text-muted)"
                  strokeWidth="0.8"
                  opacity="0.55"
                  pointerEvents="none"
                />
              )}
              {outsideLabel && lab.leg && (
                <line
                  x1={lab.leg[0] - x}
                  y1={lab.leg[1] - y}
                  x2={lab.leg[2] - x}
                  y2={lab.leg[3] - y}
                  stroke="#b9b3c9"
                  strokeWidth="2"
                  strokeLinecap="round"
                  pointerEvents="none"
                />
              )}
              {outsideLabel && lab.badge && (
                <circle cx={outsideLabel.x} cy={outsideLabel.y} r={7.5} fill="var(--bg-pin)" stroke="var(--border)" strokeWidth="1" pointerEvents="none" />
              )}
              <text
                className={`pin-number-label${inside ? ' pin-number-inside' : ''}`}
                x={outsideLabel ? outsideLabel.x : 0}
                y={outsideLabel ? outsideLabel.y : inside ? 0 : -pinR - 4 - (shape !== 'xtBullet' ? 2 : 0)}
                textAnchor="middle"
                dominantBaseline={outsideLabel || inside ? 'central' : undefined}
                fill={inside ? (isSocketContact || stripe ? '#ffffff' : textOn(color)) : outsideLabel?.badge ? 'var(--text)' : 'var(--text-muted)'}
                stroke={inside && stripe && !isSocketContact ? 'rgba(0,0,0,0.75)' : undefined}
                strokeWidth={inside && stripe && !isSocketContact ? 2 : undefined}
                paintOrder="stroke"
              >
                {pinNumber}
              </text>
            </g>
          )
        })}
      </g>
    </g>
  )
}

export const ConnectorDrawing = React.memo(ConnectorDrawingImpl)
