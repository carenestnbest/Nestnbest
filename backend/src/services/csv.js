// Builds a CSV file that opens correctly in Excel.
// - starts with a byte-order mark, so Excel reads names in Hindi and the rupee sign correctly
// - a cell that begins with = + - @ gets a leading apostrophe, so Excel never runs it as a formula
const cell = (value) => {
  if (value === null || value === undefined) return ''
  let text = value instanceof Date ? formatDate(value) : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

// 29-12-2026 14:05 in India time; Excel shows it as typed
export const formatDate = (date) =>
  date
    ? new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
      }).format(new Date(date)).replace(/\//g, '-').replace(',', '')
    : ''

// Phone numbers without the "+", which Excel would otherwise treat as the start of a formula
export const plainPhone = (...parts) => parts.filter(Boolean).join(' ').replace(/^\+/, '').trim()

export const toCsv = (columns, rows) =>
  '\uFEFF' + [columns.map((c) => cell(c.title)).join(','), ...rows.map((row) => columns.map((c) => cell(c.value(row))).join(','))].join('\r\n') + '\r\n'

export const sendCsv = (res, name, columns, rows) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="nestnbest-${name}-${today}.csv"`)
  res.setHeader('Cache-Control', 'no-store')
  res.send(toCsv(columns, rows))
}

// The most rows one file may hold
export const EXPORT_LIMIT = 5000
