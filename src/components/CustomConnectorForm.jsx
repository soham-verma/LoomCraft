import React, { useMemo, useState, useEffect } from 'react'
import {
  LAYOUT_PRESETS,
  CIRCULAR_PRESETS,
  SHELL_SHAPES,
  MIN_PINS,
  MAX_PINS,
  MIN_ROWS,
  MAX_ROWS,
  MIN_COLS,
  MAX_COLS,
  MAX_RINGS,
  MAX_PINS_PER_RING,
  buildCustomConnector,
  inferPresetId,
  inferCircularPresetId,
  clampInt,
  normalizeRingsInput,
} from '../connectors/registry'
import {
  getPinPositions,
  getConnectorBounds,
  pinRadiusFor,
  getCircularLayout,
  circularShellPath,
} from '../connectors/connectorGeometry'

function LayoutPreview({ connector }) {
  const { positions, bounds, circular } = useMemo(() => {
    if (!connector) return { positions: [], bounds: null, circular: null }
    const isCircular = connector.shape === 'circular' || connector.layout === 'circular'
    return {
      positions: getPinPositions(connector),
      bounds: getConnectorBounds(connector),
      circular: isCircular ? getCircularLayout(connector) : null,
    }
  }, [connector])

  if (!connector || !bounds) return null
  const pad = 8
  const r = pinRadiusFor(connector)
  const showNumbers = connector.totalPins <= 32
  const width = bounds.width + pad * 2
  const height = bounds.height + pad * 2
  const ox = (v) => pad + v - bounds.x
  const oy = (v) => pad + v - bounds.y

  return (
    <svg
      className="custom-form-preview-svg"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden
    >
      {circular ? (
        <>
          <path
            d={circularShellPath(circular)}
            transform={`translate(${pad - bounds.x}, ${pad - bounds.y})`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            opacity="0.55"
          />
          {circular.ringRadii.filter((rad) => rad > 0).map((rad, i) => (
            <circle
              key={i}
              cx={ox(circular.cx)}
              cy={oy(circular.cy)}
              r={rad}
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
              opacity="0.22"
            />
          ))}
        </>
      ) : connector.shape === 'dsub' ? (
        <path
          d={`M ${pad + 4} ${pad + 6} L ${pad + bounds.width - 4} ${pad + 6} L ${pad + bounds.width - 10} ${pad + bounds.height - 6} L ${pad + 10} ${pad + bounds.height - 6} Z`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          opacity="0.45"
        />
      ) : (
        <rect
          x={pad}
          y={pad}
          width={bounds.width}
          height={bounds.height}
          rx={6}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          opacity="0.45"
        />
      )}
      {positions.map((p) => (
        <g key={p.pinNumber} transform={`translate(${ox(p.x)}, ${oy(p.y)})`}>
          {connector.polarized && p.pinNumber === 1 ? (
            <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={1} fill="currentColor" />
          ) : (
            <circle cx={0} cy={0} r={r} fill="currentColor" />
          )}
          {showNumbers && (
            <text x={0} y={-r - 2} textAnchor="middle" fontSize="7" fill="currentColor" opacity="0.7">
              {p.pinNumber}
            </text>
          )}
        </g>
      ))}
    </svg>
  )
}

const DEFAULT_FORM = {
  name: '',
  totalPins: 50,
  presetId: 'dsub3',
  shape: 'dsub',
  rowCount: 3,
  colCount: 17,
  polarized: false,
  numbering: 'row',
  stagger: true,
  rings: [1, 6, 12],
  keyway: true,
}

function ringLabel(rings, index) {
  if (index === 0 && rings[0] === 1) return 'Center'
  if (index === rings.length - 1 && rings.length > 1) return 'Outer ring'
  if (rings[0] === 1 && index === 1 && rings.length === 3) return 'Inner ring'
  const n = rings[0] === 1 ? index : index + 1
  return `Ring ${n}`
}

export function CustomConnectorForm({ initial, onSave, onCancel, mode = 'create' }) {
  const [name, setName] = useState(DEFAULT_FORM.name)
  const [totalPins, setTotalPins] = useState(DEFAULT_FORM.totalPins)
  const [presetId, setPresetId] = useState(DEFAULT_FORM.presetId)
  const [shape, setShape] = useState(DEFAULT_FORM.shape)
  const [rowCount, setRowCount] = useState(DEFAULT_FORM.rowCount)
  const [colCount, setColCount] = useState(DEFAULT_FORM.colCount)
  const [polarized, setPolarized] = useState(DEFAULT_FORM.polarized)
  const [numbering, setNumbering] = useState(DEFAULT_FORM.numbering)
  const [stagger, setStagger] = useState(DEFAULT_FORM.stagger)
  const [rings, setRings] = useState(DEFAULT_FORM.rings)
  const [keyway, setKeyway] = useState(DEFAULT_FORM.keyway)

  useEffect(() => {
    if (!initial) return
    const preset = inferPresetId(initial)
    const spec = LAYOUT_PRESETS.find((p) => p.id === preset)
    const isCircular = initial.layout === 'circular' || initial.shape === 'circular'
    setName(initial.name ?? '')
    setTotalPins(initial.totalPins ?? 50)
    setPresetId(preset)
    setShape(isCircular ? 'circular' : (initial.shape === 'dsub' ? 'dsub' : 'singleRow'))
    setRowCount(initial.rows?.length ?? spec?.rowCount ?? 2)
    setColCount(initial.colCount ?? (Array.isArray(initial.rows) && initial.rows.length ? Math.max(...initial.rows) : 8))
    setPolarized(!!initial.polarized)
    setNumbering(initial.numbering === 'column' ? 'column' : 'row')
    setStagger(!!initial.stagger)
    setRings(isCircular ? normalizeRingsInput(initial.rings, initial.totalPins) : [1, 6, 12])
    setKeyway(initial.keyway !== false)
  }, [initial])

  const isCircular = shape === 'circular'
  const preset = LAYOUT_PRESETS.find((p) => p.id === presetId) ?? LAYOUT_PRESETS[0]
  const rowCountLocked = !isCircular && preset.rowCount != null
  const effectiveRows = rowCountLocked ? preset.rowCount : clampInt(rowCount, MIN_ROWS, MAX_ROWS, 2)
  const effectiveCols = clampInt(colCount, MIN_COLS, MAX_COLS, 8)
  const effectiveRings = normalizeRingsInput(rings, totalPins)
  const circularPresetId = inferCircularPresetId(effectiveRings)

  const draft = useMemo(
    () =>
      buildCustomConnector({
        id: initial?.id ?? '__preview__',
        name: name.trim() || `${clampInt(isCircular ? effectiveRings.reduce((a, b) => a + b, 0) : totalPins, MIN_PINS, MAX_PINS, 50)}-pin custom`,
        totalPins: isCircular ? effectiveRings.reduce((a, b) => a + b, 0) : totalPins,
        presetId,
        rowCount: effectiveRows,
        colCount: effectiveCols,
        polarized,
        numbering,
        stagger,
        shape,
        layout: isCircular ? 'circular' : preset.layout,
        rings: isCircular ? effectiveRings : undefined,
        keyway: isCircular ? keyway : undefined,
      }),
    [name, totalPins, presetId, effectiveRows, effectiveCols, polarized, numbering, stagger, shape, keyway, effectiveRings, isCircular, preset.layout, initial?.id]
  )

  const handleShape = (next) => {
    setShape(next)
    if (next === 'circular') {
      setPresetId('lemo19')
      setRings([1, 6, 12])
      setKeyway(true)
      setTotalPins(19)
      return
    }
    if (next === 'dsub') {
      setPresetId('dsub3')
      setRowCount(3)
      setColCount(17)
      setTotalPins(50)
      setStagger(true)
      setNumbering('row')
      return
    }
    setPresetId('grid')
    setStagger(false)
    setNumbering('row')
  }

  const handlePreset = (id) => {
    const next = LAYOUT_PRESETS.find((p) => p.id === id)
    setPresetId(id)
    if (!next) return
    if (next.shape === 'circular' || next.layout === 'circular') {
      setShape('circular')
      const nextRings = normalizeRingsInput(next.rings, totalPins)
      setRings(nextRings)
      setKeyway(next.keyway !== false)
      setTotalPins(nextRings.reduce((a, b) => a + b, 0))
      return
    }
    setShape(next.shape === 'dsub' ? 'dsub' : 'singleRow')
    if (next.rowCount) setRowCount(next.rowCount)
    if (next.numbering) setNumbering(next.numbering)
    setStagger(!!next.stagger)
    if (next.polarized) setPolarized(true)
    const rowsN = next.rowCount ?? rowCount
    const colsN = Math.max(effectiveCols, Math.ceil(clampInt(totalPins, MIN_PINS, MAX_PINS, 1) / rowsN))
    setColCount(colsN)
  }

  const handleCircularPreset = (id) => {
    const next = CIRCULAR_PRESETS.find((p) => p.id === id)
    if (!next) return
    if (next.rings) {
      setRings(next.rings)
      setPresetId(id)
      setTotalPins(next.rings.reduce((a, b) => a + b, 0))
    } else {
      const n = clampInt(totalPins, MIN_PINS, MAX_PINS, 8)
      setRings([n])
      setPresetId('circular')
    }
    setKeyway(next.keyway !== false)
  }

  const updateRing = (index, value) => {
    const next = effectiveRings.map((n, i) => (i === index ? clampInt(value, 1, MAX_PINS_PER_RING, n) : n))
    setRings(next)
    setTotalPins(next.reduce((a, b) => a + b, 0))
    setPresetId(inferCircularPresetId(next))
  }

  const addRing = () => {
    if (effectiveRings.length >= MAX_RINGS) return
    const last = effectiveRings[effectiveRings.length - 1]
    const nextCount = Math.min(MAX_PINS_PER_RING, Math.max(3, last * 2))
    const next = [...effectiveRings, nextCount]
    setRings(next)
    setTotalPins(next.reduce((a, b) => a + b, 0))
    setPresetId(inferCircularPresetId(next))
  }

  const removeRing = (index) => {
    if (effectiveRings.length <= 1) return
    const next = effectiveRings.filter((_, i) => i !== index)
    setRings(next)
    setTotalPins(next.reduce((a, b) => a + b, 0))
    setPresetId(inferCircularPresetId(next))
  }

  const toggleCenter = (checked) => {
    let next
    if (checked) {
      next = effectiveRings[0] === 1 ? effectiveRings : [1, ...effectiveRings]
    } else {
      next = effectiveRings[0] === 1 ? (effectiveRings.slice(1).length ? effectiveRings.slice(1) : [6]) : effectiveRings
    }
    setRings(next)
    setTotalPins(next.reduce((a, b) => a + b, 0))
    setPresetId(inferCircularPresetId(next))
  }

  const handleRowsCols = (nextRows, nextCols) => {
    const rowsN = clampInt(nextRows, MIN_ROWS, MAX_ROWS, effectiveRows)
    const colsN = clampInt(nextCols, MIN_COLS, MAX_COLS, effectiveCols)
    setRowCount(rowsN)
    setColCount(colsN)
    setTotalPins(rowsN * colsN)
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    onSave({
      name: name.trim() || draft.name,
      totalPins: draft.totalPins,
      presetId,
      rowCount: effectiveRows,
      colCount: effectiveCols,
      polarized,
      numbering,
      stagger,
      shape,
      layout: draft.layout,
      rings: isCircular ? effectiveRings : undefined,
      keyway: isCircular ? keyway : undefined,
      id: initial?.id,
    })
  }

  const pinsLabel = isCircular
    ? `${draft.totalPins}-pin · circular · ${effectiveRings.join('+')}${keyway ? ' · keyway' : ''}`
    : `${draft.totalPins}-pin · ${effectiveRows} × ${effectiveCols}`

  const gridPresets = LAYOUT_PRESETS.filter((p) => p.layout !== 'circular' && p.shape !== 'circular')

  return (
    <form className="custom-form" onSubmit={handleSubmit}>
      <div className="custom-form-fields">
        <label className="custom-form-field custom-form-span-2">
          <span>Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Lemo 19-pin"
            maxLength={64}
            autoFocus
          />
        </label>

        <label className="custom-form-field">
          <span>Shape</span>
          <select value={shape} onChange={(e) => handleShape(e.target.value)}>
            {SHELL_SHAPES.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>

        {isCircular ? (
          <label className="custom-form-field">
            <span>Ring preset</span>
            <select value={circularPresetId} onChange={(e) => handleCircularPreset(e.target.value)}>
              {CIRCULAR_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
              {!CIRCULAR_PRESETS.some((p) => p.id === circularPresetId) && (
                <option value={circularPresetId}>Custom ({effectiveRings.join('+')})</option>
              )}
            </select>
          </label>
        ) : (
          <label className="custom-form-field">
            <span>Layout</span>
            <select value={presetId} onChange={(e) => handlePreset(e.target.value)}>
              {gridPresets.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </label>
        )}

        {isCircular ? (
          <>
            <div className="custom-form-rings custom-form-span-2">
              <span className="custom-form-rings-label">Pins per ring (center → outer)</span>
              {effectiveRings.map((count, i) => (
                <div key={i} className="custom-form-ring-row">
                  <span>{ringLabel(effectiveRings, i)}</span>
                  <input
                    type="number"
                    min={1}
                    max={MAX_PINS_PER_RING}
                    value={count}
                    onChange={(e) => updateRing(i, e.target.value)}
                    aria-label={ringLabel(effectiveRings, i)}
                  />
                  <button
                    type="button"
                    className="custom-form-ring-remove"
                    onClick={() => removeRing(i)}
                    disabled={effectiveRings.length <= 1}
                    aria-label={`Remove ${ringLabel(effectiveRings, i)}`}
                  >
                    ×
                  </button>
                </div>
              ))}
              <div className="custom-form-ring-actions">
                <button
                  type="button"
                  className="custom-form-ring-add"
                  onClick={addRing}
                  disabled={effectiveRings.length >= MAX_RINGS}
                >
                  + Add ring
                </button>
              </div>
            </div>

            <label className="custom-form-check">
              <input
                type="checkbox"
                checked={effectiveRings[0] === 1}
                onChange={(e) => toggleCenter(e.target.checked)}
              />
              <span>Center pin</span>
            </label>

            <label className="custom-form-check">
              <input
                type="checkbox"
                checked={keyway}
                onChange={(e) => setKeyway(e.target.checked)}
              />
              <span>Keyway notch at 12 o’clock</span>
            </label>
          </>
        ) : (
          <>
            <label className={`custom-form-field ${rowCountLocked ? 'custom-form-field-disabled' : ''}`}>
              <span>Rows ({MIN_ROWS}–{MAX_ROWS})</span>
              <input
                type="number"
                min={MIN_ROWS}
                max={MAX_ROWS}
                value={effectiveRows}
                disabled={rowCountLocked}
                onChange={(e) => handleRowsCols(e.target.value, effectiveCols)}
              />
            </label>

            <label className="custom-form-field">
              <span>Columns ({MIN_COLS}–{MAX_COLS})</span>
              <input
                type="number"
                min={MIN_COLS}
                max={MAX_COLS}
                value={effectiveCols}
                onChange={(e) => handleRowsCols(effectiveRows, e.target.value)}
              />
            </label>

            <label className="custom-form-field">
              <span>Pin count (1–{Math.min(MAX_PINS, effectiveRows * effectiveCols)})</span>
              <input
                type="number"
                min={MIN_PINS}
                max={Math.min(MAX_PINS, effectiveRows * effectiveCols)}
                value={totalPins}
                onChange={(e) => setTotalPins(e.target.value)}
              />
            </label>

            <label className="custom-form-field">
              <span>Pin numbering</span>
              <select value={numbering} onChange={(e) => setNumbering(e.target.value)}>
                <option value="row">Row by row (left to right)</option>
                <option value="column">Column by column (IDC / header)</option>
              </select>
            </label>

            {shape === 'dsub' && (
              <label className="custom-form-check">
                <input
                  type="checkbox"
                  checked={stagger}
                  onChange={(e) => setStagger(e.target.checked)}
                />
                <span>Stagger rows (D-Sub)</span>
              </label>
            )}
          </>
        )}

        <label className="custom-form-check">
          <input
            type="checkbox"
            checked={polarized}
            onChange={(e) => setPolarized(e.target.checked)}
          />
          <span>Polarized (square pin 1)</span>
        </label>
      </div>

      <div className="custom-form-preview">
        <div className="custom-form-preview-meta">{pinsLabel}</div>
        <LayoutPreview connector={draft} />
      </div>

      <div className="custom-form-actions">
        <button type="button" className="connector-picker-cancel" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="custom-form-submit">
          {mode === 'edit' ? 'Save changes' : 'Create & use'}
        </button>
      </div>
    </form>
  )
}
