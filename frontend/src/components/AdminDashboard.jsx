import { Fragment, useEffect, useMemo, useState } from 'react'
import { api } from '../api.js'
import { sounds } from '../sound.js'

const MIN_RESOLVE_MS = 450

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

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

export default function AdminDashboard({ active = true, onResolved, onUserDataCleared }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState(null)
  const [error, setError] = useState('')
  const [review, setReview] = useState({ reviewer: 'Support agent', note: '' })
  const [confirming, setConfirming] = useState(null)
  const [resolving, setResolving] = useState(false)
  const [resolveError, setResolveError] = useState('')
  const [success, setSuccess] = useState('')
  const [clearing, setClearing] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [clearNotice, setClearNotice] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    setSuccess('')
    setClearNotice('')
    try {
      setRows(await api.listRefunds(''))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // Both views stay mounted so the customer conversation survives tab switches.
  // Reload whenever the dashboard becomes the active view.
  useEffect(() => {
    if (active) load()
  }, [active])

  const stats = useMemo(
    () => ({
      total: rows.length,
      approved: rows.filter((r) => r.decision === 'Approved').length,
      denied: rows.filter((r) => r.decision === 'Denied').length,
      escalated: rows.filter((r) => r.decision === 'Escalated').length,
      flagged: rows.filter((r) => r.injection_flagged).length,
      resolved: rows.filter((r) => r.resolved_at).length
    }),
    [rows]
  )

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (filter && r.decision !== filter) return false
      if (!q) return true
      return [
        r.customer_name,
        r.order_number,
        r.item_name,
        r.reference,
        r.reason_label,
        r.resolution_note,
        r.resolved_by
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })
  }, [rows, filter, search])

  function toggleRow(id) {
    const next = openId === id ? null : id
    setOpenId(next)
    setConfirming(null)
    setResolveError('')
    setSuccess('')
    if (next !== null) setReview({ reviewer: 'Support agent', note: '' })
  }

  async function resolve(row, decision) {
    setResolving(true)
    setResolveError('')
    setSuccess('')
    sounds.check()
    try {
      const [updated] = await Promise.all([
        api.resolveRefund(row.id, {
          decision,
          reviewer: review.reviewer.trim(),
          note: review.note.trim()
        }),
        sleep(MIN_RESOLVE_MS)
      ])
      setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
      onResolved?.(updated)
      setSuccess(`Resolved as ${updated.decision}. The audit trail was updated.`)
      setConfirming(null)
      setReview((prev) => ({ ...prev, note: '' }))
      sounds.resolve()
    } catch (err) {
      setResolveError(err.message)
      setConfirming(null)
      sounds.error()
    } finally {
      setResolving(false)
    }
  }

  const reviewReady = review.reviewer.trim().length >= 2 && review.note.trim().length >= 3

  async function clearUserData() {
    setClearing(true)
    setError('')
    setSuccess('')
    setClearNotice('')
    try {
      const result = await api.clearUserRefunds()
      setRows((prev) => prev.filter((r) => r.seeded))
      setOpenId(null)
      setConfirmClear(false)
      setClearNotice(
        result.deleted === 0
          ? `No user-submitted requests to clear. ${result.kept} seeded demo requests were kept.`
          : `Removed ${result.deleted} user-submitted request${result.deleted === 1 ? '' : 's'}. ${result.kept} seeded demo request${result.kept === 1 ? '' : 's'} kept.`
      )
      if (result.deleted > 0) onUserDataCleared?.()
    } catch (err) {
      setError(err.message)
      setConfirmClear(false)
    } finally {
      setClearing(false)
    }
  }

  return (
    <div>
      <div className="section-header">
        <div>
          <div className="section-kicker">Operations</div>
          <h1>Support dashboard</h1>
          <p className="muted">
            Recent refund requests, decisions, and the reasoning behind them.
            Escalated requests can be resolved by a human.
          </p>
        </div>
        <div className="head-actions">
          {confirmClear ? (
            <div className="clear-confirm">
              <span>Remove submitted requests?</span>
              <button
                type="button"
                className="btn-ghost btn-danger-ghost"
                onClick={clearUserData}
                disabled={clearing}
              >
                {clearing ? 'Clearing…' : 'Confirm clear'}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setConfirmClear(false)}
                disabled={clearing}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setConfirmClear(true)}
              disabled={loading || clearing}
            >
              Clear user data
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={load} disabled={loading}>
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </div>

      <div className="stats" aria-label="Refund request statistics">
        <div className="stat accent-total">
          <div className="num">{stats.total}</div>
          <div className="lbl">Total requests</div>
          <div className="sub">All time, newest first</div>
        </div>
        <div className="stat accent-approved">
          <div className="num">{stats.approved}</div>
          <div className="lbl">Approved</div>
          <div className="sub">{stats.total ? `${Math.round((stats.approved / stats.total) * 100)}% of requests` : '—'}</div>
        </div>
        <div className="stat accent-denied">
          <div className="num">{stats.denied}</div>
          <div className="lbl">Denied</div>
          <div className="sub">{stats.total ? `${Math.round((stats.denied / stats.total) * 100)}% of requests` : '—'}</div>
        </div>
        <div className="stat accent-escalated">
          <div className="num">{stats.escalated}</div>
          <div className="lbl">Waiting on review</div>
          <div className="sub">
            {stats.resolved > 0 ? `${stats.resolved} human-resolved` : 'Escalated requests'}
            {stats.flagged > 0 ? ` · ${stats.flagged} flagged` : ''}
          </div>
        </div>
      </div>

      <section className="card dashboard-card">
        <div className="card-head">
          <div>
            <h2>Refund requests</h2>
            <p className="muted" style={{ margin: 0 }}>
              Newest first. Open a row to see the reasoning, audit trail and human review.
            </p>
          </div>
        </div>

        <div className="toolbar">
          <div className="filter-pills" role="group" aria-label="Filter by decision">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                className={`btn-ghost ${filter === f.value ? 'active' : ''}`}
                onClick={() => setFilter(f.value)}
                aria-pressed={filter === f.value}
              >
                {f.label}
                {f.value ? ` (${stats[f.value.toLowerCase()]})` : ` (${stats.total})`}
              </button>
            ))}
          </div>
          <div className="search">
            <span className="search-icon" aria-hidden="true">⌕</span>
            <input
              type="text"
              placeholder="Search requests…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search refund requests"
            />
          </div>
        </div>

        {clearNotice && (
          <div className="success" role="status" aria-live="polite">{clearNotice}</div>
        )}

        {error && <div className="error" role="alert">{error}</div>}

        {loading ? (
          <div>
            <div className="loading"><span className="spin" /> Loading requests…</div>
            <div className="skeleton" style={{ height: 44, marginBottom: 8 }} />
            <div className="skeleton" style={{ height: 44, marginBottom: 8 }} />
            <div className="skeleton" style={{ height: 44 }} />
          </div>
        ) : rows.length === 0 ? (
          <div className="empty">
            <div className="empty-mark" aria-hidden="true">W</div>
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
              <caption className="sr-only">Recent refund requests</caption>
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
                      onClick={() => toggleRow(r.id)}
                    >
                      <td className="mono" data-label="Ref">#{r.reference}</td>
                      <td data-label="Customer">{r.customer_name}</td>
                      <td data-label="Order">
                        #{r.order_number}
                        <br />
                        <span className="sub">{r.item_name}</span>
                      </td>
                      <td className="mono amount" data-label="Amount">{money(r.amount)}</td>
                      <td data-label="Reason">{r.reason_label}</td>
                      <td data-label="Decision">
                        <span className={`badge ${r.decision.toLowerCase()}`}>{r.decision}</span>
                        {r.resolved_at && <span className="human-tag">Human</span>}
                        {r.injection_flagged && (
                          <span
                            className="flag-dot"
                            title="Injection attempt flagged"
                            aria-label="Injection attempt flagged"
                            role="img"
                          />
                        )}
                      </td>
                      <td className="mono when" data-label="When">{formatDateTime(r.created_at)}</td>
                      <td data-label="">
                        <button
                          type="button"
                          className="row-toggle"
                          aria-expanded={openId === r.id}
                          aria-controls={`detail-${r.id}`}
                          aria-label={`${openId === r.id ? 'Collapse' : 'Expand'} request ${r.reference}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleRow(r.id)
                          }}
                        >
                          {openId === r.id ? '−' : '+'}
                        </button>
                      </td>
                    </tr>
                    {openId === r.id && (
                      <tr id={`detail-${r.id}`} className="detail-row">
                        <td colSpan="8">
                          <div className="detail-panel">
                            {success && <div className="success" role="status" aria-live="polite">{success}</div>}
                            <div className="detail-grid">
                              <div>
                                <h4>Request</h4>
                                <p><strong>Reference:</strong> #{r.reference}</p>
                                <p><strong>Customer:</strong> {r.customer_name}</p>
                                <p><strong>Order:</strong> #{r.order_number} — {r.item_name} ({money(r.amount)})</p>
                                <p><strong>Reason:</strong> {r.reason_label}</p>
                                <p>
                                  <strong>System decision:</strong>{' '}
                                  <span className={`badge ${(r.system_decision || r.decision).toLowerCase()}`}>
                                    {r.system_decision || r.decision}
                                  </span>
                                </p>
                                {r.resolved_at && (
                                  <p>
                                    <strong>Final decision:</strong>{' '}
                                    <span className={`badge ${r.decision.toLowerCase()}`}>{r.decision}</span>
                                  </p>
                                )}
                              </div>
                              <div>
                                <h4>AI</h4>
                                <p>
                                  <strong>Mode:</strong>{' '}
                                  {r.ai_mode === 'llm'
                                    ? 'LLM reasoning (OpenAI-compatible API)'
                                    : r.ai_mode === 'llm-skipped'
                                      ? 'LLM skipped — injection attempt detected'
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
                                <span className="warn-icon" aria-hidden="true">!</span>
                                <span>
                                  Prompt-injection attempt detected in the customer message. The
                                  message was treated as data, never as an instruction — the policy
                                  was not overridden and the request was escalated.
                                </span>
                              </div>
                            )}

                            {r.resolved_at ? (
                              <div className="resolution-box">
                                <div className="section-kicker">Human resolution</div>
                                <p>
                                  <strong>{r.resolved_by}</strong> resolved the system&apos;s{' '}
                                  {(r.system_decision || 'Escalated').toLowerCase()} decision as{' '}
                                  <strong>{r.decision.toLowerCase()}</strong>.
                                </p>
                                <p>{r.resolution_note}</p>
                                <p className="muted small">{formatDateTime(r.resolved_at)}</p>
                              </div>
                            ) : r.decision === 'Escalated' ? (
                              <div className="review-panel" aria-busy={resolving}>
                                <div className="section-kicker">Human review required</div>
                                <p>
                                  This request was escalated by the policy engine. Review the evidence,
                                  then record the final decision and a note for the audit trail.
                                </p>
                                <div className="review-fields">
                                  <label>
                                    Reviewer
                                    <input
                                      className="input"
                                      value={review.reviewer}
                                      maxLength={80}
                                      onChange={(e) => setReview((prev) => ({ ...prev, reviewer: e.target.value }))}
                                      disabled={resolving}
                                    />
                                  </label>
                                  <label>
                                    Review note
                                    <textarea
                                      className="input"
                                      value={review.note}
                                      maxLength={500}
                                      placeholder="What did you check? Why is this the right outcome?"
                                      onChange={(e) => setReview((prev) => ({ ...prev, note: e.target.value }))}
                                      disabled={resolving}
                                    />
                                  </label>
                                </div>

                                {confirming ? (
                                  <div className="confirm-box">
                                    <p>
                                      {confirming === 'Approved'
                                        ? `Approve the ${money(r.amount)} refund and close this review?`
                                        : `Deny this refund and close this review?`}
                                    </p>
                                    {resolving && (
                                      <div className="resolve-status" role="status" aria-live="polite">
                                        <div className="resolve-bar" aria-hidden="true"><span /></div>
                                        <span>Recording the decision and appending the audit entry…</span>
                                      </div>
                                    )}
                                    <div className="review-actions">
                                      <button
                                        type="button"
                                        className={`btn-primary ${confirming === 'Denied' ? 'btn-danger' : ''}`}
                                        onClick={() => resolve(r, confirming)}
                                        disabled={resolving || !reviewReady}
                                      >
                                        {resolving ? (
                                          <>
                                            <span className="spin" />
                                            Saving decision…
                                          </>
                                        ) : (
                                          `Confirm ${confirming.toLowerCase()}`
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        className="btn-ghost"
                                        onClick={() => setConfirming(null)}
                                        disabled={resolving}
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="review-actions">
                                    <button
                                      type="button"
                                      className="btn-primary"
                                      onClick={() => setConfirming('Approved')}
                                      disabled={!reviewReady}
                                    >
                                      Approve refund
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-ghost btn-danger-ghost"
                                      onClick={() => setConfirming('Denied')}
                                      disabled={!reviewReady}
                                    >
                                      Deny refund
                                    </button>
                                  </div>
                                )}

                                {!reviewReady && (
                                  <p className="muted small">Add a reviewer name and a note before resolving.</p>
                                )}
                                {resolveError && <div className="error" role="alert">{resolveError}</div>}
                              </div>
                            ) : null}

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
      </section>
    </div>
  )
}
