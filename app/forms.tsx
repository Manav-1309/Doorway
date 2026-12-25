'use client'

import { useState } from 'react'
import { BellPlus, Clipboard, Plus, Send, Users } from 'lucide-react'
import { alternateStatus, companies, contactGroup, deadline, draft, safeUrl, type Application, type Contact, type Job, type Watch, type Workspace } from '@/lib/domain'
import { Clock, CompanyMark, External, field } from './ui'

export type Update = (fn:(state:Workspace)=>Workspace, message:string)=>Promise<boolean>

export function WatchForm({existing,company,save}: {existing?:Watch;company?:string;save:(watch:Watch)=>Promise<boolean>}) {
  const [busy,setBusy] = useState(false)
  return <form className="form" onSubmit={async event=>{
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true)
    await save({id:existing?.id ?? crypto.randomUUID(),company:field(data,'company'),role:field(data,'role'),location:field(data,'location'),track:field(data,'track'),pay:field(data,'pay'),active:existing?.active ?? true})
    setBusy(false)
  }}>
    <label>Company<select name="company" defaultValue={existing?.company ?? company ?? ''}><option value="">All companies</option>{companies.map(c=><option key={c.name}>{c.name}</option>)}</select></label>
    <label>Role keyword<input name="role" defaultValue={existing?.role} placeholder="e.g. Software Engineer…" maxLength={120}/></label>
    <label>Location keyword<input name="location" defaultValue={existing?.location} placeholder="e.g. Bengaluru…" maxLength={120}/></label>
    <div className="form-row"><label>Hiring track<select name="track" defaultValue={existing?.track ?? ''}><option value="">Any track</option><option>Direct FTE</option><option>Intern + PPO</option></select></label><label>Annual total compensation<select name="pay" defaultValue={existing?.pay ?? ''}><option value="">Any compensation</option><option value="25">₹25 LPA+</option><option value="20">₹20–&lt;25 LPA</option></select></label></div>
    <button className="button primary" disabled={busy}><BellPlus size={17}/>{busy?'Saving…':'Save watch'}</button>
  </form>
}

export function ContactForm({existing,save}: {existing?:Contact;save:(contact:Contact)=>Promise<boolean>}) {
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  return <form className="form" onSubmit={async event=>{
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const url = field(data,'url')
    const start = field(data,'start')
    const checked = field(data,'checked')
    if (url && !safeUrl(url)) {setError('Enter a profile URL beginning with https://.');return}
    if (start && checked && start > checked) {setError('The verification date must be on or after the employment start.');return}
    setError('');setBusy(true)
    await save({id:existing?.id ?? crypto.randomUUID(),name:field(data,'name'),company:field(data,'company'),title:field(data,'title'),url:safeUrl(url),college:field(data,'college'),start,checked,fromImport:existing?.fromImport})
    setBusy(false)
  }}>
    <div className="form-row"><label>Full name<input name="name" defaultValue={existing?.name} required maxLength={150}/></label><label>Current employer<input name="company" defaultValue={existing?.company} required maxLength={150}/></label></div>
    <label>Profile URL<input type="url" name="url" defaultValue={existing?.url} placeholder="https://www.linkedin.com/in/…" maxLength={2000}/></label>
    <div className="form-row"><label>Job title<input name="title" defaultValue={existing?.title} maxLength={150}/></label><label>Verified college<input name="college" defaultValue={existing?.college} maxLength={150}/></label></div>
    <div className="form-row"><label>Continuous employment start<input type="date" name="start" defaultValue={existing?.start}/></label><label>Current employment checked on<input type="date" name="checked" defaultValue={existing?.checked} max={new Date().toISOString().slice(0,10)}/></label></div>
    <p className="muted">Use the employee’s profile or confirmation to verify education and dates.</p>
    {error && <p role="alert" className="error">{error}</p>}
    <button className="button primary" disabled={busy}><Users size={17}/>{busy?'Saving…':'Save contact'}</button>
  </form>
}

export function JobForm({save}: {save:(job:Job)=>Promise<boolean>}) {
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  return <form className="form" onSubmit={async event=>{
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const url = safeUrl(field(data,'url'))
    if (!url) {setError('Enter an official posting URL beginning with https://.');return}
    const date = (name:string)=>field(data,name) ? new Date(field(data,name)).toISOString() : undefined
    setError('');setBusy(true)
    await save({id:'manual-'+url,company:field(data,'company'),title:field(data,'title'),location:field(data,'location'),url,track:field(data,'track')==='Direct FTE'?'Direct FTE':'Intern + PPO',published:date('published') ?? null,closes:date('closes'),seen:new Date().toISOString(),evidence:'Manually recorded from employer posting'})
    setBusy(false)
  }}>
    <div className="form-row"><label>Employer<input name="company" required maxLength={150}/></label><label>Role title<input name="title" required maxLength={150}/></label></div>
    <label>Official posting URL<input name="url" type="url" required maxLength={2000}/></label>
    <div className="form-row"><label>Location<input name="location" required maxLength={150}/></label><label>Hiring track<select name="track"><option>Direct FTE</option><option>Intern + PPO</option></select></label></div>
    <div className="form-row"><label>Published at, if known<input name="published" type="datetime-local"/></label><label>Employer closing time, if known<input name="closes" type="datetime-local"/></label></div>
    {error && <p role="alert" className="error">{error}</p>}
    <button className="button primary" disabled={busy}><Plus size={17}/>{busy?'Saving…':'Track application'}</button>
  </form>
}

