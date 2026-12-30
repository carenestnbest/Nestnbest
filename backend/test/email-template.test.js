// Tests for the branded HTML version of emails.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'
process.env.APP_URL = 'https://example-site.test'

const { renderEmail } = await import('../src/services/emailTemplate.js')
const { sendEmail, testOutbox } = await import('../src/services/notifier.js')
const { default: pool } = await import('../src/db/pool.js')
after(() => pool.end())

test('what people typed can never become HTML or a script', () => {
  const html = renderEmail({
    subject: 'New enquiry for "<b>Villa</b>"',
    text: 'Hi Ravi,\n\nMessage: <script>alert(1)</script> <img src=x onerror=alert(2)> "quoted" & more\n\nPhone: +91 1',
  })
  assert.equal(html.includes('<script>'), false)
  assert.equal(html.includes('<img'), false)
  assert.equal(html.includes('<b>Villa</b>'), false)
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.ok(html.includes('&quot;quoted&quot; &amp; more'))
})

test('our own link becomes a button, other links stay links, and a code is shown large', () => {
  const html = renderEmail({
    subject: 'Your listing is live', canSwitchOff: true,
    text: 'Hi Ravi,\n\nSee https://other.example/page, then manage it from your dashboard: https://example-site.test/dashboard?tab=leads.\n\nLine one\nLine two',
  })
  assert.ok(html.includes('>Open your leads</a>'))
  assert.ok(html.includes('href="https://example-site.test/dashboard?tab=leads"'))
  assert.equal(html.includes('tab=leads."'), false) // the full stop is not part of the address
  assert.ok(html.includes('<a href="https://other.example/page"'))
  assert.ok(html.includes('Line one<br>Line two'))
  assert.ok(html.includes('Choose which emails you get'))

  const reset = renderEmail({ subject: 'Reset', text: 'Hi,\n\nUse this link.\n\nhttps://example-site.test/reset-password?token=abc\n\nIgnore it otherwise.' })
  assert.ok(reset.includes('>Choose a new password</a>'))
  assert.equal(reset.includes('Choose which emails you get'), false) // this email cannot be switched off
  assert.equal((reset.match(/token=abc/g) || []).length, 1) // only the button, not the long address as well

  const code = renderEmail({ subject: 'Code', text: '482913 is your Nestnbest verification code. It is valid for 10 minutes.' })
  assert.match(code, /letter-spacing:8px[^>]*>482913</)
})

test('every email goes out with both the plain text and the HTML version', async () => {
  testOutbox.length = 0
  await sendEmail({ to: 'nobody@example.com', subject: 'Hello', text: 'Hi there,\n\nA short note.' })
  assert.equal(testOutbox[0].text, 'Hi there,\n\nA short note.')
  assert.match(testOutbox[0].html, /^<!doctype html>/)
  assert.ok(testOutbox[0].html.includes('A short note.'))
})
