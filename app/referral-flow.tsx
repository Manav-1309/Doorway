'use client'

import { useState } from 'react'
import { Clipboard, Send } from 'lucide-react'
import { draft, safeUrl, type Application, type Attempt, type CollegeMatch, type Contact, type Workspace } from '@/lib/domain'
import { collegeMatch, firstAccepted, nextOutreachBatch, outreachAttempts, thankYou } from '@/lib/referrals'
import type { Update } from './forms'
import { External, field } from './ui'

export function CollegeMatchSelect({contact,college,save,disabled=false}: {
  contact:Contact;college:string;save:(selection:CollegeMatch)=>void;disabled?:boolean
}) {
  return <select aria-label={'College match for '+contact.name} value={collegeMatch(contact,college)} disabled={disabled}
    onChange={event=>save(event.currentTarget.value as CollegeMatch)}>
    <option value="unknown">Unverified college</option>
    <option value="same">Same college</option>
    <option value="other">Other college</option>
  </select>
}

export default function ReferralFlow({app,workspace,now,update,notify}: {
  app:Application;workspace:Workspace;now:number;update:Update;notify:(message:string)=>void
}) {
  const [saving,setSaving] = useState(false)
  const [replyFor,setReplyFor] = useState<string|null>(null)
  const {profile} = workspace
  const {attempts,matches,batch,candidates,nextAt,newBatch,stopped} = nextOutreachBatch(app,workspace.contacts,profile.college,now)
  const accepted = firstAccepted(attempts)
  const hasProject = Boolean(profile.experience.trim())

  async function save(mutate:(state:Workspace)=>Workspace,message:string) {
    setSaving(true)
    try { return await update(mutate,message) }
    finally { setSaving(false) }
  }

  function changeAttempts(action:(current:Application,state:Workspace)=>Attempt[], message:string) {
    return save(state=>({...state,applications:state.applications.map(item=>item.job.id===app.job.id
      ? {...item,outreach:action({...item,job:app.job},state)} : item)}),message)
  }

  function markSent(contact: Contact) {
    return changeAttempts((current,state)=>{
      const time = Date.now()
      const next = nextOutreachBatch(current,state.contacts,state.profile.college,time)
      const selected = next.candidates.find(candidate=>candidate.id===contact.id)
      if (!selected || !state.profile.experience.trim()) throw new Error('The draft is no longer available. Review the current batch.')
      return [...next.attempts,{contact:selected,sent:new Date(time).toISOString(),batch:next.batch}]
    },'Outreach marked sent.')
  }

  async function copy(message:string) {
    try { await navigator.clipboard.writeText(message);notify('Draft copied.') }
    catch { notify('Select and copy the text from the draft.') }
  }

  const submittedContactIds = new Set(attempts.map(attempt=>attempt.contact.id))
  return <>
    <p className="muted">{workspace.snapshot
      ? 'Your connections snapshot from '+new Date(workspace.snapshot).toLocaleDateString()+' and manually added contacts'
      : 'Your manually added contacts'}.</p>
    {accepted && <p className="callout" role="status">{accepted.contact.name} said yes. Outreach is complete.</p>}

    {!stopped && <>
      {matches.unverified.length>0 && <details className="callout">
        <summary>{matches.unverified.length} {matches.unverified.length===1?'contact has':'contacts have'} an unverified college</summary>
        <div className="form">{matches.unverified.slice(0,20).map(contact=><div className="actions" key={contact.id}>
          <strong>{contact.name}</strong>
          <CollegeMatchSelect contact={contact} college={profile.college} disabled={saving} save={selection=>void save(state=>({
            ...state,contacts:state.contacts.map(item=>item.id===contact.id?{...item,collegeMatch:selection}:item),
          }),'College match saved.')}/>
        </div>)}</div>
      </details>}
      {!matches.alumni.length && matches.unverified.length>0 &&
        <p className="muted">Review the unverified contacts before treating this search as complete.</p>}
      {nextAt!==null && !newBatch && <p className="callout">Check LinkedIn for replies. Your next batch is available after {new Date(nextAt).toLocaleString()} if nobody says yes.</p>}
      {!candidates.length && !matches.unverified.some(contact=>!submittedContactIds.has(contact.id)) && (nextAt===null||newBatch) &&
        <p className="muted">{attempts.length ? 'You’ve contacted everyone eligible in your recorded network.' : 'No eligible contacts for this employer in your recorded network.'}</p>}

      {candidates.length>0 && <>
        <h4>{batch===1?'Suggested outreach':'Suggested batch '+batch}</h4>
        <p className="muted">Confirm the employer and referral eligibility before sending. Copy the draft, send it in LinkedIn, then mark it sent here.</p>
        {!hasProject ? <form className="form" onSubmit={event=>{
          event.preventDefault()
          const project = field(new FormData(event.currentTarget),'project')
          if (!project) return
          void save(state=>({...state,profile:{...state.profile,experience:project}}),'Project saved for referral drafts.')
        }}><label>One relevant project<textarea name="project" placeholder="e.g. I built a booking app with React and Supabase…" required maxLength={500}/></label><button className="button primary" disabled={saving}>Save project and show drafts</button></form>
          : candidates.map(contact=>{
            const sameCollege = collegeMatch(contact,profile.college)==='same'
            const message = draft(contact,app.job,profile,!sameCollege)
            return <article className="attempt" aria-label={'Draft for '+contact.name} key={contact.id}>
              <strong>{contact.name} · {sameCollege?'Same college':'Other employee'}</strong>
              <p className="muted">{[contact.title,contact.start?'Employed since '+contact.start:'Tenure unknown'].filter(Boolean).join(' · ')}</p>
              <label className="draft-field">LinkedIn draft<textarea readOnly value={message}/></label>
              <div className="actions"><button className="button compact" onClick={()=>void copy(message)}><Clipboard size={15}/>Copy draft</button>
                <External url={contact.url}>Open LinkedIn profile</External>
                <button className="button primary compact" disabled={saving} onClick={()=>void markSent(contact)}><Send size={15}/>Mark sent</button></div>
            </article>
          })}
      </>}
    </>}

    {attempts.map(attempt=>{
      const key = attemptKey(attempt)
      return <article className="attempt" aria-label={'Outreach to '+attempt.contact.name} key={key}>
        <strong>{attempt.contact.name}</strong>
        <p className="muted">Sent {new Date(attempt.sent).toLocaleString()} · {attempt.reply ?? 'Awaiting reply'}</p>
        {attempt.details && <p>{attempt.details}</p>}
        {attempt.invite && <External url={attempt.invite}>Referral invite</External>}
        {!accepted && (replyFor!==key ? <button className="button compact" onClick={()=>setReplyFor(key)}>Record reply</button>
          : <form className="form" onSubmit={async event=>{
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            const invite = field(data,'invite')
            if (invite && !safeUrl(invite)) {notify('Use an HTTPS referral invite.');return}
            const reply = field(data,'reply')
            const saved = await changeAttempts(current=>{
              const latest = outreachAttempts(current)
              if (firstAccepted(latest)) throw new Error('A referral is already confirmed.')
              return latest.map(item=>attemptKey(item)===key?{
                ...item,reply,details:field(data,'details'),invite:safeUrl(invite),replyAt:new Date().toISOString(),
              }:item)
            },reply==='Yes'?'Referral accepted. Outreach stopped.':'Reply recorded.')
            if (saved)setReplyFor(null)
          }}>
            <label>Reply<select name="reply" defaultValue={attempt.reply ?? 'Yes'}><option>Yes</option><option>Contact shared</option><option>Declined</option><option>Needs follow-up</option></select></label>
            <label>Instructions or shared email<textarea name="details" defaultValue={attempt.details} maxLength={2000}/></label>
            <label>Referral invite URL<input type="url" name="invite" defaultValue={attempt.invite} maxLength={2000}/></label>
            <button className="button primary compact" disabled={saving}>Save reply</button>
          </form>)}
      </article>
    })}

    {accepted && attempts.some(attempt=>attempt.contact.id!==accepted.contact.id) && <>
      <h4>Thank-you drafts</h4>
      {[...new Map(attempts.filter(attempt=>attempt.contact.id!==accepted.contact.id).map(attempt=>[attempt.contact.id,attempt.contact])).values()].map(contact=>{
        const message = thankYou(contact,app.job,profile.name)
        return <article className="attempt" aria-label={'Thank-you for '+contact.name} key={contact.id}>
          <strong>{contact.name}</strong>
          <label className="draft-field">Thank-you draft<textarea readOnly value={message}/></label>
          <div className="actions"><button className="button compact" onClick={()=>void copy(message)}><Clipboard size={15}/>Copy thank-you</button>
            <External url={contact.url}>Open LinkedIn profile</External></div>
        </article>
      })}
    </>}
  </>
}

function attemptKey(attempt: Attempt) {
  return attempt.contact.id+'|'+attempt.sent
}
