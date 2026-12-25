import { Inngest } from 'inngest'
import { serve } from 'inngest/next'
import { companies } from '@/lib/domain'
import { deliverAlerts, queueAlerts, syncBoard } from '@/lib/worker'

export const maxDuration = 120
const inngest = new Inngest({id:'first48'})
const poll = inngest.createFunction({id:'poll-openings',triggers:[{cron:'*/15 * * * *'}],concurrency:1},async({step})=>{
  await Promise.all(companies.filter(c=>c.board).map(c=>step.run('sync-'+c.board,()=>syncBoard(c.name))))
  return step.run('queue-alerts',queueAlerts)
})
const deliver = inngest.createFunction({id:'deliver-mail',triggers:[{cron:'*/5 * * * *'}],concurrency:1},async({step})=>{
  await step.run('queue-current-alerts',queueAlerts)
  return step.run('deliver',deliverAlerts)
})
const handlers = serve({client:inngest,functions:[poll,deliver]})
function endpoint(method:'GET'|'POST'|'PUT') {
  return async (...args:Parameters<typeof handlers.GET>) => {
    if(process.env.FIRST48_SCHEDULER !== "inngest" || !process.env.SUPABASE_SERVICE_ROLE_KEY ||
      (process.env.NODE_ENV==='production' && !process.env.INNGEST_SIGNING_KEY)) {
      return Response.json({error:'Background scheduling is not configured.'},{status:503})
    }
    if(Number(args[0].headers.get('content-length')) > 1_000_000) {
      return new Response(null,{status:413})
    }
    return handlers[method](...args)
  }
}
export const GET=endpoint('GET')
export const POST=endpoint('POST')
export const PUT=endpoint('PUT')
