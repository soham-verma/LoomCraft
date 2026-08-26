import React, { useState, useMemo, useEffect, useRef } from 'react'
import { CustomConnectorForm } from './CustomConnectorForm'
import './ConnectorPicker.css'

/** Lightweight, non-geometric icon preview per connector shape — just enough to
 *  recognize the family (and, where relevant, pin-1 orientation) at a glance. */
export function ConnectorIcon({ shape, totalPins, polarized, barrel, layout, rows, rings, keyway }) {
  const rowCount = Array.isArray(rows) && rows.length ? rows.length : 1
  const dotCount = Math.min(totalPins, 6)
  const dots = Array.from({ length: dotCount }, (_, i) => i)

  if (shape === 'circular' || layout === 'circular') {
    const ringCounts = Array.isArray(rings) && rings.length
      ? rings
      : [Math.min(totalPins || 8, 8)]
    const showKeyway = keyway !== false
    const ringRadii = ringCounts.map((count, i) => {
      if (count === 1 && i === 0) return 0
      const idx = ringCounts[0] === 1 ? i : i + 1
      const denom = ringCounts[0] === 1 ? Math.max(ringCounts.length - 1, 1) : ringCounts.length
      return (idx / denom) * 9
    })
    return (
      <svg viewBox="0 0 40 40" className="picker-icon-svg">
        <circle cx="20" cy="20" r="13" fill="none" stroke="currentColor" strokeWidth="2" />
        {showKeyway && (
          <path d="M 17.6 8.4 L 17.6 6.2 L 22.4 6.2 L 22.4 8.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="miter" />
        )}
        {ringCounts.flatMap((count, ringIndex) => {
          const rad = ringRadii[ringIndex]
          const n = Math.min(count, 12)
          if (count === 1 && rad === 0) {
            return [<circle key={`c${ringIndex}`} cx="20" cy="20" r="1.5" fill="currentColor" />]
          }
          const step = (2 * Math.PI) / n
          const isOuter = ringIndex === ringCounts.length - 1
          const start = -Math.PI / 2 - (isOuter ? 0 : step / 2)
          return Array.from({ length: n }, (_, j) => {
            const a = start - j * step
            return (
              <circle
                key={`${ringIndex}-${j}`}
                cx={20 + rad * Math.cos(a)}
                cy={20 + rad * Math.sin(a)}
                r={ringCounts.length > 2 ? 1.05 : 1.3}
                fill="currentColor"
              />
            )
          })
        })}
      </svg>
    )
  }
  if (shape === 'xtBullet') {
    return (
      <svg viewBox="0 0 40 40" className="picker-icon-svg">
        <rect x="6" y="13" width="28" height="14" rx="7" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="15" cy="20" r="3.4" fill="currentColor" opacity="0.8" />
        <circle cx="25" cy="20" r="3.4" fill="currentColor" opacity="0.8" />
      </svg>
    )
  }
  if (shape === 'jack35mm') {
    if (barrel) {
      return (
        <svg viewBox="0 0 40 40" className="picker-icon-svg">
          <circle cx="12" cy="20" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="20" r="2.4" fill="currentColor" />
          <rect x="18" y="15" width="16" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      )
    }
    return (
      <svg viewBox="0 0 40 40" className="picker-icon-svg">
        <rect x="4" y="14" width="32" height="12" rx="6" fill="none" stroke="currentColor" strokeWidth="2" />
        {dots.slice(0, -1).map((i) => (
          <line key={i} x1={12 + i * 6 + 3} x2={12 + i * 6 + 3} y1="15" y2="25" stroke="currentColor" strokeWidth="1.2" opacity="0.6" />
        ))}
      </svg>
    )
  }
  if (shape === 'power3Triangle') {
    return (
      <svg viewBox="0 0 40 40" className="picker-icon-svg">
        <path d="M 20 8 L 32 30 L 8 30 Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="20" cy="16" r="1.6" fill="currentColor" />
        <circle cx="15" cy="25" r="1.6" fill="currentColor" />
        <circle cx="25" cy="25" r="1.6" fill="currentColor" />
      </svg>
    )
  }
  if (shape === 'singleRow') {
    if (rowCount >= 2) {
      const cols = Math.min(5, Math.ceil(Math.min(totalPins, 10) / 2))
      return (
        <svg viewBox="0 0 40 40" className="picker-icon-svg">
          <rect x="4" y="12" width="32" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
          {Array.from({ length: cols }, (_, i) => (
            <g key={i}>
              {polarized && i === 0 ? (
                <rect x={9 + i * 5 - 1.3} y={17 - 1.3} width="2.6" height="2.6" rx="0.4" fill="currentColor" />
              ) : (
                <circle cx={9 + i * 5} cy={17} r="1.1" fill="currentColor" />
              )}
              <circle cx={9 + i * 5} cy={23} r="1.1" fill="currentColor" />
            </g>
          ))}
        </svg>
      )
    }
    return (
      <svg viewBox="0 0 40 40" className="picker-icon-svg">
        <rect x="4" y="15" width="32" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
        {dots.map((i, idx) =>
          polarized && idx === 0 ? (
            <rect key={i} x={9 - 1.4} y={20 - 1.4} width="2.8" height="2.8" rx="0.5" fill="currentColor" />
          ) : (
            <circle key={i} cx={9 + i * 4.5} cy={20} r="1.1" fill="currentColor" />
          )
        )}
      </svg>
    )
  }
  // dsub (default): trapezoid shell with two rows of dots
  return (
    <svg viewBox="0 0 40 40" className="picker-icon-svg">
      <path d="M 6 12 L 34 12 L 31 28 L 9 28 Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      {dots.slice(0, Math.ceil(dotCount / 2)).map((i) => (
        <circle key={`t${i}`} cx={11 + i * 5.5} cy={17} r="1.2" fill="currentColor" />
      ))}
      {dots.slice(Math.ceil(dotCount / 2)).map((i) => (
        <circle key={`b${i}`} cx={13 + (i - Math.ceil(dotCount / 2)) * 5.5} cy={23.5} r="1.2" fill="currentColor" />
      ))}
    </svg>
  )
}

