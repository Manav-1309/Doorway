import 'server-only'
import { workerClient } from './server'
import * as core from './worker-core'

function db() {
  const client = workerClient()
  if (!client) throw new Error('Configure the First48 worker credentials.')
  return client
}

export const syncBoard = (name:string) => core.syncBoard(db(),name)
export const queueAlerts = () => core.queueAlerts(db(),process.env.APP_URL)
export const deliverAlerts = () => core.deliverAlerts(db(),{
  apiKey:process.env.BREVO_API_KEY,
  sender:process.env.BREVO_SENDER_EMAIL,
  appUrl:process.env.APP_URL,
})
