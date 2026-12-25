import { connection } from 'next/server'
import Dashboard from './dashboard'
import { demo } from '@/lib/domain'

export const dynamic = 'force-dynamic'

async function openingSnapshot() {
  await connection()
  const now = Date.now()
  return { demo:demo(now), initialNow:now }
}

export default async function Page() {
  const snapshot = await openingSnapshot()
  return <Dashboard {...snapshot} />
}
