import { useEffect, useState } from 'react'
import CustomerChat from './components/CustomerChat.jsx'
import AdminDashboard from './components/AdminDashboard.jsx'
import { api } from './api.js'
import './styles.css'

export default function App() {
  const [tab, setTab] = useState('customer')
  const [aiMode, setAiMode] = useState(null)

  useEffect(() => {
    api
      .getHealth()
      .then((h) => setAiMode(h.ai_mode))
      .catch(() => setAiMode(null))
  }, [])

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark">W</div>
            <div>
              <h1>Worknoon Refunds</h1>
              <p className="brand-sub">AI-powered customer support — refund requests, decided by policy first</p>
            </div>
          </div>
          <div className="top-pills">
            {aiMode === 'llm' ? (
              <span className="pill pill-mode-llm">LLM reasoning enabled</span>
            ) : aiMode === 'rule-only' ? (
              <span className="pill pill-mode-rule">Rule-only mode — no LLM key</span>
            ) : null}
            <span className="pill pill-light">Express API · React · SQLite</span>
          </div>
        </div>
      </header>

      <div className="tabs-wrap">
        <nav className="tabs" aria-label="Views">
          <button className={`tab ${tab === 'customer' ? 'active' : ''}`} onClick={() => setTab('customer')}>
            Customer — Request a refund
          </button>
          <button className={`tab ${tab === 'admin' ? 'active' : ''}`} onClick={() => setTab('admin')}>
            Support dashboard
          </button>
        </nav>
      </div>

      <main className="container">
        {tab === 'customer' ? <CustomerChat /> : <AdminDashboard />}

        <footer className="footer">
          Every decision is made by a deterministic refund-policy engine. The AI layer
          classifies and explains — it can never override the policy. No API key is
          required to run the demo: with no key set, the engine decides and explains
          on its own.
        </footer>
      </main>
    </div>
  )
}
