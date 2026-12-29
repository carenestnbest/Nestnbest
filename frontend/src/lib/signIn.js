// Signing in, including the second step for accounts that use an authenticator app.
import api from './api'

// The window that asks for the 6-digit code registers itself here (see components/TwoStepPrompt.jsx)
let askForCode = null
export const registerTwoStepPrompt = (ask) => {
  askForCode = ask
  return () => { if (askForCode === ask) askForCode = null }
}

// Resolves with { user } once the person is signed in.
// Rejects with an error whose message can be shown as it is.
export const signIn = async (email, password) => {
  const res = await api.post('/auth/login', { email, password })
  if (!res.twoStep) return res
  if (!askForCode) throw new Error('Please reload the page and sign in again.')
  // Opens the code window and waits until it is finished or closed
  return askForCode(res.ticket)
}
