import React, { useMemo, useState } from 'react'
import { displayConnectorName } from '../utils/connectorLabels'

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
  onMoveGroup,
}) {
  const display = displayConnectorName(type, instanceName, index)
  return (
    <li
      className={`connector-library-item${selected ? ' connector-library-item-selected' : ''}`}
      onClick={(e) => onSelect?.(index, e)}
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
      {groups.length > 0 && (
        <select
          className="connector-library-item-group"
          value={groupId ?? ''}
          onChange={(e) => onMoveGroup(index, e.target.value || null)}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Group for ${display}`}
          title="Move to group"
        >
          <option value="">Ungrouped</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
      )}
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

  return (
    <aside className="connector-library-sidebar">
      <h2 className="connector-library-title">Connectors</h2>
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
                onMoveGroup={onMoveGroup}
              />
            ))}
          </ul>
        ) : (
          sections.map((section) => {
            if (!section.isGroup && section.indices.length === 0) return null
            const isCollapsed = !!collapsed[section.id ?? '__ungrouped__']
            return (
              <section key={section.id ?? '__ungrouped__'} className="connector-library-group">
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
                {!isCollapsed && (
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
                        onMoveGroup={onMoveGroup}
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
