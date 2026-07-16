import React, { useState, useMemo, useEffect, useRef } from 'react'
import './ConnectorPicker.css'

/** Lightweight, non-geometric icon preview per connector shape — just enough to
 *  recognize the family (and, where relevant, pin-1 orientation) at a glance. */
export function ConnectorIcon({ shape, totalPins, polarized, barrel }) {
  const dotCount = Math.min(totalPins, 6)
  const dots = Array.from({ length: dotCount }, (_, i) => i)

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
 * Visual connector picker — replaces raw <select> dropdowns for adding a new
 * connector to an assembly or changing an existing slot's type. Categorized
 * left-hand filter + searchable grid of connector types with shape previews.
 */
export function ConnectorPicker({ open, mode, connectorTypes, groups, onSelect, onClose }) {
  const [activeGroup, setActiveGroup] = useState('all')
  const [query, setQuery] = useState('')
  const dialogRef = useRef(null)

  useEffect(() => {
    if (open) {
      setActiveGroup('all')
      setQuery('')
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, onClose])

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

  const title = mode === 'change' ? 'Change connector type' : 'Add a connector'

  return (
    <div className="connector-picker-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="connector-picker-modal" ref={dialogRef} role="dialog" aria-modal="true" aria-label={title}>
        <div className="connector-picker-header">
          <h3>{title}</h3>
          <span className="connector-picker-count">{visibleIds.length} match{visibleIds.length === 1 ? '' : 'es'}</span>
          <button type="button" className="connector-picker-close" onClick={onClose} aria-label="Close">×</button>
        </div>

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
                  <button
                    key={id}
                    type="button"
                    className="connector-picker-item"
                    onClick={() => onSelect(id)}
                  >
                    <span className="connector-picker-icon">
                      <ConnectorIcon shape={c.shape ?? 'dsub'} totalPins={c.totalPins} polarized={c.polarized} barrel={c.barrel} />
                    </span>
                    <span className="connector-picker-item-name">{c.name}</span>
                    <span className="connector-picker-item-meta">{c.totalPins}-pin</span>
                  </button>
                )
              })}
              {visibleIds.length === 0 && (
                <p className="connector-picker-empty">No connectors match that filter.</p>
              )}
            </div>
          </div>
        </div>

        <div className="connector-picker-footer">
          <button type="button" className="connector-picker-cancel" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  )
}
