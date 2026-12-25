import type { SupabaseClient } from '@supabase/supabase-js'
import { createHash } from 'node:crypto'
import { companies, deadline, matches, type Application, type Job, type Workspace } from './domain.ts'
import { fetchBoard } from './feed.ts'
import { directReminderDue, employerMatches, firstAccepted, outreachAttempts } from './referrals.ts'

type StoredJob = Job & { alertable?: boolean }
type Mail = {event_key:string;user_id:string;job_id:string;subject:string;body:string;expires_at?:string}
const hour = 3600000
const eventHash = (text:string)=>createHash('sha256').update(text).digest('hex').slice(0,32)
const mailToken = (key:string)=>key.match(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/)?.slice(1).join('-') ?? key

export async function syncBoard(client:SupabaseClient,name:string) {
  const company=companies.find(c=>c.name===name && c.board)
  if(!company)return
  const {data:before,error:readError}=await client.from('first48_feeds').select('*').eq('company',name).maybeSingle()
  if(readError)throw readError
  let result
  try {result=await fetchBoard(company)}
  catch {
    const {error}=await client.from('first48_feeds').upsert({company:name,jobs:before?.jobs??[],synced_at:before?.synced_at??null,failed_at:new Date().toISOString()})
    if(error)throw error
    return {company:name,delayed:true}
  }
  const prior=new Map<string,StoredJob>(((before?.jobs??[]) as StoredJob[]).map(j=>[j.id,j]))
  const next:StoredJob[]=result.jobs.map(job=>{
    const old=prior.get(job.id)
    prior.delete(job.id)
    return {...job,seen:old?.seen??job.seen,published:old?.published??job.published,alertable:old?.alertable??Boolean(before?.synced_at)}
  })
  next.push(...[...prior.values()].map(job=>({...job,closed:true})))
  const {error}=await client.from('first48_feeds').upsert({company:name,jobs:next,synced_at:result.synced,failed_at:null})
  if(error)throw error
  return {company:name,open:result.jobs.length}
}

export async function queueAlerts(client:SupabaseClient,appUrl?:string) {
  const boards=await client.from('first48_feeds').select('jobs')
  if(boards.error)throw boards.error
  const jobs=boards.data.flatMap(board=>board.jobs as StoredJob[])
  const jobIndex=new Map(jobs.map(j=>[j.id,j]))
  const now=Date.now()
  const base=(appUrl??'').replace(/\/$/,'')
  let queued=0
  for(let offset=0;;offset+=100){
    const result=await client.from('first48_workspaces').select('user_id,data,revision').order('user_id').range(offset,offset+99)
    if(result.error)throw result.error
    const batch:Mail[]=[]
    for(const row of result.data){
      const data=row.data as Workspace
      if(!data.profile?.alerts)continue
      const tracking=new Map(data.applications.map(a=>[a.job.id,a]))
      const newCases:Application[]=[]
      const enqueue=(job:Job,key:string,subject:string,body:string,expires?:number)=>{
        const url='/?tab=applications&job='+encodeURIComponent(job.id)
        batch.push({event_key:eventHash(row.user_id+'|'+job.id+'|'+key),user_id:row.user_id,job_id:job.id,subject,body:body+'\n\nWorkspace: '+base+url,expires_at:expires?new Date(expires).toISOString():undefined})
      }
      for(const job of jobs){
        const remaining=deadline(job)-now
        if(!job.alertable||job.closed||remaining<=0||tracking.get(job.id)?.submitted||!data.watches.some(w=>matches(w,job)))continue
        const contacts=employerMatches(data.contacts,job,data.profile.college,now)
        const referrals=contacts.alumni.length
        const state=referrals ? referrals+' same-college '+(referrals===1?'contact':'contacts')+' in your recorded network. Review the outreach drafts.'
          : contacts.unverified.length ? 'Some contacts still need college verification. Review those matches in your workspace.'
          : 'Review referral options from your recorded network.'
        if(!tracking.has(job.id) && data.applications.length+newCases.length<1500){
          newCases.push({job,stage:'Tracking',tracked:new Date(now).toISOString()})
        }
        enqueue(job,'opening',job.company+': '+job.title,job.title+' · '+job.track+'\nRemaining '+(job.published?'':'(estimated) ')+Math.ceil(remaining/60000)+' minutes.\n'+job.url+'\n'+state,deadline(job))
      }
      if(newCases.length){
        const {error:saveError}=await client.from('first48_workspaces')
          .update({data:{...data,applications:[...newCases,...data.applications]},revision:row.revision+1})
          .eq('user_id',row.user_id).eq('revision',row.revision)
        if(saveError)throw saveError
      }
      for(const app of data.applications){
        const job=jobIndex.get(app.job.id)??app.job
        const remaining=deadline(job)-now
        if(job.sample)continue
        const directDue=directReminderDue(job,app,now)
        if(directDue){
          enqueue(job,'direct-36',job.company+': apply directly now','Hour 36 reminder for '+job.title+'. Apply directly while the role is open.\n'+job.url,deadline(job))
        }
        if(!job.closed&&!app.submitted&&remaining>0&&remaining<=12*hour&&(!directDue||remaining<=4*hour)&&data.watches.some(w=>matches(w,job))){
          const at=remaining<=4*hour?4:12
          enqueue(job,'deadline-'+at,job.company+': application target approaching',Math.ceil(remaining/60000)+' minutes remain for '+job.title+'.\n'+job.url,at===12?deadline(job)-4*hour:deadline(job))
        }
        const attempts=outreachAttempts(app)
        const accepted=firstAccepted(attempts)
        for(const attempt of accepted?[accepted]:attempts){
          if(!attempt?.replyAt||!['Yes','Contact shared'].includes(attempt.reply??''))continue
          const key=[attempt.contact.id,attempt.reply,attempt.details,attempt.invite].join('|')
          const next=app.submitted?'Review your existing application.':attempt.reply==='Contact shared'?'Send your résumé or requested details to the shared contact.':'Follow the referral instructions.'
          enqueue(job,'reply-'+key,'Notifying: action required.',job.company+' · '+job.title+'\n'+attempt.contact.name+' · '+attempt.reply+'\n'+(attempt.details??'')+'\n'+(attempt.invite??'')+'\n'+next+'\n'+(remaining>0?Math.ceil(remaining/60000)+' minutes remain.':'The 48-hour target has elapsed.'))
        }
      }
    }
    for(let start=0;start<batch.length;start+=100){
      const {data,error}=await client.from('first48_outbox').upsert(batch.slice(start,start+100),{onConflict:'event_key',ignoreDuplicates:true}).select('event_key')
      if(error)throw error
      queued+=data.length
    }
    if(result.data.length<100)break
  }
  return {queued}
}

