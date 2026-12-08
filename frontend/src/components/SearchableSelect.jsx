import { useEffect, useRef, useState } from 'react'

// Native selects are fine for short lists. Past this many options, render a
// combobox with a type-to-filter input instead.
const SEARCH_THRESHOLD = 5

function normalize(text) {
  return String(text ?? '').toLowerCase()
}

/**
 * Select input that becomes searchable when it has more than 5 options.
 *
 * options: [{ value, label }]
 * onChange receives the selected value as a string ('' when cleared).
 */
export default function SearchableSelect({
  id,
  value,
  onChange,
  options,
  placeholder = 'Select…',
  disabled = false,
  alwaysSearchable = false
}) {
  if (!alwaysSearchable && options.length <= SEARCH_THRESHOLD) {
    return (
      <select
        id={id}
        className="input"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      >
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    )
  }

  return (
    <SearchableCombobox
      id={id}
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder}
      disabled={disabled}
    />
  )
}

function SearchableCombobox({
  id,
  value,
  onChange,
  options,
  placeholder,
  disabled
}) {
  const [open, setOpen] = useState(false)
  // null means "not searching yet": the input shows the selected label and
  // the full list is visible. A string means the user is typing a filter.
  const [search, setSearch] = useState(null)
  const [activeIndex, setActiveIndex] = useState(-1)
  const rootRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  const listId = `${id}-listbox`
  const selected = options.find((o) => String(o.value) === String(value ?? ''))
  const selectedLabel = selected ? selected.label : ''
  const query = search ?? selectedLabel

  const filtered =
    search === null
      ? options
      : options.filter((o) => normalize(o.label).includes(normalize(search)))

  const selectedIndex = options.findIndex(
    (o) => String(o.value) === String(value ?? '')
  )

  function openList() {
    setOpen(true)
    setSearch(null)
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0)
  }

  function closeList() {
    setOpen(false)
    setSearch(null)
    setActiveIndex(-1)
  }

  function choose(option) {
    onChange(String(option.value))
    setOpen(false)
    setSearch(null)
    setActiveIndex(-1)
  }

  // Close when clicking outside.
  useEffect(() => {
    if (!open) return
    function onPointerDown(e) {
      if (!rootRef.current?.contains(e.target)) closeList()
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  // Keep the highlighted option in view while arrowing.
  useEffect(() => {
    if (!open || activeIndex < 0) return
    listRef.current
      ?.querySelector(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex])

  // An externally-set value (e.g. a demo case) should replace any filter text.
  useEffect(() => {
    setSearch(null)
  }, [value])

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) openList()
      else setActiveIndex((i) => Math.min(i + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) openList()
      else setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      if (open && activeIndex >= 0 && filtered[activeIndex]) {
        e.preventDefault()
        choose(filtered[activeIndex])
      }
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault()
        closeList()
      }
    } else if (e.key === 'Tab') {
      closeList()
    }
  }

  return (
    <div className="combobox" ref={rootRef}>
      <input
        id={id}
        ref={inputRef}
        className="input combobox-input"
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          open && activeIndex >= 0 ? `${id}-opt-${activeIndex}` : undefined
        }
        autoComplete="off"
        value={query}
        placeholder={placeholder}
        disabled={disabled}
        onFocus={() => {
          if (!open) openList()
          requestAnimationFrame(() => inputRef.current?.select())
        }}
        onClick={() => {
          if (!open) openList()
        }}
        onChange={(e) => {
          setSearch(e.target.value)
          setOpen(true)
          setActiveIndex(0)
        }}
        onKeyDown={onKeyDown}
      />

      <div className="combobox-actions">
        {selected && !disabled && (
          <button
            type="button"
            className="combobox-btn"
            aria-label="Clear selection"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange('')
              closeList()
              inputRef.current?.focus()
            }}
          >
            ×
          </button>
        )}
        <button
          type="button"
          className="combobox-btn combobox-toggle"
          aria-label={open ? 'Close options' : 'Open options'}
          aria-expanded={open}
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (open) closeList()
            else {
              openList()
              inputRef.current?.focus()
            }
          }}
        >
          <span aria-hidden="true">▾</span>
        </button>
      </div>

      {open && (
        <ul id={listId} className="combobox-list" role="listbox" ref={listRef}>
          {filtered.length === 0 && (
            <li className="combobox-empty" role="presentation">
              No matches
            </li>
          )}
          {filtered.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-opt-${i}`}
              data-index={i}
              role="option"
              aria-selected={String(o.value) === String(value ?? '')}
              className={`combobox-option ${i === activeIndex ? 'active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActiveIndex(i)}
              onClick={() => choose(o)}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
