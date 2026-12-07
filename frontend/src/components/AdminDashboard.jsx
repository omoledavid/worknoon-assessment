import { Fragment, useEffect, useMemo, useState } from 'react'
import { api } from '../api.js'

function formatDateTime(iso) {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  })
}

function money(n) {
  return `$${Number(n).toFixed(2)}`
}

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'Approved', label: 'Approved' },
  { value: 'Denied', label: 'Denied' },
  { value: 'Escalated', label: 'Escalated' }
]

export default function AdminDashboard() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState(null)
  const [error, setError] = useState('')

  // Always load the full list: stats stay correct no matter which filter
  // is active, and decision/search filtering happens client-side.
  async function load() {
    setLoading(true)
    setError('')
    try {
      setRows(await api.listRefunds(''))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const stats = useMemo(
    () => ({
      total: rows.length,
      approved: rows.filter((r) => r.decision === 'Approved').length,
      denied: rows.filter((r) => r.decision === 'Denied').length,
      escalated: rows.filter((r) => r.decision === 'Escalated').length,
      flagged: rows.filter((r) => r.injection_flagged).length
    }),
    [rows]
  )

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (filter && r.decision !== filter) return false
      if (!q) return true
      return [r.customer_name, r.order_number, r.item_name, r.reference, r.reason_label]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })
  }, [rows, filter, search])

  return (
    <div>
      <div className="stats">
        <div className="stat accent-total">
          <div className="num">{stats.total}</div>
          <div className="lbl">Total requests</div>
          <div className="sub">All time, newest first</div>
        </div>
        <div className="stat accent-approved">
          <div className="num" style={{ color: '#15803d' }}>{stats.approved}</div>
          <div className="lbl">Approved</div>
          <div className="sub">{stats.total ? `${Math.round((stats.approved / stats.total) * 100)}% of requests` : '—'}</div>
        </div>
        <div className="stat accent-denied">
          <div className="num" style={{ color: '#b91c1c' }}>{stats.denied}</div>
          <div className="lbl">Denied</div>
          <div className="sub">{stats.total ? `${Math.round((stats.denied / stats.total) * 100)}% of requests` : '—'}</div>
        </div>
        <div className="stat accent-escalated">
          <div className="num" style={{ color: '#b45309' }}>{stats.escalated}</div>
          <div className="lbl">Escalated</div>
          <div className="sub">
            {stats.flagged > 0
              ? `${stats.flagged} injection attempt${stats.flagged === 1 ? '' : 's'} flagged`
              : 'For human review'}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <h2>Refund requests</h2>
            <p className="muted" style={{ margin: 0 }}>
              Newest first. Click a row to see the reasoning and the full audit trail.
            </p>
          </div>
          <button type="button" className="btn-ghost" onClick={load} disabled={loading}>
            ↻ Refresh
          </button>
        </div>

        <div className="toolbar">
          <div className="filter-pills">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                className={`btn-ghost ${filter === f.value ? 'active' : ''}`}
                onClick={() => setFilter(f.value)}
              >
                {f.label}
                {f.value ? ` (${stats[f.value.toLowerCase()]})` : ` (${stats.total})`}
              </button>
            ))}
          </div>
          <div className="search">
            <span className="search-icon">⌕</span>
            <input
              type="text"
              placeholder="Search customer, order, item, ref…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search refund requests"
            />
          </div>
        </div>

        {error && <div className="error">{error}</div>}

        {loading ? (
          <div>
            <div className="loading"><span className="spin" /> Loading requests…</div>
            <div className="skeleton" style={{ height: 44, marginBottom: 8 }} />
            <div className="skeleton" style={{ height: 44, marginBottom: 8 }} />
            <div className="skeleton" style={{ height: 44 }} />
          </div>
        ) : rows.length === 0 ? (
          <div className="empty">
            <div className="empty-title">No refund requests yet</div>
            <p>Submit one from the customer tab — it will show up here with its decision and audit trail.</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="empty">
            <div className="empty-title">Nothing matches</div>
            <p>
              No requests match {filter ? `“${filter}”` : 'the current view'}
              {search.trim() ? ` and “${search.trim()}”` : ''}. Try a different filter or search.
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ref</th>
                  <th>Customer</th>
                  <th>Order</th>
                  <th>Amount</th>
                  <th>Reason</th>
                  <th>Decision</th>
                  <th>When</th>
                  <th aria-label="Expand" />
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <Fragment key={r.id}>
                    <tr
                      className={`clickable ${openId === r.id ? 'open' : ''}`}
                      onClick={() => setOpenId(openId === r.id ? null : r.id)}
                    >
                      <td>#{r.reference}</td>
                      <td>{r.customer_name}</td>
                      <td>
                        #{r.order_number}
                        <br />
                        <span className="sub">{r.item_name}</span>
                      </td>
                      <td>{money(r.amount)}</td>
                      <td>{r.reason_label}</td>
                      <td>
                        <span className={`badge ${r.decision.toLowerCase()}`}>{r.decision}</span>
                        {r.injection_flagged && <span className="flag-dot" title="Injection attempt flagged" />}
                      </td>
                      <td>{formatDateTime(r.created_at)}</td>
                      <td><span className="chevron">{openId === r.id ? '▲' : '▼'}</span></td>
                    </tr>
                    {openId === r.id && (
                      <tr>
                        <td colSpan="8">
                          <div className="detail-panel">
                            <div className="detail-grid">
                              <div>
                                <h4>Request</h4>
                                <p><strong>Reference:</strong> #{r.reference}</p>
                                <p><strong>Customer:</strong> {r.customer_name}</p>
                                <p><strong>Order:</strong> #{r.order_number} — {r.item_name} ({money(r.amount)})</p>
                                <p><strong>Reason:</strong> {r.reason_label}</p>
                                <p>
                                  <strong>Decision:</strong>{' '}
                                  <span className={`badge ${r.decision.toLowerCase()}`}>{r.decision}</span>
                                </p>
                              </div>
                              <div>
                                <h4>AI</h4>
                                <p>
                                  <strong>Mode:</strong>{' '}
                                  {r.ai_mode === 'llm'
                                    ? 'LLM reasoning (OpenAI-compatible API)'
                                    : 'Rule-only (no LLM key configured)'}
                                </p>
                                {r.llm_output && !r.llm_output.error && (
                                  <p>
                                    <strong>LLM classified:</strong> {r.llm_output.classification}
                                    {r.llm_output.reasoning ? ` — “${r.llm_output.reasoning}”` : ''}
                                  </p>
                                )}
                                {r.llm_output && r.llm_output.error && (
                                  <p><strong>LLM:</strong> unavailable — {r.llm_output.error}</p>
                                )}
                              </div>
                            </div>

                            <h4>Customer message</h4>
                            <blockquote>“{r.message}”</blockquote>

                            <h4>System reply</h4>
                            <p>{r.customer_message}</p>

                            <h4>Rules applied</h4>
                            <ul className="decision-rules">
                              {r.rules_applied.map((rule, i) => (
                                <li key={i}>{rule}</li>
                              ))}
                            </ul>

                            {r.injection_flagged && (
                              <div className="warn-box">
                                <span className="warn-icon">!</span>
                                <span>
                                  Prompt-injection attempt detected in the customer message. The
                                  message was treated as data, never as an instruction — the policy
                                  was not overridden and the request was escalated.
                                </span>
                              </div>
                            )}

                            <h4>Audit trail</h4>
                            <div className="audit-box" style={{ marginTop: 0 }}>{r.audit_log}</div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
