import React, { useState, useMemo, useCallback, useEffect } from 'react'
import { useCableAssemblyState } from './hooks/useCableAssemblyState'
import { ConnectorView } from './components/ConnectorView'
import { CableAssemblyView } from './components/CableAssemblyView'
import { PinSidePanel } from './components/PinSidePanel'
import { ConnectorPicker } from './components/ConnectorPicker'
import { ConnectorLibrarySidebar } from './components/ConnectorLibrarySidebar'
import { AssemblyTextEditor } from './components/AssemblyTextEditor'
import { displayConnectorName, shortConnectorRef } from './utils/connectorLabels'
import './App.css'

export default function App() {
  const {
    connector,
    connectorTypes,
    connectorGroups,
    addCustomConnector,
    updateCustomConnector,
    deleteCustomConnector,
    selectedPinNumber,
    setSelectedPinNumber,
    isHydrated,
    savedConfigs,
    saveAsConfig,
    loadConfig,
    deleteConfig,
    exportToFile,
    importFromFile,
    cableConnectorTypes,
    getPinStateAt,
    updatePinAt,
    setConnectorTypeAt,
    addConnector,
    removeConnector,
    pinLinks,
    addLink,
    removeLink,
    getLinkedPin,
    selectedCablePin,
    setSelectedCablePin,
    resetAllPinsAt,
    resetPinAt,
    storageError,
    clearStorageError,
    assemblyName,
    setAssemblyName,
    assemblyGroups,
    setConnectorName,
    setConnectorGroup,
    addAssemblyGroup,
    renameAssemblyGroup,
    deleteAssemblyGroup,
    getInstanceNameAt,
    getGroupIdAt,
    positions,
    setConnectorPosition,
    autoArrange,
    applyHarness,
    getGenderAt,
    harnessCables,
    customConnectors,
  } = useCableAssemblyState()

  const [mode, setMode] = useState('single')
  const [projectViewIndex, setProjectViewIndex] = useState(0)
  const [saveName, setSaveName] = useState('')
  const [showSaveInput, setShowSaveInput] = useState(false)
  const [showSavedList, setShowSavedList] = useState(false)
  const [importError, setImportError] = useState(null)
  const [pickerTarget, setPickerTarget] = useState(null) // null | { mode: 'add' } | { mode: 'change', index }
  const [linkingFrom, setLinkingFrom] = useState(null) // null | { connectorIndex, pinNumber }
  const [selectedConnectorIndex, setSelectedConnectorIndex] = useState(null)
  const fileInputRef = React.useRef(null)

  const isCableMode = mode === 'cable'
  const selectedPin = isCableMode ? selectedCablePin : selectedPinNumber

  // Build the cable list once, preserving indices (no filter that could skew links).
  // Connector 0 is the base; entries 1..N come from `cableConnectorTypes` and may be null
  // if a connector type is unknown (renderers handle null gracefully).
  const cableConnectorsList = useMemo(
    () => [connector, ...cableConnectorTypes],
    [connector, cableConnectorTypes]
  )

  // If the connector currently shown in Project view gets removed from the
  // assembly elsewhere, fall back to the base connector.
  useEffect(() => {
    if (projectViewIndex >= cableConnectorsList.length) setProjectViewIndex(0)
  }, [projectViewIndex, cableConnectorsList.length])

  const projectConnector = cableConnectorsList[projectViewIndex] ?? null

  // The connector index a selected pin belongs to, regardless of mode —
  // Assembly mode carries it on the selection object, Project mode always
  // refers to whichever connector is currently being viewed.
  const effectiveConnectorIndex = useMemo(() => {
    if (selectedPin == null) return null
    return isCableMode ? selectedPin.connectorIndex : projectViewIndex
  }, [selectedPin, isCableMode, projectViewIndex])

  const selectedPinState = useMemo(() => {
    if (selectedPin == null) return null
    if (isCableMode) return getPinStateAt(selectedPin.connectorIndex, selectedPin.pinNumber)
    return getPinStateAt(projectViewIndex, selectedPin)
  }, [selectedPin, isCableMode, projectViewIndex, getPinStateAt])

  const selectedLink = useMemo(() => {
    if (effectiveConnectorIndex == null || selectedPin == null) return null
    const pinNumber = typeof selectedPin === 'object' ? selectedPin.pinNumber : selectedPin
    return getLinkedPin(effectiveConnectorIndex, pinNumber)
  }, [effectiveConnectorIndex, selectedPin, getLinkedPin])

  const otherConnectorsForPanel = useMemo(() => {
    if (effectiveConnectorIndex == null) return null
    return cableConnectorsList.filter((_, i) => i !== effectiveConnectorIndex)
  }, [cableConnectorsList, effectiveConnectorIndex])

  const otherConnectorIndices = useMemo(() => {
    if (effectiveConnectorIndex == null) return null
    return cableConnectorsList.map((_, i) => i).filter((i) => i !== effectiveConnectorIndex)
  }, [cableConnectorsList, effectiveConnectorIndex])

  // Esc cancels an in-progress pin link from anywhere on the page.
  useEffect(() => {
    if (!linkingFrom) return
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      if (e.target?.closest?.('textarea, input, select')) return
      setLinkingFrom(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [linkingFrom])

  const handleSaveAs = () => {
    if (saveName.trim()) {
      saveAsConfig(saveName.trim())
      setSaveName('')
      setShowSaveInput(false)
    }
  }

  const handleLoadSelect = (e) => {
    const id = e.target.value
    if (id) {
      loadConfig(id)
      e.target.value = ''
    }
  }

  const handleUploadClick = () => {
    setImportError(null)
    fileInputRef.current?.click()
  }

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    importFromFile(file)
      .then(() => setImportError(null))
      .catch((err) => setImportError(err?.message || 'Failed to import file'))
    e.target.value = ''
  }

  const handleResetAllCable = () => {
    cableConnectorsList.forEach((_, i) => resetAllPinsAt(i))
  }

  // Unified pin click handler for the assembly canvas: either completes an
  // in-progress link (when linkingFrom is set) or opens the inspector.
  const handleCablePinClick = useCallback(
    (connectorIndex, pinNumber) => {
      if (linkingFrom) {
        if (connectorIndex === linkingFrom.connectorIndex && pinNumber === linkingFrom.pinNumber) {
          setLinkingFrom(null)
          return
        }
        if (connectorIndex === linkingFrom.connectorIndex) return
        addLink(linkingFrom.connectorIndex, linkingFrom.pinNumber, connectorIndex, pinNumber)
        setLinkingFrom(null)
        setSelectedCablePin({ connectorIndex, pinNumber })
        setSelectedConnectorIndex(connectorIndex)
        return
      }
      setSelectedCablePin({ connectorIndex, pinNumber })
      setSelectedConnectorIndex(connectorIndex)
    },
    [linkingFrom, addLink, setSelectedCablePin]
  )

  // Starting a link works from either tab: Project view has no canvas of its
  // own to click a target pin on, so kicking off a link there switches into
  // Assembly mode with the source pin already set.
  const handleStartLink = useCallback(
    (connectorIndex, pinNumber) => {
      setLinkingFrom({ connectorIndex, pinNumber })
      setSelectedCablePin(null)
      setSelectedPinNumber(null)
      setMode('cable')
    },
    [setSelectedCablePin, setSelectedPinNumber]
  )

  const handleCancelLink = useCallback(() => setLinkingFrom(null), [])

  // Drag-to-link from the assembly canvas: complete independently of click-to-link
  // so a drag gesture never fights pin selection / linkingFrom.
  const handleLinkPins = useCallback(
    (fromIndex, fromPin, toIndex, toPin) => {
      if (fromIndex === toIndex) return
      addLink(fromIndex, fromPin, toIndex, toPin)
      setLinkingFrom(null)
      setSelectedCablePin({ connectorIndex: toIndex, pinNumber: toPin })
      setSelectedConnectorIndex(toIndex)
    },
    [addLink, setSelectedCablePin]
  )

  const handleUpdateSelectedPin = useCallback(
    (_pinNum, updates) => {
      if (isCableMode && typeof selectedPin === 'object' && selectedPin) {
        updatePinAt(selectedPin.connectorIndex, selectedPin.pinNumber, updates)
      } else if (!isCableMode && selectedPin != null) {
        updatePinAt(projectViewIndex, selectedPin, updates)
      }
    },
    [selectedPin, isCableMode, projectViewIndex, updatePinAt]
  )

  const handleResetSelectedPin = useCallback(() => {
    if (isCableMode && typeof selectedPin === 'object' && selectedPin) {
      resetPinAt(selectedPin.connectorIndex, selectedPin.pinNumber)
    } else if (!isCableMode && selectedPin != null) {
      resetPinAt(projectViewIndex, selectedPin)
    }
  }, [selectedPin, isCableMode, projectViewIndex, resetPinAt])

  const closePanel = useCallback(
    () => (isCableMode ? setSelectedCablePin(null) : setSelectedPinNumber(null)),
    [isCableMode, setSelectedCablePin, setSelectedPinNumber]
  )

  const openAddPicker = useCallback((groupId = null) => setPickerTarget({ mode: 'add', groupId }), [])
  const openChangePicker = useCallback((index) => setPickerTarget({ mode: 'change', index }), [])
  const closePicker = useCallback(() => setPickerTarget(null), [])

  const handlePickerSelect = useCallback(
    (typeId) => {
      if (!pickerTarget) return
      if (pickerTarget.mode === 'add') {
        addConnector(typeId, pickerTarget.groupId ? { groupId: pickerTarget.groupId } : {})
      } else if (pickerTarget.mode === 'change') {
        setConnectorTypeAt(pickerTarget.index, typeId)
        setSelectedCablePin(null)
      }
      setPickerTarget(null)
    },
    [pickerTarget, addConnector, setConnectorTypeAt, setSelectedCablePin]
  )

  const connectorLabelAt = useCallback(
    (i) => displayConnectorName(cableConnectorsList[i], getInstanceNameAt(i), i),
    [cableConnectorsList, getInstanceNameAt]
  )
  const connectorRefAt = useCallback(
    (i) => shortConnectorRef(cableConnectorsList[i], getInstanceNameAt(i), i),
    [cableConnectorsList, getInstanceNameAt]
  )

  const handleAutoArrange = useCallback(() => autoArrange(cableConnectorsList), [autoArrange, cableConnectorsList])

  const focusedConnectorIndex = isCableMode
    ? (typeof selectedCablePin === 'object' && selectedCablePin != null
      ? selectedCablePin.connectorIndex
      : selectedConnectorIndex)
    : null

  const harnessSnapshot = useMemo(() => ({
    assemblyName,
    connectors: cableConnectorsList.map((type, i) => ({
      designator: (getInstanceNameAt(i) || '').trim() || `C${i + 1}`,
      typeName: type?.name || type?.id || 'custom',
      typeId: type?.id,
      subtype: getGenderAt(i),
      pincount: type?.totalPins || 0,
      pinLabels: type
        ? Array.from({ length: type.totalPins }, (_, n) => getPinStateAt(i, n + 1)?.label ?? `Pin ${n + 1}`)
        : [],
    })),
    pinLinks,
    cables: harnessCables,
  }), [assemblyName, cableConnectorsList, getInstanceNameAt, getGenderAt, getPinStateAt, pinLinks, harnessCables])

  const focusedDesignator = focusedConnectorIndex != null
    ? harnessSnapshot.connectors[focusedConnectorIndex]?.designator
    : null

  const projectGetPinState = useCallback(
    (pinNumber) => getPinStateAt(projectViewIndex, pinNumber),
    [getPinStateAt, projectViewIndex]
  )
  const projectGetLinkInfo = useCallback(
    (pinNumber) => getLinkedPin(projectViewIndex, pinNumber),
    [getLinkedPin, projectViewIndex]
  )

  return (
    <div className="app">
      <header className="app-header">
        <h1 className="app-title">LoomCraft</h1>
        <p className="app-subtitle">
          {isCableMode ? 'Build a cable assembly — add connectors, click a pin, then click its match to link them' : 'Click a pin to edit its label and wire color'}
        </p>
        <div className="app-toolbar">
          <div className="mode-toggle-wrap" role="tablist" aria-label="View mode">
            <button
              type="button"
              role="tab"
              aria-selected={!isCableMode}
              aria-pressed={!isCableMode}
              className={`mode-toggle-btn ${!isCableMode ? 'mode-toggle-active' : ''}`}
              onClick={() => { setMode('single'); setSelectedCablePin(null); setLinkingFrom(null) }}
            >
              Project
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isCableMode}
              aria-pressed={isCableMode}
              className={`mode-toggle-btn ${isCableMode ? 'mode-toggle-active' : ''}`}
              onClick={() => { setMode('cable'); setSelectedPinNumber(null) }}
            >
              Assembly
            </button>
          </div>

          <div className="toolbar-right-group">
            {isCableMode ? (
              <div className="assembly-name-wrap">
                <label htmlFor="assembly-name">Assembly</label>
                <input
                  id="assembly-name"
                  type="text"
                  className="assembly-name-input"
                  placeholder="Untitled assembly"
                  value={assemblyName}
                  onChange={(e) => setAssemblyName(e.target.value)}
                />
              </div>
            ) : (
              <div className="connector-select-wrap">
                <label htmlFor="project-connector-switch">Viewing</label>
                {cableConnectorsList.length > 1 && (
                  <select
                    id="project-connector-switch"
                    className="connector-select"
                    value={projectViewIndex}
                    onChange={(e) => { setProjectViewIndex(Number(e.target.value)); setSelectedPinNumber(null) }}
                  >
                    {cableConnectorsList.map((c, i) => (
                      <option key={i} value={i}>C{i + 1} — {connectorLabelAt(i)}</option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  className="btn-change-project-connector"
                  onClick={() => openChangePicker(projectViewIndex)}
                  title="Change connector type"
                >
                  {projectConnector ? connectorLabelAt(projectViewIndex) : 'Unknown type'} · Change…
                </button>
              </div>
            )}

            <button type="button" className="btn-reset-all" onClick={isCableMode ? handleResetAllCable : () => resetAllPinsAt(projectViewIndex)}>
              Reset all pins
            </button>
          </div>

          <div className="save-load-wrap">
            {showSaveInput ? (
              <span className="save-as-inline">
                <input
                  type="text"
                  placeholder="Configuration name"
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSaveAs()}
                  className="save-as-input"
                  autoFocus
                  aria-label="Configuration name"
                />
                <button type="button" className="btn-save-as" onClick={handleSaveAs}>
                  Save
                </button>
                <button type="button" className="btn-cancel" onClick={() => { setShowSaveInput(false); setSaveName('') }}>
                  Cancel
                </button>
              </span>
            ) : (
              <button type="button" className="btn-save-as-toggle" onClick={() => setShowSaveInput(true)}>
                Save as…
              </button>
            )}

            <div className="load-saved-wrap">
              <select
                className="load-saved-select"
                value=""
                onChange={handleLoadSelect}
                aria-label="Load saved configuration"
              >
                <option value="">— Load saved —</option>
                {savedConfigs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.connectorTypeId})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-manage-saved"
                onClick={() => setShowSavedList((v) => !v)}
                title="Manage saved configurations"
                aria-label="Manage saved configurations"
                aria-expanded={showSavedList}
              >
                ⋮
              </button>
            </div>

            <span className="import-export-divider" aria-hidden>|</span>
            <div className="import-export-wrap">
              <button type="button" className="btn-export-json" onClick={exportToFile} title="Download configuration as JSON file">
                Download JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="file-input-hidden"
                aria-hidden
                tabIndex={-1}
              />
              <button type="button" className="btn-import-json" onClick={handleUploadClick} title="Upload a previously exported JSON file">
                Upload JSON
              </button>
            </div>
          </div>
        </div>
        {importError && (
          <p className="import-error" role="alert">
            {importError}
          </p>
        )}
        {storageError && (
          <p className="storage-error" role="alert">
            {storageError}
            <button type="button" className="storage-error-dismiss" onClick={clearStorageError} aria-label="Dismiss storage error">
              ×
            </button>
          </p>
        )}

        {showSavedList && (
          <div className="saved-list-panel">
            <div className="saved-list-header">
              <span>Saved configurations</span>
              <button type="button" className="btn-close-panel" onClick={() => setShowSavedList(false)} aria-label="Close">×</button>
            </div>
            {savedConfigs.length === 0 ? (
              <p className="saved-list-empty">No saved configurations. Use &quot;Save as…&quot; to save the current pin setup.</p>
            ) : (
              <ul className="saved-list">
                {savedConfigs.map((c) => (
                  <li key={c.id} className="saved-list-item">
                    <span className="saved-list-name">{c.name}</span>
                    <span className="saved-list-connector">{c.connectorTypeId}</span>
                    <button type="button" className="btn-load-config" onClick={() => { loadConfig(c.id); setShowSavedList(false); }}>Load</button>
                    <button type="button" className="btn-delete-config" onClick={() => deleteConfig(c.id)}>Delete</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </header>

      {isCableMode && linkingFrom && (
        <div className="linking-banner" role="status">
          <span className="linking-banner-dot" aria-hidden />
          <span>Linking mode active — click a target pin on another connector, or press Esc to cancel.</span>
          <span className="linking-banner-src">Source: {connectorRefAt(linkingFrom.connectorIndex)}:P{linkingFrom.pinNumber}</span>
          <button type="button" className="linking-banner-cancel" onClick={handleCancelLink}>Cancel</button>
        </div>
      )}

      <main className="app-main">
        {isCableMode && (
          <ConnectorLibrarySidebar
            connectors={cableConnectorsList}
            groups={assemblyGroups}
            getInstanceNameAt={getInstanceNameAt}
            getGroupIdAt={getGroupIdAt}
            selectedIndex={focusedConnectorIndex}
            onSelectConnector={setSelectedConnectorIndex}
            onRenameConnector={setConnectorName}
            onChangeType={openChangePicker}
            onRemove={removeConnector}
            onMoveGroup={setConnectorGroup}
            onAddConnector={openAddPicker}
            onAddGroup={addAssemblyGroup}
            onRenameGroup={renameAssemblyGroup}
            onDeleteGroup={deleteAssemblyGroup}
            onAutoArrange={handleAutoArrange}
          />
        )}

        <div className="app-workspace">
        <div className="app-canvas">
          {!isHydrated ? (
            <div className="app-loading" role="status" aria-live="polite">
              <p>Loading connector…</p>
            </div>
          ) : isCableMode ? (
            cableConnectorsList.some(Boolean) ? (
              <CableAssemblyView
                connectors={cableConnectorsList}
                getPinStateAt={getPinStateAt}
                pinLinks={pinLinks}
                selectedPin={selectedCablePin}
                selectedConnectorIndex={focusedConnectorIndex}
                onSelectConnector={setSelectedConnectorIndex}
                onPinClick={handleCablePinClick}
                onLinkPins={handleLinkPins}
                linkingFrom={linkingFrom}
                onRequestChangeType={openChangePicker}
                onRequestRemove={removeConnector}
                positions={positions}
                onMoveConnector={setConnectorPosition}
                getInstanceNameAt={getInstanceNameAt}
                getGroupIdAt={getGroupIdAt}
                groups={assemblyGroups}
              />
            ) : (
              <div className="app-empty" role="status">
                <p>No connectors in this assembly. Add one to get started.</p>
              </div>
            )
          ) : (
            <ConnectorView
              connector={projectConnector}
              getPinState={projectGetPinState}
              selectedPinNumber={selectedPinNumber}
              onSelectPin={setSelectedPinNumber}
              getLinkInfo={projectGetLinkInfo}
              getConnectorRef={connectorRefAt}
            />
          )}
        </div>
        {isCableMode && (
          <AssemblyTextEditor
            snapshot={harnessSnapshot}
            selectedDesignator={focusedDesignator}
            customConnectors={customConnectors}
            onApplyDraft={applyHarness}
          />
        )}
        </div>

        {selectedPin != null && (
          <PinSidePanel
            pinNumber={typeof selectedPin === 'object' ? selectedPin.pinNumber : selectedPin}
            pinState={selectedPinState}
            onUpdatePin={handleUpdateSelectedPin}
            onResetPin={handleResetSelectedPin}
            onClose={closePanel}
            connectorIndex={effectiveConnectorIndex}
            connectorName={effectiveConnectorIndex != null ? connectorLabelAt(effectiveConnectorIndex) : null}
            otherConnectors={otherConnectorsForPanel}
            connectorIndices={otherConnectorIndices}
            linkedTo={selectedLink}
            linkedToName={selectedLink ? connectorLabelAt(selectedLink.connectorIndex) : null}
            onRemoveLink={removeLink}
            onStartLink={handleStartLink}
            onCancelLink={handleCancelLink}
          />
        )}
      </main>

      <ConnectorPicker
        open={pickerTarget != null}
        mode={pickerTarget?.mode}
        connectorTypes={connectorTypes}
        groups={connectorGroups}
        onSelect={handlePickerSelect}
        onClose={closePicker}
        onCreateCustom={addCustomConnector}
        onUpdateCustom={updateCustomConnector}
        onDeleteCustom={deleteCustomConnector}
      />
    </div>
  )
}