/**
 * Visual connector picker — categorized left-hand filter + searchable grid,
 * plus a custom-connector builder for arbitrary pin counts and layouts.
 */
export function ConnectorPicker({
  open,
  mode,
  connectorTypes,
  groups,
  onSelect,
  onClose,
  onCreateCustom,
  onUpdateCustom,
  onDeleteCustom,
}) {
  const [activeGroup, setActiveGroup] = useState('all')
  const [query, setQuery] = useState('')
  const [view, setView] = useState('browse') // 'browse' | 'create' | 'edit'
  const [editing, setEditing] = useState(null)
  const dialogRef = useRef(null)

  useEffect(() => {
    if (open) {
      setActiveGroup('all')
      setQuery('')
      setView('browse')
      setEditing(null)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        if (view !== 'browse') {
          setView('browse')
          setEditing(null)
        } else {
          onClose()
        }
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, onClose, view])

  const visibleIds = useMemo(() => {
    const q = query.trim().toLowerCase()
    let ids = []
    if (activeGroup === 'all') {
      ids = groups.flatMap((g) => g.ids)
    } else {
      ids = groups.find((g) => g.label === activeGroup)?.ids ?? []
    }
    if (q) {
      ids = ids.filter((id) => connectorTypes[id]?.name?.toLowerCase().includes(q))
    }
    return ids
  }, [activeGroup, query, groups, connectorTypes])

  if (!open) return null

  const browseTitle = mode === 'change' ? 'Change connector type' : 'Add a connector'
  const title = view === 'create' ? 'New custom connector' : view === 'edit' ? 'Edit custom connector' : browseTitle

  const handleSaveCustom = (params) => {
    if (view === 'edit' && editing?.id && onUpdateCustom) {
      const updated = onUpdateCustom(editing.id, params)
      setView('browse')
      setEditing(null)
      if (updated?.id) onSelect(updated.id)
      return
    }
    const created = onCreateCustom?.(params)
    setView('browse')
    setEditing(null)
    if (created?.id) onSelect(created.id)
  }

  const handleDelete = (e, id) => {
    e.stopPropagation()
    if (!onDeleteCustom) return
    if (!window.confirm('Delete this custom connector? Assemblies using it will fall back to DB-9.')) return
    onDeleteCustom(id)
  }

  return (
    <div className="connector-picker-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div
        className={`connector-picker-modal ${view !== 'browse' ? 'connector-picker-modal-form' : ''}`}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="connector-picker-header">
          <h3>{title}</h3>
          {view === 'browse' && (
            <span className="connector-picker-count">{visibleIds.length} match{visibleIds.length === 1 ? '' : 'es'}</span>
          )}
          <button type="button" className="connector-picker-close" onClick={onClose} aria-label="Close">×</button>
        </div>

        {view !== 'browse' ? (
          <CustomConnectorForm
            mode={view}
            initial={view === 'edit' ? editing : null}
            onSave={handleSaveCustom}
            onCancel={() => { setView('browse'); setEditing(null) }}
          />
        ) : (
          <>
            <div className="connector-picker-body">
              <div className="connector-picker-categories">
                <button
                  type="button"
                  className={`connector-picker-cat ${activeGroup === 'all' ? 'connector-picker-cat-active' : ''}`}
                  onClick={() => setActiveGroup('all')}
                >
                  All types
                </button>
                {groups.map((g) => (
                  <button
                    key={g.label}
                    type="button"
                    className={`connector-picker-cat ${activeGroup === g.label ? 'connector-picker-cat-active' : ''}`}
                    onClick={() => setActiveGroup(g.label)}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              <div className="connector-picker-main">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter connectors…"
                  className="connector-picker-search"
                  autoFocus
                />
                <div className="connector-picker-grid">
                  {visibleIds.map((id) => {
                    const c = connectorTypes[id]
                    if (!c) return null
                    return (
                      <div key={id} className="connector-picker-item-wrap">
                        <button
                          type="button"
                          className="connector-picker-item"
                          onClick={() => onSelect(id)}
                        >
                          <span className="connector-picker-icon">
                            <ConnectorIcon
                              shape={c.shape ?? 'dsub'}
                              totalPins={c.totalPins}
                              polarized={c.polarized}
                              barrel={c.barrel}
                              layout={c.layout}
                              rows={c.rows}
                              rings={c.rings}
                              keyway={c.keyway}
                            />
                          </span>
                          <span className="connector-picker-item-name">{c.name}</span>
                          <span className="connector-picker-item-meta">{c.totalPins}-pin{c.custom ? ' · custom' : ''}</span>
                        </button>
                        {c.custom && (
                          <div className="connector-picker-item-actions">
                            <button
                              type="button"
                              className="connector-picker-item-edit"
                              title="Edit custom connector"
                              onClick={(e) => { e.stopPropagation(); setEditing(c); setView('edit') }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="connector-picker-item-delete"
                              title="Delete custom connector"
                              onClick={(e) => handleDelete(e, id)}
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                  {visibleIds.length === 0 && (
                    <p className="connector-picker-empty">
                      {activeGroup === 'Custom'
                        ? 'No custom connectors yet. Create one to get started.'
                        : 'No connectors match that filter.'}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="connector-picker-footer">
              <button type="button" className="custom-form-submit" onClick={() => setView('create')}>
                + New custom connector
              </button>
              <button type="button" className="connector-picker-cancel" onClick={onClose}>Cancel</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
