import { NextResponse } from 'next/server'
import { companies, type Board, type Job } from '@/lib/domain'
import { fetchBoard } from '@/lib/feed'
import { session } from '@/lib/server'
import { stripeBoard } from '@/lib/stripe-board'

export async function GET() {
  const supabase = await session()
  const saved = supabase ? await supabase.from('first48_feeds').select('company,jobs,synced_at,failed_at') : null
  const now = Date.now()
  const boards = await Promise.all(companies.filter(c=>c.board).map(async company => {
    const snapshot = saved?.data?.find(row=>row.company === company.name)
    if (company.board==='stripe') return stripeBoard(snapshot,!saved || Boolean(saved.error),now)
    if (snapshot?.synced_at) {
      return {company:company.name,jobs:(snapshot.jobs as Job[]),synced:snapshot.synced_at,delayed:Boolean(snapshot.failed_at && snapshot.failed_at > snapshot.synced_at) || now - Date.parse(snapshot.synced_at) > 45 * 60_000}
    }
    try { return await fetchBoard(company) }
    catch { return {company:company.name,jobs:[],synced:null,delayed:true} satisfies Board }
  }))
  return NextResponse.json({boards})
}
