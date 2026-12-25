import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { blank, type Contact, type Job } from '../lib/domain.ts'
import { deliverAlerts, queueAlerts } from '../lib/worker-core.ts'

type OutboxRow = {
  event_key: string
  user_id: string
  job_id: string
  subject: string
  body: string
  status: string
  provider_id?: string
}

test('worker queues one alert across overlapping watches and replays, then sends it once', async (context) => {
  const outbox = new Map<string, OutboxRow>()
  const now = new Date().toISOString()
  const job: Job & { alertable: boolean } = {
    id: 'verification-opening',
    company: 'Stripe',
    title: 'Software Engineer I',
    location: 'Bengaluru, India',
    track: 'Direct FTE',
    url: 'https://example.com/jobs/1',
    published: now,
    seen: now,
    pay: 25,
    alertable: true,
  }
  const data = blank()
  data.watches = ['one', 'two'].map(id => ({
    id, company:job.company, track:'Direct FTE', role:'Software Engineer', location:'India', pay:'25', active:true,
  }))
  const workspace = { user_id:'2cd46bd8-c163-4b68-8fa4-75fab49e0750', data, revision:1 }
  const email = 'fixture@example.invalid'
  const client = createClient('https://database.example.invalid','test-key',{
    auth:{autoRefreshToken:false,persistSession:false},
    global:{fetch:async (input,init)=>{
      const url = new URL(String(input))
      const method = init?.method ?? 'GET'
      const body = () => JSON.parse(String(init?.body))
      if (url.pathname === '/rest/v1/first48_feeds') return Response.json([{jobs:[job]}])
      if (url.pathname === '/rest/v1/first48_workspaces') {
        if (method==='PATCH') {
          Object.assign(workspace,body())
          return new Response(null,{status:204})
        }
        return Response.json([workspace])
      }
      if (url.pathname === '/auth/v1/admin/users/2cd46bd8-c163-4b68-8fa4-75fab49e0750') {
        return Response.json({id:'2cd46bd8-c163-4b68-8fa4-75fab49e0750',email,email_confirmed_at:now})
      }
      if (url.pathname === '/rest/v1/first48_outbox') {
        if (method==='GET') return Response.json([...outbox.values()].filter(row=>row.status==='queued'))
        if (method==='POST') {
          const inserted=[]
          for (const row of body() as OutboxRow[]) {
            if (outbox.has(row.event_key)) continue
            outbox.set(row.event_key,{...row,status:'queued'})
            inserted.push({event_key:row.event_key})
          }
          return Response.json(inserted,{status:201})
        }
        if (method==='PATCH') {
          const key=url.searchParams.get('event_key')?.slice(3) ?? ''
          const status=url.searchParams.get('status')?.slice(3)
          const row=outbox.get(key)
          const rows=row && row.status===status ? [Object.assign(row,body())] : []
          return url.searchParams.has('select')
            ? Response.json(rows[0]??null)
            : new Response(null,{status:204})
        }
      }
      throw new Error('Unexpected isolated request: '+method+' '+url.pathname)
    }},
  })

  assert.deepEqual(await queueAlerts(client),{queued:1})
  assert.deepEqual(await queueAlerts(client),{queued:0})
  assert.equal(workspace.data.applications.length,1)
  assert.deepEqual(await deliverAlerts(client,{}),{configured:false})
  assert.equal([...outbox.values()][0].status,'queued')

  let deliveries=0
  let rejectCredentials=true
  context.mock.method(globalThis,'fetch',async (input:RequestInfo|URL,init?:RequestInit)=>{
    assert.equal(String(input),'https://api.brevo.com/v3/smtp/email')
    const message=JSON.parse(String(init?.body))
    assert.equal(message.to[0].email,email)
    assert.equal(message.subject,'Stripe: Software Engineer I')
    assert.match(message.textContent,/https:\/\/first48\.example\.invalid\/\?tab=applications&job=verification-opening$/)
    if (rejectCredentials) return Response.json({code:"unauthorized"},{status:401})
    deliveries++
    return Response.json({messageId:'<isolated-acceptance>'},{status:201})
  })
  const delivery={apiKey:'test-only',sender:'sender@example.invalid',appUrl:'https://first48.example.invalid'}
  assert.deepEqual(await deliverAlerts(client,delivery),{sent:0,providerRejected:true})
  assert.equal([...outbox.values()][0].status,'queued')
  rejectCredentials=false
  assert.deepEqual(await deliverAlerts(client,delivery),{sent:1})
  assert.deepEqual(await deliverAlerts(client,delivery),{sent:0})
  assert.equal(deliveries,1)
  assert.equal([...outbox.values()][0].status,'sent')
  assert.equal([...outbox.values()][0].provider_id,'<isolated-acceptance>')

  job.published = new Date(Date.now()-37*3600000).toISOString()
  workspace.data.watches = []
  assert.deepEqual(await queueAlerts(client),{queued:1})
  assert.deepEqual(await queueAlerts(client),{queued:0})
  const reminder = [...outbox.values()].find(row=>row.subject==='Stripe: apply directly now')
  assert.ok(reminder)
  assert.match(reminder.body,/Hour 36 reminder/)

  const contact: Contact = {id:'alum',name:'Asha Rao',company:'Stripe',title:'Engineer',url:'',college:'',start:'',checked:'',collegeMatch:'same'}
  workspace.data.applications[0].outreach = [{contact,sent:now,batch:1,reply:'Yes',replyAt:now}]
  assert.deepEqual(await deliverAlerts(client,delivery),{sent:0})
  assert.equal(reminder.status,'skipped')
  assert.deepEqual(await queueAlerts(client),{queued:1})
  assert.equal([...outbox.values()].at(-1)?.subject,'Notifying: action required.')
})