export async function deliverAlerts(client:SupabaseClient, options:{apiKey?:string;sender?:string;appUrl?:string}) {
  const {apiKey,sender,appUrl}=options
  if(!apiKey||!sender||!appUrl)return {configured:false}
  const {data,error}=await client.from('first48_outbox').select('*').eq('status','queued').order('created_at').limit(50)
  if(error)throw error
  let sent=0
  for(const row of data){
    const {data:claim,error:claimError}=await client.from('first48_outbox').update({status:'sending'}).eq('event_key',row.event_key).eq('status','queued').select('event_key').maybeSingle()
    if(claimError)throw claimError
    if(!claim)continue
    const finish=async(status:string,providerId?:string)=>{
      const {error:writeError}=await client.from('first48_outbox').update({status,provider_id:providerId}).eq('event_key',row.event_key).eq('status','sending')
      if(writeError)throw writeError
    }
    const ws=await client.from('first48_workspaces').select('data').eq('user_id',row.user_id).maybeSingle()
    const auth=await client.auth.admin.getUserById(row.user_id)
    if(ws.error||auth.error){await finish('queued');continue}
    const state=ws.data?.data as Workspace | undefined
    const application=state?.applications.find(a=>a.job.id===row.job_id)
    if(!state?.profile.alerts||!auth.data.user?.email_confirmed_at||!auth.data.user.email||(row.expires_at&&(Date.parse(row.expires_at)<=Date.now()||application?.submitted))){
      await finish('skipped');continue
    }
    if(row.expires_at) {
      const source=await client.from('first48_feeds').select('jobs')
      if(source.error){await finish('queued');continue}
      const job=source.data.flatMap(feed=>feed.jobs as Job[]).find(j=>j.id===row.job_id)??application?.job
      const directNotice=row.event_key===eventHash(row.user_id+'|'+row.job_id+'|direct-36')
      if(!job||(directNotice?(!application||!directReminderDue(job,application,Date.now())):!state.watches.some(w=>matches(w,job)))){
        await finish('skipped');continue
      }
    }
    let response
    try {
      response=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json','api-key':apiKey},body:JSON.stringify({
        sender:{email:sender,name:'First48'},to:[{email:auth.data.user.email}],subject:row.subject,textContent:row.body.replace(/\n\nWorkspace: (?:https?:\/\/[^\s]+?)?(\/\?tab=applications&job=[^\s]+)$/, (_match:string,path:string)=>"\n\nWorkspace: "+appUrl.replace(/\/$/,"")+path),headers:{idempotencyKey:mailToken(row.event_key)},
      })})
    }catch {await finish('uncertain');continue}
    if(response.status===401||response.status===403){
      await finish('queued')
      return {sent,providerRejected:true}
    }
    if(response.status===429){await finish('queued');break}
    if(!response.ok){await finish(response.status>=500?'uncertain':'skipped');continue}
    const result=await response.json().catch(()=>null)
    await finish(result?.messageId?'sent':'uncertain',result?.messageId)
    if(result?.messageId)sent++
  }
  return {sent}
}
