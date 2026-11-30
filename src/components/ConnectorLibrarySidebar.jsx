import React, { useMemo, useState } from 'react'
import { displayConnectorName } from '../utils/connectorLabels'

const RAIL_KEY = 'loomcraft-sidebar-collapsed'
const DRAG_MIME = 'application/x-loomcraft-connectors'

function Chevron({ dir }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={dir === 'left' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
    </svg>
  )
}

function InlineRename({ value, placeholder, onCommit, className, ariaLabel }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)

  const start = (e) => {
    e.stopPropagation()
    setDraft(value)
    setEditing(true)
  }

  const commit = () => {
    setEditing(false)
    onCommit(draft)
  }

  if (!editing) {
    return (
      <button type="button" className={className} onClick={start} title="Rename" aria-label={ariaLabel}>
        {value || placeholder}
      </button>
    )
  }

  return (
    <input
      className={`${className} connector-library-rename-input`}
      value={draft}
      autoFocus
      aria-label={ariaLabel}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setDraft(value)
          setEditing(false)
        }
      }}
    />
  )
}

function ConnectorRow({
  index,
  type,
  instanceName,
  groupId,
  groups,
  selected,
  onSelect,
  onRename,
  onChangeType,
  onRemove,
  onDragStartRow,
  onDragEndRow,
}) {
  const display = displayConnectorName(type, instanceName, index)
  return (
    <li
      className={`connector-library-item${selected ? ' connector-library-item-selected' : ''}`}
      onClick={(e) => onSelect?.(index, e)}
      draggable={groups.length > 0}
      onDragStart={(e) => onDragStartRow?.(e, index)}
      onDragEnd={onDragEndRow}
      title={groups.length > 0 ? `Drag ${display} onto a group` : undefined}
    >
      <span className="connector-library-item-index">C{index + 1}</span>
      <div className="connector-library-item-main">
        <InlineRename
          value={instanceName}
          placeholder="Name…"
          onCommit={onRename}
          className="connector-library-item-name"
          ariaLabel={`Rename connector ${index + 1}`}
        />
        <button
          type="button"
          className="connector-library-item-type"
          onClick={(e) => { e.stopPropagation(); onChangeType(index) }}
          title="Change connector type"
        >
          {type?.name || 'Unknown type'}
        </button>
      </div>
      {index > 0 && (
        <button
          type="button"
          className="connector-library-item-remove"
          onClick={(e) => { e.stopPropagation(); onRemove(index) }}
          aria-label={`Remove connector ${index + 1}`}
          title="Remove connector"
        >
          ×
        </button>
      )}
    </li>
  )
}

