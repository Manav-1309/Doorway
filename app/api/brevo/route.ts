import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { workerClient } from '@/lib/server'

export async function POST(request:Request) {
  const expected=Buffer.from(process.env.BREVO_WEBHOOK_TOKEN??'')
  const received=Buffer.from(request.headers.get('authorization')?.replace(/^Bearer /i,'')??'')
  if(!expected.length||expected.length!==received.length||!timingSafeEqual(expected,received))return new Response(null,{status:401})
  const client=workerClient()
  if(!client)return new Response(null,{status:503})
  const body=await request.json().catch(()=>null)
  const events=Array.isArray(body)?body:[body]
  for(const event of events){
    const id=event?.['message-id']
    if(typeof id!=='string'||id.length>500)continue
    const status=event.event==='delivered'?'delivered':['hard_bounce','blocked','invalid_email'].includes(event?.event)?'bounced':''
    if(!status)continue
    const {error}=await client.from('first48_outbox').update({status}).eq('provider_id',id).eq('status','sent')
    if(error)return new Response(null,{status:503})
  }
  return NextResponse.json({ok:true})
}
