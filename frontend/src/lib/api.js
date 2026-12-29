// Small helper for calling the Nestnbest backend.
//
//   import api from '../lib/api'
//   const { user } = await api.post('/auth/login', { email, password })
//
// In development, Vite forwards /api to the backend (see vite.config.js).
// In production, set VITE_API_URL to the backend address, e.g. https://api.nestnbest.com/api
const BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(message, status, code, fields) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

// Full address of an uploaded file, e.g. fileUrl('/uploads/properties/x/y.jpg')
const API_ORIGIN = /^https?:\/\//.test(BASE_URL) ? new URL(BASE_URL).origin : ''
export const fileUrl = (path) => (path ? `${API_ORIGIN}${path}` : '')

// Address of a file the browser downloads straight from the API, e.g. downloadUrl('/leads/export.csv')
export const downloadUrl = (path) => `${BASE_URL}${path}`

const request = async (method, path, body) => {
  let response
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      credentials: 'include', // send the login cookie
      // FormData (file uploads) sets its own content type
      headers: body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('Could not reach the server. Please check your connection and try again.', 0, 'network_error')
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    // Response had no JSON body
  }

  if (!response.ok) {
    const err = data?.error || {}
    throw new ApiError(err.message || 'Something went wrong. Please try again.', response.status, err.code, err.fields)
  }
  return data
}

const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  patch: (path, body) => request('PATCH', path, body),
  delete: (path) => request('DELETE', path),
}

export default api