export function ConnectorLibrarySidebar({
  connectors,
  groups,
  getInstanceNameAt,
  getGroupIdAt,
  selectedIndex,
  selectedIndices,
  onSelectConnector,
  onRenameConnector,
  onChangeType,
  onRemove,
  onMoveGroup,
  onAddConnector,
  onAddGroup,
  onRenameGroup,
  onDeleteGroup,
  onAutoArrange,
}) {
  const [collapsed, setCollapsed] = useState({})
  /** Indices being dragged, and the section key under the pointer. */
  const [dragIndices, setDragIndices] = useState(null)
  const [dropKey, setDropKey] = useState(null)

  const handleDragStartRow = (e, index) => {
    const sel = selectedIndices?.length ? selectedIndices : (selectedIndex != null ? [selectedIndex] : [])
    const indices = sel.includes(index) ? sel : [index]
    setDragIndices(indices)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData(DRAG_MIME, JSON.stringify(indices))
    e.dataTransfer.setData('text/plain', indices.map((i) => `C${i + 1}`).join(', '))
  }

  const handleDragEndRow = () => {
    setDragIndices(null)
    setDropKey(null)
  }

  const dropProps = (sectionId) => {
    const key = sectionId ?? '__ungrouped__'
    return {
      onDragOver: (e) => {
        if (!dragIndices && !e.dataTransfer.types.includes(DRAG_MIME)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        if (dropKey !== key) setDropKey(key)
      },
      onDragLeave: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDropKey((k) => (k === key ? null : k))
      },
      onDrop: (e) => {
        e.preventDefault()
        let indices = dragIndices
        try {
          const raw = e.dataTransfer.getData(DRAG_MIME)
          if (raw) indices = JSON.parse(raw)
        } catch {
          /* fall back to in-memory drag state */
        }
        ;(indices || []).forEach((i) => onMoveGroup(i, sectionId ?? null))
        if (sectionId) setCollapsed((prev) => ({ ...prev, [key]: false }))
        handleDragEndRow()
      },
    }
  }
  const [railMode, setRailMode] = useState(() => {
    try {
      return localStorage.getItem(RAIL_KEY) === '1'
    } catch {
      return false
    }
  })

  const toggleRail = () => {
    setRailMode((v) => {
      const next = !v
      try {
        localStorage.setItem(RAIL_KEY, next ? '1' : '0')
      } catch {
        /* private mode / blocked storage: keep in-memory state only */
      }
      return next
    })
  }

  const sections = useMemo(() => {
    const byGroup = groups.map((g) => ({ ...g, indices: [] }))
    const ungrouped = []
    const known = new Set(groups.map((g) => g.id))
    connectors.forEach((_, i) => {
      const gid = getGroupIdAt(i)
      const section = gid && known.has(gid) ? byGroup.find((g) => g.id === gid) : null
      if (section) section.indices.push(i)
      else ungrouped.push(i)
    })
    const list = byGroup.map((g) => ({ id: g.id, name: g.name, indices: g.indices, isGroup: true }))
    list.push({ id: null, name: 'Ungrouped', indices: ungrouped, isGroup: false })
    return list
  }, [connectors, groups, getGroupIdAt])

  const handleAddGroup = () => {
    const existing = groups.filter((g) => /^New group/.test(g.name)).length
    onAddGroup(existing ? `New group ${existing + 1}` : 'New group')
  }

  if (railMode) {
    return (
      <aside className="connector-library-sidebar connector-library-rail" aria-label="Connectors (collapsed)">
        <button
          type="button"
          className="connector-library-collapse"
          onClick={toggleRail}
          aria-expanded={false}
          aria-label="Expand connectors panel"
          title="Expand connectors"
        >
          <Chevron dir="right" />
        </button>
        <ul className="connector-library-rail-list">
          {connectors.map((conn, i) => {
            const isSel = selectedIndices?.length ? selectedIndices.includes(i) : selectedIndex === i
            const name = displayConnectorName(conn, getInstanceNameAt(i), i)
            return (
              <li key={i}>
                <button
                  type="button"
                  className={`connector-library-rail-chip${isSel ? ' is-selected' : ''}`}
                  onClick={(e) => onSelectConnector(i, e)}
                  title={name}
                  aria-label={`Select C${i + 1} ${name}`}
                >
                  C{i + 1}
                </button>
              </li>
            )
          })}
        </ul>
        <button
          type="button"
          className="connector-library-rail-add"
          onClick={() => onAddConnector(null)}
          aria-label="Add connector"
          title="Add connector"
        >
          +
        </button>
      </aside>
    )
  }

  return (
    <aside className="connector-library-sidebar">
      <div className="connector-library-head">
        <h2 className="connector-library-title">Connectors</h2>
        <button
          type="button"
          className="connector-library-collapse"
          onClick={toggleRail}
          aria-expanded={true}
          aria-label="Collapse connectors panel"
          title="Collapse connectors"
        >
          <Chevron dir="left" />
        </button>
      </div>
      <div className="connector-library-sections">
        {groups.length === 0 ? (
          <ul className="connector-library-list">
            {connectors.map((conn, i) => (
              <ConnectorRow
                key={i}
                index={i}
                type={conn}
                instanceName={getInstanceNameAt(i)}
                groupId={getGroupIdAt(i)}
                groups={groups}
                selected={selectedIndices?.length ? selectedIndices.includes(i) : selectedIndex === i}
                onSelect={onSelectConnector}
                onRename={(name) => onRenameConnector(i, name)}
                onChangeType={onChangeType}
                onRemove={onRemove}
              />
            ))}
          </ul>
        ) : (
          sections.map((section) => {
            if (!section.isGroup && section.indices.length === 0 && !dragIndices) return null
            const sectionKey = section.id ?? '__ungrouped__'
            const isCollapsed = !!collapsed[sectionKey]
            const isDropTarget = !!dragIndices && dropKey === sectionKey
            return (
              <section
                key={sectionKey}
                className={`connector-library-group${dragIndices ? ' is-drop-zone' : ''}${isDropTarget ? ' is-drop-target' : ''}`}
                {...dropProps(section.id)}
              >
                <div className="connector-library-group-header">
                  <button
                    type="button"
                    className="connector-library-group-toggle"
                    onClick={() => setCollapsed((prev) => {
                      const key = section.id ?? '__ungrouped__'
                      return { ...prev, [key]: !prev[key] }
                    })}
                    aria-expanded={!isCollapsed}
                  >
                    {isCollapsed ? '▸' : '▾'}
                  </button>
                  {section.isGroup ? (
                    <InlineRename
                      value={section.name}
                      placeholder="Group"
                      onCommit={(name) => onRenameGroup(section.id, name)}
                      className="connector-library-group-name"
                      ariaLabel={`Rename group ${section.name}`}
                    />
                  ) : (
                    <span className="connector-library-group-name connector-library-group-name-static">{section.name}</span>
                  )}
                  <span className="connector-library-group-count">{section.indices.length}</span>
                  {section.isGroup && (
                    <>
                      <button
                        type="button"
                        className="connector-library-group-add"
                        onClick={() => onAddConnector(section.id)}
                        title={`Add connector to ${section.name}`}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className="connector-library-item-remove"
                        onClick={() => onDeleteGroup(section.id)}
                        aria-label={`Delete group ${section.name}`}
                        title="Delete group (connectors become ungrouped)"
                      >
                        ×
                      </button>
                    </>
                  )}
                </div>
                {!isCollapsed && section.indices.length === 0 && (
                  <p className="connector-library-group-empty">Drag connectors here</p>
                )}
                {!isCollapsed && section.indices.length > 0 && (
                  <ul className="connector-library-list">
                    {section.indices.map((i) => (
                      <ConnectorRow
                        key={i}
                        index={i}
                        type={connectors[i]}
                        instanceName={getInstanceNameAt(i)}
                        groupId={getGroupIdAt(i)}
                        groups={groups}
                        selected={selectedIndices?.length ? selectedIndices.includes(i) : selectedIndex === i}
                        onSelect={onSelectConnector}
                        onRename={(name) => onRenameConnector(i, name)}
                        onChangeType={onChangeType}
                        onRemove={onRemove}
                        onDragStartRow={handleDragStartRow}
                        onDragEndRow={handleDragEndRow}
                      />
                    ))}
                  </ul>
                )}
              </section>
            )
          })
        )}
      </div>
      <button type="button" className="connector-library-add" onClick={() => onAddConnector(null)}>
        + Add connector
      </button>
      <button type="button" className="connector-library-add-group" onClick={handleAddGroup}>
        + New group
      </button>
      <button
        type="button"
        className="connector-library-arrange"
        onClick={onAutoArrange}
        title={groups.length ? 'Lay out connectors by group' : 'Lay out connectors by wiring — connected ones grouped together'}
      >
        ⤢ Auto-arrange
      </button>
    </aside>
  )
}
