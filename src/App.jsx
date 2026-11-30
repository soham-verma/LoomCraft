import React, { useState, useMemo, useCallback, useEffect } from 'react'
import { useCableAssemblyState } from './hooks/useCableAssemblyState'
import { CableAssemblyView } from './components/CableAssemblyView'
import { HarnessRenderView } from './components/HarnessRenderView'
import { PinSidePanel } from './components/PinSidePanel'
import { ConnectorPicker } from './components/ConnectorPicker'
import { ConnectorLibrarySidebar } from './components/ConnectorLibrarySidebar'
import { AssemblyTextEditor } from './components/AssemblyTextEditor'
import { displayConnectorName, shortConnectorRef } from './utils/connectorLabels'
import './App.css'

const VIEW_STORAGE_KEY = 'loomcraft-app-view'

function loadPersistedView() {
  try {
    const raw = localStorage.getItem(VIEW_STORAGE_KEY)
    if (raw === 'render') return 'render'
    if (raw === 'split') return 'split'
    // Legacy Project / Single Connector / cable tab names all map to Assembly.
    if (raw === 'assembly' || raw === 'cable' || raw === 'project' || raw === 'single') return 'assembly'
    return 'assembly'
  } catch {
    return 'assembly'
  }
}

export default function App() {
  const {
    connector,
    connectorTypes,
    connectorGroups,
    addCustomConnector,
    updateCustomConnector,
    deleteCustomConnector,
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
    removeConnectors,
    duplicateConnectors,
    copyConnectors,
    pasteConnectors,
    clipboardHasItems,
    assignConnectorsToGroup,
    clearLinksOnConnectors,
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

  const [mode, setMode] = useState(loadPersistedView)
  const [saveName, setSaveName] = useState('')
  const [showSaveInput, setShowSaveInput] = useState(false)
  const [showSavedList, setShowSavedList] = useState(false)
  const [importError, setImportError] = useState(null)
  const [pickerTarget, setPickerTarget] = useState(null) // null | { mode: 'add' } | { mode: 'change', index }
  const [linkingFrom, setLinkingFrom] = useState(null) // null | { connectorIndex, pinNumber }
  const [selectedConnectorIndex, setSelectedConnectorIndex] = useState(null)
  const [selectedConnectorIndices, setSelectedConnectorIndices] = useState([])
  const fileInputRef = React.useRef(null)

  const isSplit = mode === 'split'
  const isRender = mode === 'render'
  /** Editing chrome (sidebar, YAML, pin panel) shows in Assembly and Split. */
  const isAssembly = mode === 'assembly' || isSplit
  const selectedPin = isAssembly ? selectedCablePin : null

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, mode)
    } catch {
      /* ignore quota / private-mode failures */
    }
  }, [mode])

  // Connector 0 is the base; entries 1..N come from `cableConnectorTypes`.
  const cableConnectorsList = useMemo(
    () => [connector, ...cableConnectorTypes],
    [connector, cableConnectorTypes]
  )

  const effectiveConnectorIndex = selectedPin?.connectorIndex ?? null

  const selectedPinState = useMemo(() => {
    if (selectedPin == null) return null
    return getPinStateAt(selectedPin.connectorIndex, selectedPin.pinNumber)
  }, [selectedPin, getPinStateAt])

  const selectedLink = useMemo(() => {
    if (effectiveConnectorIndex == null || selectedPin == null) return null
    return getLinkedPin(effectiveConnectorIndex, selectedPin.pinNumber)
  }, [effectiveConnectorIndex, selectedPin, getLinkedPin])

  const otherConnectorsForPanel = useMemo(() => {
    if (effectiveConnectorIndex == null) return null
    return cableConnectorsList.filter((_, i) => i !== effectiveConnectorIndex)
  }, [cableConnectorsList, effectiveConnectorIndex])

  const otherConnectorIndices = useMemo(() => {
    if (effectiveConnectorIndex == null) return null
    return cableConnectorsList.map((_, i) => i).filter((i) => i !== effectiveConnectorIndex)
  }, [cableConnectorsList, effectiveConnectorIndex])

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

  const goAssembly = useCallback(() => {
    setMode('assembly')
  }, [])

  const goSplit = useCallback(() => {
    setMode('split')
  }, [])

  const goRender = useCallback(() => {
    setMode('render')
    setSelectedCablePin(null)
    setLinkingFrom(null)
    setSelectedConnectorIndex(null)
    setSelectedConnectorIndices([])
  }, [setSelectedCablePin])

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
        setSelectedConnectorIndices([connectorIndex])
        return
      }
      setSelectedCablePin({ connectorIndex, pinNumber })
      setSelectedConnectorIndex(connectorIndex)
      setSelectedConnectorIndices([connectorIndex])
    },
    [linkingFrom, addLink, setSelectedCablePin]
  )

  const handleStartLink = useCallback(
    (connectorIndex, pinNumber) => {
      setLinkingFrom({ connectorIndex, pinNumber })
      setSelectedCablePin(null)
    },
    [setSelectedCablePin]
  )

  const handleCancelLink = useCallback(() => setLinkingFrom(null), [])

  const handleLinkPins = useCallback(
    (fromIndex, fromPin, toIndex, toPin) => {
      if (fromIndex === toIndex) return
      addLink(fromIndex, fromPin, toIndex, toPin)
      setLinkingFrom(null)
      setSelectedCablePin({ connectorIndex: toIndex, pinNumber: toPin })
      setSelectedConnectorIndex(toIndex)
      setSelectedConnectorIndices([toIndex])
    },
    [addLink, setSelectedCablePin]
  )

  const handleUpdateSelectedPin = useCallback(
    (_pinNum, updates) => {
      if (typeof selectedPin === 'object' && selectedPin) {
        updatePinAt(selectedPin.connectorIndex, selectedPin.pinNumber, updates)
      }
    },
    [selectedPin, updatePinAt]
  )

  const handleResetSelectedPin = useCallback(() => {
    if (typeof selectedPin === 'object' && selectedPin) {
      resetPinAt(selectedPin.connectorIndex, selectedPin.pinNumber)
    }
  }, [selectedPin, resetPinAt])

  const closePanel = useCallback(() => setSelectedCablePin(null), [setSelectedCablePin])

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

  const focusedConnectorIndex = typeof selectedCablePin === 'object' && selectedCablePin != null
    ? selectedCablePin.connectorIndex
    : selectedConnectorIndex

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

  return (
    <div className="app">
      <header className="app-header">
        <h1 className="app-title">LoomCraft</h1>
        <p className="app-subtitle">
          {isRender
            ? 'Finished harness — every connector drawing and every wire, read-only'
            : isSplit
              ? 'Edit on the left, see the finished harness update on the right'
              : 'Build a cable assembly — add connectors, click a pin, then click its match to link them'}
        </p>
        <div className="app-toolbar">
          <div className="mode-toggle-wrap" role="tablist" aria-label="View mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'assembly'}
              aria-pressed={mode === 'assembly'}
              className={`mode-toggle-btn ${mode === 'assembly' ? 'mode-toggle-active' : ''}`}
              onClick={goAssembly}
            >
              Assembly
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSplit}
              aria-pressed={isSplit}
              className={`mode-toggle-btn ${isSplit ? 'mode-toggle-active' : ''}`}
              onClick={goSplit}
            >
              Split
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isRender}
              aria-pressed={isRender}
              className={`mode-toggle-btn ${isRender ? 'mode-toggle-active' : ''}`}
              onClick={goRender}
            >
              Render
            </button>
          </div>

          <div className="toolbar-right-group">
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

            {isAssembly && (
              <button type="button" className="btn-reset-all" onClick={handleResetAllCable}>
                Reset all pins
              </button>
            )}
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

      {isAssembly && linkingFrom && (
        <div className="linking-banner" role="status">
          <span className="linking-banner-dot" aria-hidden />
          <span>Linking mode active — click a target pin on another connector, or press Esc to cancel.</span>
          <span className="linking-banner-src">Source: {connectorRefAt(linkingFrom.connectorIndex)}:P{linkingFrom.pinNumber}</span>
          <button type="button" className="linking-banner-cancel" onClick={handleCancelLink}>Cancel</button>
        </div>
      )}

      <main className="app-main">
        {isAssembly && (
          <ConnectorLibrarySidebar
            connectors={cableConnectorsList}
            groups={assemblyGroups}
            getInstanceNameAt={getInstanceNameAt}
            getGroupIdAt={getGroupIdAt}
            selectedIndex={focusedConnectorIndex}
            selectedIndices={selectedConnectorIndices}
            onSelectConnector={(index, e) => {
              const additive = e?.shiftKey || e?.metaKey || e?.ctrlKey
              if (additive) {
                setSelectedConnectorIndices((prev) => {
                  const next = prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
                  return next.length ? next : [index]
                })
                setSelectedConnectorIndex(index)
                return
              }
              setSelectedConnectorIndex(index)
              setSelectedConnectorIndices([index])
            }}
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
        <div className={`app-canvas${isRender ? ' app-canvas-render' : ''}${isSplit ? ' app-canvas-split' : ''}`}>
          {!isHydrated ? (
            <div className="app-loading" role="status" aria-live="polite">
              <p>Loading assembly…</p>
            </div>
          ) : isRender ? (
            <HarnessRenderView
              connectors={cableConnectorsList}
              getPinStateAt={getPinStateAt}
              pinLinks={pinLinks}
              getInstanceNameAt={getInstanceNameAt}
              getLinkedPin={getLinkedPin}
            />
          ) : (
            <>
              <div className="app-split-pane">
                {cableConnectorsList.some(Boolean) ? (
                  <CableAssemblyView
                    connectors={cableConnectorsList}
                    getPinStateAt={getPinStateAt}
                    pinLinks={pinLinks}
                    selectedPin={selectedCablePin}
                    selectedConnectorIndex={selectedConnectorIndex}
                    selectedIndices={selectedConnectorIndices}
                    onSelectConnector={setSelectedConnectorIndex}
                    onPinClick={handleCablePinClick}
                    onLinkPins={handleLinkPins}
                    linkingFrom={linkingFrom}
                    onRequestChangeType={openChangePicker}
                    onRequestRemove={removeConnector}
                    onRequestRemoveMany={removeConnectors}
                    onRequestAddConnector={openAddPicker}
                    onRequestRename={setConnectorName}
                    onRequestDuplicate={duplicateConnectors}
                    onRequestCopy={copyConnectors}
                    onRequestPaste={pasteConnectors}
                    onRequestAssignGroup={assignConnectorsToGroup}
                    onRequestAddGroup={addAssemblyGroup}
                    onRequestAutoArrange={handleAutoArrange}
                    onRequestClearLinks={clearLinksOnConnectors}
                    clipboardHasItems={clipboardHasItems}
                    onSelectionChange={setSelectedConnectorIndices}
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
                )}
              </div>
              {isSplit && (
                <div className="app-split-pane app-split-pane-render">
                  <HarnessRenderView
                    connectors={cableConnectorsList}
                    getPinStateAt={getPinStateAt}
                    pinLinks={pinLinks}
                    getInstanceNameAt={getInstanceNameAt}
                    getLinkedPin={getLinkedPin}
                    focusPin={selectedCablePin}
                  />
                </div>
              )}
            </>
          )}
        </div>
        {isAssembly && (
          <AssemblyTextEditor
            snapshot={harnessSnapshot}
            selectedDesignator={focusedDesignator}
            customConnectors={customConnectors}
            onApplyDraft={applyHarness}
          />
        )}
        </div>

        {isAssembly && selectedPin != null && (
          <PinSidePanel
            pinNumber={selectedPin.pinNumber}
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
