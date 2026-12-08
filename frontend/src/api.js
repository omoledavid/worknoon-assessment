const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

async function request(path, options = {}) {
  const headers = {
    Accept: 'application/json',
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...options.headers
  }
  const res = await fetch(`${API_URL}${path}`, { ...options, headers })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.message || `Request failed (${res.status})`)
  }
  return data
}

export const api = {
  getHealth: () => request('/api/health'),
  getCustomers: () => request('/api/customers'),
  getOrders: (customerId) => request(`/api/customers/${customerId}/orders`),
  getPolicy: () => request('/api/policy'),
  submitRefund: (payload) =>
    request('/api/refund-requests', { method: 'POST', body: JSON.stringify(payload) }),
  listRefunds: (decision = '') =>
    request(`/api/refund-requests${decision ? `?decision=${decision}` : ''}`),
  getRefund: (id) => request(`/api/refund-requests/${id}`),
  resolveRefund: (id, payload) =>
    request(`/api/refund-requests/${id}/resolution`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  clearUserRefunds: () =>
    request('/api/refund-requests?scope=user', { method: 'DELETE' })
}

export const API_URL_DISPLAY = API_URL
