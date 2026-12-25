import Dashboard from './dashboard'
import { demo } from '@/lib/domain'

export const dynamic = 'force-dynamic'

export default function Page() {
  const now = Date.now()
  return <Dashboard demo={demo(now)} initialNow={now} />
}
