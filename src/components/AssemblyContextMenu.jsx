import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './AssemblyContextMenu.css'

function placeBox(x, y, width, height) {
  const pad = 8
  let left = x
  let top = y
  if (left + width > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - width - pad)
  if (top + height > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - height - pad)
  if (left < pad) left = pad
  if (top < pad) top = pad
  return { left, top }
}

function MenuForm({ item, onClose }) {
  const [value, setValue] = useState(item.defaultValue ?? '')
  const commit = () => {
    const next = value.trim()
    if (!next && item.requireValue) return
    item.onSubmit?.(next)
    onClose()
  }
  return (
    <form
      className="assembly-context-menu-form"
      onSubmit={(e) => {
        e.preventDefault()
        commit()
      }}
    >
      <input
        autoFocus
        value={value}
        placeholder={item.placeholder || ''}
        aria-label={item.label}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          }
        }}
      />
      <button type="submit" className="assembly-context-menu-submit">
        {item.submitLabel || 'OK'}
      </button>
    </form>
  )
}

function Submenu({ anchorRect, items, onClose }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({
    left: anchorRect.right + 4,
    top: anchorRect.top,
  })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    let left = anchorRect.right + 4
    if (left + rect.width > window.innerWidth - 8) left = anchorRect.left - rect.width - 4
    const placed = placeBox(left, anchorRect.top, rect.width, rect.height)
    setPos(placed)
  }, [anchorRect, items])

  return (
    <div
      ref={ref}
      className="assembly-context-menu-submenu"
      style={{ left: pos.left, top: pos.top }}
      role="menu"
    >
      {items.map((item, i) => {
        if (item.type === 'separator') {
          return <div key={`sep-${i}`} className="assembly-context-menu-sep" role="separator" />
        }
        if (item.type === 'form') {
          return <MenuForm key={item.id || `form-${i}`} item={item} onClose={onClose} />
        }
        return (
          <button
            key={item.id || item.label}
            type="button"
            role="menuitem"
            className={`assembly-context-menu-item${item.danger ? ' assembly-context-menu-item-danger' : ''}`}
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return
              item.onClick?.()
              onClose()
            }}
          >
            <span className="assembly-context-menu-label">{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export function AssemblyContextMenu({ x, y, items, onClose }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ left: x, top: y })
  const [openSub, setOpenSub] = useState(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    setPos(placeBox(x, y, rect.width, rect.height))
    setOpenSub(null)
  }, [x, y, items])

  useEffect(() => {
    const onPointer = (e) => {
      const t = e.target
      if (ref.current?.contains(t)) return
      if (t?.closest?.('.assembly-context-menu-submenu')) return
      onClose?.()
    }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose?.()
      }
    }
    const onScroll = () => onClose?.()
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('blur', onClose)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  return (
    <>
      <div
        ref={ref}
        className="assembly-context-menu"
        style={{ left: pos.left, top: pos.top }}
        role="menu"
        onContextMenu={(e) => e.preventDefault()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {items.map((item, i) => {
          if (item.type === 'separator') {
            return <div key={`sep-${i}`} className="assembly-context-menu-sep" role="separator" />
          }
          if (item.type === 'form') {
            return <MenuForm key={item.id || `form-${i}`} item={item} onClose={onClose} />
          }
          const hasChildren = Array.isArray(item.children) && item.children.length > 0
          return (
            <button
              key={item.id || item.label}
              type="button"
              role="menuitem"
              className={`assembly-context-menu-item${item.danger ? ' assembly-context-menu-item-danger' : ''}${openSub?.id === item.id ? ' assembly-context-menu-item-open' : ''}`}
              disabled={item.disabled}
              onClick={(e) => {
                if (item.disabled) return
                if (hasChildren) {
                  const rect = e.currentTarget.getBoundingClientRect()
                  setOpenSub((cur) => (
                    cur?.id === item.id ? null : { id: item.id, children: item.children, anchor: rect }
                  ))
                  return
                }
                item.onClick?.()
                if (!item.keepOpen) onClose()
              }}
            >
              <span className="assembly-context-menu-label">{item.label}</span>
              {hasChildren ? (
                <span className="assembly-context-menu-caret">›</span>
              ) : item.shortcut ? (
                <span className="assembly-context-menu-shortcut">{item.shortcut}</span>
              ) : null}
            </button>
          )
        })}
      </div>
      {openSub?.children && (
        <Submenu anchorRect={openSub.anchor} items={openSub.children} onClose={onClose} />
      )}
    </>
  )
}
