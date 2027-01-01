import { ZodError } from 'zod'

// Throw this anywhere to send a clean error to the client:
//   throw new ApiError(404, 'Property not found')
export class ApiError extends Error {
  // fields (optional): [{ field, message }] to show a message under a box of a form
  constructor(status, message, code, fields) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

export const notFound = (req, res) => {
  res.status(404).json({ error: { message: `Route not found: ${req.method} ${req.originalUrl}` } })
}

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  if (err instanceof ZodError) {
    const first = err.issues[0]
    return res.status(400).json({
      error: {
        message: first?.message || 'Invalid input',
        code: 'validation_error',
        fields: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      },
    })
  }
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: { message: err.message, code: err.code, ...(err.fields ? { fields: err.fields } : {}) } })
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { message: 'Invalid JSON in request body' } })
  }
  console.error(err)
  res.status(500).json({ error: { message: 'Something went wrong. Please try again.' } })
}
