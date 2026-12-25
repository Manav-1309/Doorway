import { NextResponse } from 'next/server'
import { z } from 'zod'
import { blank } from '@/lib/domain'
import { limitedJson, siteOrigin } from '@/lib/request'
import { authConfigured, session } from '@/lib/server'

const str = z.string().max(4000)
const stamp = z.iso.datetime({ offset: true })
const job = z.object({id:str, company:str, title:str, location:str, track:z.enum(['Direct FTE','Intern + PPO']), url:str, published:stamp.nullable(), seen:stamp, closes:stamp.optional(), closed:z.boolean().optional(), pay:z.number().optional(), payMax:z.number().optional(), stipend:str.optional(), evidence:str.optional(), sample:z.boolean().optional()})
const contact = z.object({id:str,name:str,company:str,title:str,url:str,college:str,start:str,checked:str,fromImport:z.boolean().optional(),collegeMatch:z.enum(['same','other','unknown']).optional()})
const attempt = z.object({contact,sent:stamp,reply:z.enum(['Yes','Contact shared','Declined','Needs follow-up']).optional(),details:str.optional(),replyAt:stamp.optional(),invite:str.optional(),batch:z.number().int().min(1).max(20000).optional()})
const shape = z.object({revision:z.number().int().min(0).max(2147483646),data:z.object({
  profile:z.object({name:str,college:str,experience:str,wait:z.number().int().min(24).max(36),alerts:z.boolean()}),
  watches:z.array(z.object({id:str,company:str,role:str,location:str,track:z.enum(['','Direct FTE','Intern + PPO']),pay:z.enum(['','20','25']),active:z.boolean()})).max(100),
  contacts:z.array(contact).max(20000),
  applications:z.array(z.object({job,stage:z.enum(['Tracking','Applied','Interview','Offer','Rejected','Withdrawn']),tracked:stamp,submitted:stamp.optional(),primary:attempt.optional(),alternate:attempt.optional(),searchComplete:z.boolean().optional(),direct:z.boolean().optional(),outreach:z.array(attempt).max(20000).optional()})).max(1500),
  snapshot:stamp.optional(),
})})

export async function GET() {
  const client = await session()
  const {data:{user}={user:null}} = await client?.auth.getUser().catch(()=>({data:{user:null}})) ?? {}
  if (!client || !user) return NextResponse.json({configured:authConfigured,user:null})
  const row = await client.from('first48_workspaces').select('data,revision').eq('user_id',user.id).maybeSingle()
  if (row.error) return NextResponse.json({error:'Could not load workspace.'},{status:503})
  return NextResponse.json({configured:true,user:user.email,...(row.data ?? {data:blank(),revision:0})})
}

export async function PUT(request: Request) {
  if (request.headers.get('origin') !== siteOrigin(request)) return NextResponse.json({error:'Invalid request origin.'},{status:403})
  const client = await session()
  const user = (await client?.auth.getUser())?.data.user
  if (!client || !user) return NextResponse.json({error:'Sign in to save.'},{status:401})
  if (Number(request.headers.get('content-length')) > 5_000_000) return NextResponse.json({error:'Workspace is too large.'},{status:413})
  const payload = shape.safeParse(await limitedJson(request, 5_000_000).catch(()=>null))
  if (!payload.success) return NextResponse.json({error:'Invalid workspace data.'},{status:400})
  const {revision,data} = payload.data
  const next = revision + 1
  const result = revision === 0
    ? await client.from('first48_workspaces').insert({user_id:user.id,data,revision:next}).select('revision').maybeSingle()
    : await client.from('first48_workspaces').update({data,revision:next}).eq('user_id',user.id).eq('revision',revision).select('revision').maybeSingle()
  if (result.error && result.error.code !== '23505') return NextResponse.json({error:'Could not save workspace.'},{status:503})
  if (!result.data) return NextResponse.json({error:'This workspace changed in another tab. Reload to continue.'},{status:409})
  return NextResponse.json({revision:next})
}
