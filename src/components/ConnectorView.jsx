import React from 'react'
import { ConnectorDrawing, ConnectorDrawingDefs, useConnectorDrawingModel } from './ConnectorDrawing'
import { getLabelColor } from '../utils/colorUtils'
import './ConnectorView.css'

const SVG_PADDING = 60

function ConnectorViewImpl({ connector, getPinState, selectedPinNumber, onSelectPin, getLinkInfo, getConnectorRef }) {
  const model = useConnectorDrawingModel(connector)
  if (!connector || !model?.bounds) return null

  const { positions, bounds, circular } = model
  const width = bounds.width + SVG_PADDING * 2
  const height = bounds.height + SVG_PADDING * 2

  return (
    <div className="connector-view">
      <svg
        className="connector-svg"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <ConnectorDrawingDefs prefix="cv" />
        <ConnectorDrawing
          connector={connector}
          model={model}
          getPinState={getPinState}
          getLinkInfo={getLinkInfo}
          selectedPinNumber={selectedPinNumber}
          onSelectPin={onSelectPin}
          interactive
          prefix="cv"
          originX={SVG_PADDING}
          originY={SVG_PADDING}
        />
      </svg>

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
