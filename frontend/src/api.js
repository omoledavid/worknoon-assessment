const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

async function request(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    ...options
  })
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
  getRefund: (id) => request(`/api/refund-requests/${id}`)
}

export const API_URL_DISPLAY = API_URL
