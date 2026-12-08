import { useEffect, useState } from 'react'
import CustomerChat from './components/CustomerChat.jsx'
import AdminDashboard from './components/AdminDashboard.jsx'
import { api } from './api.js'
import { isSoundEnabled, setSoundEnabled, sounds } from './sound.js'
import './styles.css'

function SpeakerIcon({ muted }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 9v6h4l5 4V5L8 9H4z" />
      {muted ? (
        <path d="M17 9l5 6M22 9l-5 6" />
      ) : (
        <>
          <path d="M16.5 8.5a5 5 0 0 1 0 7" />
          <path d="M19 6a8.5 8.5 0 0 1 0 12" />
        </>
      )}
    </svg>
  )
}

export default function App() {
  const [tab, setTab] = useState('customer')
  const [aiMode, setAiMode] = useState(null)
  const [resolution, setResolution] = useState(null)
  const [dataReset, setDataReset] = useState(0)
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled())

  useEffect(() => {
    api
      .getHealth()
      .then((h) => setAiMode(h.ai_mode))
      .catch(() => setAiMode(null))
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
    if (tab === 'customer') {
      requestAnimationFrame(() => {
        document.querySelector('.intake-column')?.scrollTo({ top: 0 })
      })
    }
  }, [tab])

  function onTabKeyDown(e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const next = tab === 'customer' ? 'admin' : 'customer'
    setTab(next)
    document.getElementById(`tab-${next}`)?.focus()
  }

  const modeLabel =
    aiMode === 'llm'
      ? 'LLM reasoning on'
      : aiMode === 'rule-only'
        ? 'Rule-only mode'
        : 'Checking mode'

  function toggleSound() {
    const next = !soundOn
    setSoundOn(next)
    setSoundEnabled(next)
    if (next) sounds.toggleOn()
  }

  return (
    <div className={`app-shell view-${tab}`}>
      <a className="skip-link" href="#main">Skip to content</a>

      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">W</div>
            <div className="brand-text">
              <h1>Worknoon <span>Refunds</span></h1>
              <p className="brand-sub">Policy-first customer support</p>
            </div>
          </div>

          <div className="top-meta">
            <span
              className={`mode-status ${aiMode === 'llm' ? 'mode-llm' : 'mode-rule'}`}
              aria-label={`AI mode: ${modeLabel}`}
            >
              <span className="status-dot" aria-hidden="true" />
              <span className="mode-full">{modeLabel}</span>
              <span className="mode-short">{aiMode === 'llm' ? 'AI on' : 'Rule'}</span>
            </span>
            <span className="policy-tag">Policy v1.0</span>
            <button
              type="button"
              className="sound-toggle"
              aria-pressed={soundOn}
              aria-label={soundOn ? 'Turn sound off' : 'Turn sound on'}
              title={soundOn ? 'Turn sound off' : 'Turn sound on'}
              onClick={toggleSound}
            >
              <SpeakerIcon muted={!soundOn} />
              <span className="sound-label">{soundOn ? 'Sound on' : 'Sound off'}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="tabs-wrap">
        <nav className="tabs" role="tablist" aria-label="Views" onKeyDown={onTabKeyDown}>
          <button
            id="tab-customer"
            type="button"
            role="tab"
            aria-selected={tab === 'customer'}
            aria-controls="panel-customer"
            tabIndex={tab === 'customer' ? 0 : -1}
            className={`tab ${tab === 'customer' ? 'active' : ''}`}
            onClick={() => setTab('customer')}
          >
            New request
          </button>
          <button
            id="tab-admin"
            type="button"
            role="tab"
            aria-selected={tab === 'admin'}
            aria-controls="panel-admin"
            tabIndex={tab === 'admin' ? 0 : -1}
            className={`tab ${tab === 'admin' ? 'active' : ''}`}
            onClick={() => setTab('admin')}
          >
            Support dashboard
          </button>
        </nav>
        <span className="tabs-note">Decisions by policy · explanations by AI</span>
      </div>

      <main id="main" className="container">
        <div
          id="panel-customer"
          role="tabpanel"
          aria-labelledby="tab-customer"
          hidden={tab !== 'customer'}
        >
          <CustomerChat resolution={resolution} dataReset={dataReset} />
        </div>

        <div
          id="panel-admin"
          role="tabpanel"
          aria-labelledby="tab-admin"
          hidden={tab !== 'admin'}
        >
          <AdminDashboard
            active={tab === 'admin'}
            onResolved={(updated) => setResolution({ ...updated, nonce: Date.now() })}
            onUserDataCleared={() => setDataReset((n) => n + 1)}
          />
        </div>

        <footer className="footer">
          <span className="footer-mark" aria-hidden="true">W</span>
          Every outcome is decided by the deterministic refund policy. The AI layer
          classifies and explains — it cannot override the policy. No API key is
          required: with no key set, the engine decides and explains on its own.
        </footer>
      </main>
    </div>
  )
}
