import { createClient } from '@supabase/supabase-js'
import { companies } from '../../../lib/domain.ts'
import { deliverAlerts, queueAlerts, syncBoard } from '../../../lib/worker-core.ts'

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null,{status:405})
  const token = request.headers.get('x-first48-scheduler') ?? ''
  if (!/^[0-9a-f-]{72}$/.test(token)) return new Response(null,{status:401})
  const client = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{
    auth:{persistSession:false,autoRefreshToken:false},
  })
  const authorization = await client.rpc('first48_check_scheduler_token',{candidate:token})
  if (authorization.error) return new Response(null,{status:503})
  if (!authorization.data) return new Response(null,{status:401})
  const input = await request.json().catch(()=>null)
  if (input?.mode !== 'feeds' && input?.mode !== 'notifications') return new Response(null,{status:400})
  try {
    if (input.mode==='feeds') {
      const boards=await Promise.all(companies.filter(company=>company.board).map(company=>syncBoard(client,company.name)))
      return Response.json({boards})
    }
    const appUrl=Deno.env.get('APP_URL')
    const queued=await queueAlerts(client,appUrl)
    const delivery=await deliverAlerts(client,{
      appUrl,
      apiKey:Deno.env.get('BREVO_API_KEY'),
      sender:Deno.env.get('BREVO_SENDER_EMAIL'),
    })
    return Response.json({queued,delivery})
  } catch {
    return Response.json({error:'First48 scheduled work failed.'},{status:500})
  }
})
