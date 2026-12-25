import type { Board, Job } from './domain.ts'

type Snapshot = { jobs: Job[]; synced_at: string | null; failed_at: string | null }

export function stripeBoard(snapshot: Snapshot | undefined, unavailable: boolean, now: number): Board {
  const synced = snapshot?.synced_at ?? null
  const failed = snapshot?.failed_at
  const latestFailed = failed && (!synced || Date.parse(failed)>=Date.parse(synced))
  const checked = latestFailed ? failed : synced
  const overdue = checked!==null && now-Date.parse(checked)>45*60_000
  const issue = unavailable ? 'status-unavailable' : latestFailed ? 'check-failed' : overdue ? 'overdue' : undefined
  return {company:'Stripe',jobs:snapshot?.jobs??[],synced,checked,delayed:Boolean(issue),issue}
}