export function JobDetail({job,application,workspace,now,update,notify,feedDelayed=false}: {job:Job;application?:Application;workspace:Workspace;now:number;update:Update;notify:(message:string)=>void;feedDelayed?:boolean}) {
  const [contactId,setContactId] = useState('')
  const [verified,setVerified] = useState(false)
  const [checked,setChecked] = useState(false)
  const [busy,setBusy] = useState(false)
  const [replyFor,setReplyFor] = useState<'primary'|'alternate'|null>(null)
  const app = application ? {...application,job} : undefined
  const status = app ? alternateStatus(app,workspace.profile.wait,now) : 'searching'
  const primary = workspace.contacts.filter(c=>contactGroup(c,job,workspace.profile.college,now)==='primary')
  const alternate = workspace.contacts.filter(c=>contactGroup(c,job,workspace.profile.college,now)==='alternate')
  const unverified = workspace.contacts.filter(c=>contactGroup(c,job,workspace.profile.college,now)==='unverified')
  const isAlternate = status==='ready' || (status==='check' && checked)
  const candidates = isAlternate ? alternate : app?.primary || app?.alternate ? [] : primary
  const selected = candidates.find(c=>c.id===contactId)
  const message = selected ? draft(selected,job,workspace.profile,isAlternate) : ''
  const actionable = [app?.alternate,app?.primary].find(a=>a?.reply==='Yes' || a?.reply==='Contact shared')
  const withinTarget = !job.closed && deadline(job)>now
  async function save(changes:Partial<Application>, description:string) {
    setBusy(true)
    const result = await update(state=>{
      const original = state.applications.find(a=>a.job.id===job.id)
      const item = {...(original ?? {job,tracked:new Date().toISOString(),stage:'Tracking'}),job,...changes}
      return {...state, applications:[item,...state.applications.filter(a=>a.job.id!==job.id)]}
    },description)
    setBusy(false)
    return result
  }
  const detailStamp = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(job.published ?? job.seen))
  return <div className="detail">
    <div className="detail-intro"><CompanyMark name={job.company}/><div><strong>{job.company}</strong><div className="muted">{job.location}</div></div><Clock job={job} now={now}/></div>
    <div className="tagline"><span className="badge quiet">{job.track}</span>{job.sample && <span className="badge amber">Sample opening</span>}{feedDelayed && <span className="badge amber">Sync delayed</span>}</div>
    <dl className="facts"><div><dt>{job.published?'Published':'First seen (estimated target)'}</dt><dd>{detailStamp}</dd></div><div><dt>{job.track==='Intern + PPO'?'Conversion compensation':'Annual total compensation'}</dt><dd>{job.pay===undefined?'Undisclosed':`₹${job.pay}${job.payMax && job.payMax!==job.pay ? '–'+job.payMax:''} LPA`}</dd></div>{job.stipend && <div><dt>Internship compensation</dt><dd>{job.stipend}</dd></div>}{job.closes && <div><dt>Employer closes</dt><dd>{new Date(job.closes).toLocaleString()}</dd></div>}{job.evidence && <div><dt>Posting evidence</dt><dd>{job.evidence}{job.pay!==undefined && job.payMax!==undefined && ((job.pay<20 && job.payMax>=20)||(job.pay<25 && job.payMax>=25)) ? ' · Range crosses a watch threshold' : ''}</dd></div>}</dl>
    <div className="actions"><External url={actionable?.invite || job.url}>{actionable?.invite?'Open referral invite':job.sample?'Company careers':'Official posting'}</External>
      {!app && <button className="button primary" disabled={busy} onClick={()=>void save({},'Application added to your tracker.')}><Plus size={16}/>Track application</button>}
    </div>
    {app && <>
      <section className="detail-section">
        <h3>Application</h3>
        {app.submitted ? <><p className="muted">Submitted {new Date(app.submitted).toLocaleString()} · {actionable?.contact.name ?? 'Employer application'}</p><label className="stage-label">Current stage<select value={app.stage} disabled={busy} onChange={event=>void save({stage:event.target.value},'Application stage updated.')}><option>Applied</option><option>Interview</option><option>Offer</option><option>Rejected</option><option>Withdrawn</option></select></label></>
          : <div className="actions"><button className="button primary" disabled={busy} onClick={()=>void save({stage:'Applied',submitted:new Date().toISOString()},'Application marked as submitted.')}>Confirm I applied</button>{!app.direct && <button className="button" disabled={busy} onClick={()=>void save({direct:true},'Direct application selected.')}>Apply directly</button>}</div>}
        {app.direct && !app.submitted && <p className="muted">Open the official posting, complete the employer form, then confirm submission here.</p>}
      </section>
      <section className="detail-section">
        <h3>Referral</h3>
        <p className="muted">{workspace.snapshot ? 'Your imported LinkedIn connections and manually verified contacts · Snapshot ' + new Date(workspace.snapshot).toLocaleDateString() : 'Your manually added contacts'}. Confirm role eligibility with the employee or employer before recording outreach.</p>
        {!workspace.profile.college && <p className="callout">Set your college in Settings to match alumni.</p>}
        {unverified.length > 0 && <p className="callout">{unverified.length} {job.company} contact{unverified.length===1?' needs':'s need'} school or tenure verification.</p>}
        {status==='waiting' && <p className="callout">Check again after {new Date(Date.parse(app.primary!.sent)+workspace.profile.wait*3600000).toLocaleString()}.</p>}
        {status==='late' && <p className="callout">The reply window ends after your application target. You can apply directly now.</p>}
        {status==='check' && <label className="check"><input type="checkbox" checked={checked} onChange={e=>{setChecked(e.target.checked);setContactId('');setVerified(false)}}/>I checked LinkedIn and there is no reply.</label>}
        {status==='searching' && !unverified.length && withinTarget && workspace.profile.college && <button className="button" disabled={busy} onClick={()=>void save({searchComplete:true},'Same-college search completed.')}>Confirm zero eligible alumni</button>}
        {isAlternate && !alternate.length && <p className="callout">No verified alternate in your contacts. Use the official posting to apply directly.</p>}
        {['primary','alternate'].map(key=>{
          const kind = key as 'primary'|'alternate'
          const attempt = app[kind]
          if (!attempt) return null
          return <div className="attempt" key={key}><strong>{attempt.contact.name} · {kind==='primary'?'Same college':'Alternate'}</strong><p className="muted">Sent {new Date(attempt.sent).toLocaleString()} · {attempt.reply ?? 'Awaiting reply'}</p>
            {attempt.details && <p>{attempt.details}</p>}{attempt.invite && <External url={attempt.invite}>Referral invite</External>}
            {replyFor!==kind ? <button className="button compact" onClick={()=>setReplyFor(kind)}>Record reply</button> :
              <form className="form" onSubmit={async event=>{
                event.preventDefault()
                const data = new FormData(event.currentTarget)
                const invite = field(data,'invite')
                if (invite && !safeUrl(invite)) {notify('Use an HTTPS referral invite.');return}
                if (await save({[kind]:{...attempt,reply:field(data,'reply'),details:field(data,'details'),invite:safeUrl(invite),replyAt:new Date().toISOString()}},'Reply recorded.')) setReplyFor(null)
              }}><label>Reply<select name="reply" defaultValue={attempt.reply ?? 'Yes'}><option>Yes</option><option>Contact shared</option><option>Declined</option><option>Needs follow-up</option></select></label><label>Instructions or shared email<textarea name="details" defaultValue={attempt.details} maxLength={2000} required/></label><label>Referral invite URL<input type="url" name="invite" defaultValue={attempt.invite} maxLength={2000}/></label><button className="button primary compact" disabled={busy}>Save reply</button></form>}
          </div>
        })}
        {!app.submitted && !app.direct && withinTarget && candidates.length>0 && <div className="form referral">
          <label>{isAlternate?'Eligible alternate contacts':'Same-college contacts'}<select value={contactId} onChange={e=>{setContactId(e.target.value);setVerified(false)}}><option value="">Choose a contact</option>{candidates.map(c=><option key={c.id} value={c.id}>{c.name} · {c.title || c.college}</option>)}</select></label>
          {selected && <><p className="muted">{selected.college} · Employed since {selected.start} · Verified {selected.checked}</p><label>LinkedIn draft<textarea readOnly value={message}/></label><div className="actions"><button className="button compact" onClick={async()=>{try{await navigator.clipboard.writeText(message);notify('Draft copied.')}catch{notify('Select the text in the draft to copy it.')}}}><Clipboard size={15}/>Copy draft</button><External url={selected.url}>Open profile</External></div><label className="check"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/>I verified referral eligibility for this opening.</label><button className="button primary" disabled={!verified || busy} onClick={()=>void save({[isAlternate?'alternate':'primary']:{contact:selected,sent:new Date().toISOString()}},'Outreach recorded.')}><Send size={15}/>Confirm I sent the message</button></>}
        </div>}
      </section>
    </>}
  </div>
}
