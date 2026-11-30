import React, { useState, useEffect, useId, useMemo } from 'react'
import { COLOR_PRESETS } from '../connectors/config'
import './PinSidePanel.css'

const DEFAULT_COLOR = '#6c757d'
const GAUGE_OPTIONS = ['32 AWG', '30 AWG', '28 AWG', '26 AWG', '24 AWG', '22 AWG', '20 AWG', '18 AWG', '16 AWG', '14 AWG', '12 AWG', '10 AWG']

function PinSidePanelImpl({
  pinNumber,
  pinState,
  onUpdatePin,
  onResetPin,
  onClose,
  /** Cable mode: connectorIndex, other connectors + indices, link helpers */
  connectorIndex,
  connectorName,
  otherConnectors,
  connectorIndices,
  linkedTo,
  linkedToName,
  onRemoveLink,
  onStartLink,
  isLinkingSource,
  onCancelLink,
}) {
  // Pull out primitive fields so the sync effect only re-runs on actual value
  // changes (not on every parent rerender that creates a new pinState object).
  const externalLabel = pinState?.label ?? ''
  const externalColor = pinState?.color ?? DEFAULT_COLOR
  const externalPresetId = pinState?.presetId ?? 'unassigned'
  const externalGauge = pinState?.gauge ?? ''
  const externalStripe = pinState?.stripe ?? ''
  const externalColorName = pinState?.colorName ?? ''

  const [label, setLabel] = useState(externalLabel)
  const [color, setColor] = useState(externalColor)
  const [presetId, setPresetId] = useState(externalPresetId)
  const [gauge, setGauge] = useState(externalGauge)

  // Sync external -> local only on actual primitive changes or when the selected
  // pin/connector context changes. This prevents in-progress edits from being
  // overwritten by an identical-valued rerender.
  useEffect(() => {
    setLabel(externalLabel)
    setColor(externalColor)
    setPresetId(externalPresetId)
    setGauge(externalGauge)
  }, [pinNumber, connectorIndex, externalLabel, externalColor, externalPresetId, externalGauge])

  const commitGauge = () => {
    const trimmed = gauge.trim()
    if (trimmed !== gauge) setGauge(trimmed)
    if (trimmed !== externalGauge) onUpdatePin(pinNumber, { gauge: trimmed })
  }

  const handleStripeToggle = (e) => {
    onUpdatePin(pinNumber, { stripe: e.target.checked ? '#ffffff' : '', colorName: '' })
  }

  const handleStripeChange = (e) => {
    onUpdatePin(pinNumber, { stripe: e.target.value, colorName: '' })
  }

  const applyPreset = (preset) => {
    setPresetId(preset.id)
    setColor(preset.color)
    setLabel(preset.label)
    onUpdatePin(pinNumber, { color: preset.color, presetId: preset.id, label: preset.label, stripe: '', colorName: '' })
  }

  const handleLabelBlur = () => {
    const trimmed = label.trim() || `Pin ${pinNumber}`
    if (trimmed !== label) setLabel(trimmed)
    if (trimmed !== externalLabel) onUpdatePin(pinNumber, { label: trimmed })
  }

  const handleLabelKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur()
    } else if (e.key === 'Escape') {
      setLabel(externalLabel)
      e.currentTarget.blur()
    }
  }

  const handleColorChange = (e) => {
    const value = e.target.value
    setColor(value)
    setPresetId('')
    onUpdatePin(pinNumber, { color: value, presetId: '', colorName: '' })
  }

  const handleHexBlur = () => {
    if (color !== externalColor) {
      onUpdatePin(pinNumber, { color, presetId: presetId || undefined, colorName: '' })
    }
  }

  const handleReset = () => {
    onResetPin(pinNumber)
    onClose()
  }

  const labelId = useId()
  const colorId = useId()
  const gaugeId = useId()
  const gaugeListId = useId()
  const stripeId = useId()

  const pinTitle = useMemo(
    () => (connectorIndex != null
      ? `${connectorName || `Connector ${connectorIndex + 1}`} — Pin ${pinNumber}`
      : `Pin ${pinNumber}`),
    [connectorIndex, connectorName, pinNumber]
  )

  if (pinNumber == null) return null

  return (
    <div className="pin-side-panel">
      <div className="pin-side-panel-header">
        <h3 className="pin-side-panel-title">{pinTitle}</h3>
        <button type="button" className="pin-side-panel-close" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      <div className="pin-side-panel-body">
        <div className="pin-side-panel-field">
          <label htmlFor={labelId}>Label</label>
          <input
            id={labelId}
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={handleLabelBlur}
            onKeyDown={handleLabelKeyDown}
            placeholder={`Pin ${pinNumber}`}
            className="pin-side-panel-input"
          />
        </div>

        <div className="pin-side-panel-field">
          <label>Wire color</label>
          <div className="pin-side-panel-presets">
            {COLOR_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`pin-preset-btn ${presetId === preset.id ? 'pin-preset-active' : ''}`}
                style={{ '--preset-color': preset.color }}
                onClick={() => applyPreset(preset)}
                title={preset.description}
                aria-pressed={presetId === preset.id}
                aria-label={`Apply preset ${preset.label}`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="pin-side-panel-field">
          <label htmlFor={colorId}>Custom color</label>
          <div className="pin-color-row">
            <input
              id={colorId}
              type="color"
              value={color}
              onChange={handleColorChange}
              className="pin-color-picker"
            />
            <input
              type="text"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              onBlur={handleHexBlur}
              className="pin-color-hex"
              aria-label="Custom color hex value"
            />
          </div>
        </div>

        <div className="pin-side-panel-field">
          <label htmlFor={stripeId}>Stripe / tracer</label>
          <div className="pin-color-row">
            <input
              type="checkbox"
              checked={!!externalStripe}
              onChange={handleStripeToggle}
              aria-label="Two-colour wire"
            />
            {externalStripe ? (
              <>
                <input
                  id={stripeId}
                  type="color"
                  value={externalStripe}
                  onChange={handleStripeChange}
                  className="pin-color-picker"
                />
                <span className="pin-wire-swatch" style={{ '--wire': color, '--stripe': externalStripe }} aria-hidden="true" />
              </>
            ) : (
              <span className="pin-side-panel-hint">Solid colour</span>
            )}
          </div>
          {externalColorName && <span className="pin-side-panel-hint">Colour code: {externalColorName}</span>}
        </div>

        <div className="pin-side-panel-field">
          <label htmlFor={gaugeId}>Wire gauge</label>
          <input
            id={gaugeId}
            type="text"
            list={gaugeListId}
            value={gauge}
            onChange={(e) => setGauge(e.target.value)}
            onBlur={commitGauge}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
            placeholder="e.g. 28 AWG"
            className="pin-side-panel-input"
          />
          <datalist id={gaugeListId}>
            {GAUGE_OPTIONS.map((g) => <option key={g} value={g} />)}
          </datalist>
        </div>

        {connectorIndex != null && otherConnectors?.length > 0 && connectorIndices && (
          <div className="pin-side-panel-field pin-link-field">
            <label>Point-to-point link</label>
            {linkedTo != null ? (
              <div className="pin-link-status">
                <span className="pin-link-text">Linked to {linkedToName || `Connector ${linkedTo.connectorIndex + 1}`} pin {linkedTo.pinNumber}</span>
                <button type="button" className="pin-btn pin-btn-unlink" onClick={() => onRemoveLink?.(connectorIndex, pinNumber)}>
                  Unlink
                </button>
              </div>
            ) : isLinkingSource ? (
              <div className="pin-link-status pin-link-active">
                <span className="pin-link-text pin-link-active-text">Click a pin on another connector to link…</span>
                <button type="button" className="pin-btn pin-btn-unlink" onClick={() => onCancelLink?.()}>
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="pin-btn pin-btn-link"
                onClick={() => onStartLink?.(connectorIndex, pinNumber)}
              >
                Link this pin…
              </button>
            )}
          </div>
        )}

        <div className="pin-side-panel-actions">
          <button type="button" className="pin-btn pin-btn-secondary" onClick={handleReset}>
            Reset to default
          </button>
        </div>
      </div>
    </div>
  )
}

export const PinSidePanel = React.memo(PinSidePanelImpl)
