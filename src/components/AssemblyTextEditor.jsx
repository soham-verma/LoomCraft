import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  EXAMPLE_YAML,
  HARNESS_YAML_HINT,
  findConnectorBlock,
  parseHarnessYaml,
  serializeHarnessYaml,
} from '../utils/harnessYaml'
import './AssemblyTextEditor.css'

const APPLY_DEBOUNCE_MS = 200

const HIDDEN_KEY = 'loomcraft-yaml-hidden'

function EyeIcon({ off }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  )
}

export function AssemblyTextEditor({
  snapshot,
  selectedDesignator,
  customConnectors,
  onApplyDraft,
}) {
  const [text, setText] = useState(() => serializeHarnessYaml(snapshot) || EXAMPLE_YAML)
  const [error, setError] = useState(null)
  const [warnings, setWarnings] = useState([])
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDDEN_KEY) === '1'
    } catch {
      return false
    }
  })

  const toggleHidden = () => {
    setHidden((h) => {
      const next = !h
      try {
        localStorage.setItem(HIDDEN_KEY, next ? '1' : '0')
      } catch {
        /* private mode / blocked storage: keep in-memory state only */
      }
      return next
    })
  }
  const textareaRef = useRef(null)
  const focusedRef = useRef(false)
  const skipSyncRef = useRef(false)
  const applyTimerRef = useRef(null)

  const runApply = useCallback(
    (value) => {
      const result = parseHarnessYaml(value, { customConnectors })
      if (!result.ok) {
        setError(result.error)
        setWarnings(result.warnings || [])
        return result
      }
      setError(null)
      setWarnings(result.warnings || [])
      skipSyncRef.current = true
      onApplyDraft?.(result.draft)
      return result
    },
    [customConnectors, onApplyDraft]
  )

  const scheduleApply = useCallback(
    (value) => {
      if (applyTimerRef.current) clearTimeout(applyTimerRef.current)
      applyTimerRef.current = setTimeout(() => {
        applyTimerRef.current = null
        runApply(value)
      }, APPLY_DEBOUNCE_MS)
    },
    [runApply]
  )

  useEffect(() => () => {
    if (applyTimerRef.current) clearTimeout(applyTimerRef.current)
  }, [])

  // Re-serialize when the canvas changes from outside the editor.
  const serial = serializeHarnessYaml(snapshot)
  useEffect(() => {
    if (skipSyncRef.current) {
      skipSyncRef.current = false
      return
    }
    if (focusedRef.current) return
    setText(serial)
    setError(null)
    setWarnings([])
  }, [serial])

  // Highlight the selected connector's YAML block when the textarea isn't focused.
  useEffect(() => {
    const el = textareaRef.current
    if (!el || focusedRef.current || !selectedDesignator) return
    const block = findConnectorBlock(text, selectedDesignator)
    if (!block) return
    try {
      el.setSelectionRange(block.startOffset, block.endOffset)
      const lineHeight = 16
      el.scrollTop = Math.max(0, block.startLine * lineHeight - 24)
    } catch {
      // ignore selection errors on unmounted/hidden textarea
    }
  }, [selectedDesignator, text])

  const handleChange = (e) => {
    const value = e.target.value
    setText(value)
    scheduleApply(value)
  }

  const handleKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      if (applyTimerRef.current) {
        clearTimeout(applyTimerRef.current)
        applyTimerRef.current = null
      }
      runApply(text)
    }
    if (e.key === 'Escape') {
      e.stopPropagation()
      e.currentTarget.blur()
    }
  }

  const handleApplyClick = () => {
    if (applyTimerRef.current) {
      clearTimeout(applyTimerRef.current)
      applyTimerRef.current = null
    }
    runApply(text)
  }

  const handleFillExample = () => {
    setText(EXAMPLE_YAML)
    scheduleApply(EXAMPLE_YAML)
  }

  return (
    <section className={`assembly-text-editor${hidden ? ' assembly-text-editor-hidden' : ''}`} aria-label="Assembly YAML">
      <header className="assembly-text-editor-header">
        <h2 className="assembly-text-editor-title">Assembly YAML</h2>
        {!hidden && <p className="assembly-text-editor-hint">{HARNESS_YAML_HINT}</p>}
        <div className="assembly-text-editor-actions">
          {!hidden && (
            <>
              <button type="button" className="assembly-text-editor-example" onClick={handleFillExample}>
                Paste example
              </button>
              <button type="button" className="assembly-text-editor-apply" onClick={handleApplyClick}>
                Apply
              </button>
            </>
          )}
          <button
            type="button"
            className="assembly-text-editor-toggle"
            onClick={toggleHidden}
            aria-expanded={!hidden}
            aria-label={hidden ? 'Show Assembly YAML' : 'Hide Assembly YAML'}
            title={hidden ? 'Show YAML' : 'Hide YAML'}
          >
            <EyeIcon off={!hidden} />
          </button>
        </div>
      </header>
      {!hidden && (
      <textarea
        ref={textareaRef}
        className="assembly-text-editor-textarea"
        spellCheck={false}
        aria-label="Assembly YAML"
        value={text}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onFocus={() => { focusedRef.current = true }}
        onBlur={() => { focusedRef.current = false }}
      />
      )}
      {!hidden && error && (
        <p className="assembly-text-editor-error" role="alert">{error}</p>
      )}
      {!hidden && !error && warnings.length > 0 && (
        <p className="assembly-text-editor-warnings" role="status">
          {warnings[0]}{warnings.length > 1 ? ` (+${warnings.length - 1} more)` : ''}
        </p>
      )}
    </section>
  )
}
