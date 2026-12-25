'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Activity, ArrowRight, ArrowUpRight, Bell, BellPlus, BriefcaseBusiness, Building2, CalendarClock, ChevronDown, ChevronRight, CircleHelp, Clock3, Compass, LayoutDashboard, LogIn, LogOut, Menu, Plus, Radar, Search, Settings, Upload, Users, X } from 'lucide-react'
import { companies, deadline, matches, normalizeCompany, parseConnections, uniqueOpenings, type Board, type CollegeMatch, type Contact, type Job, type Watch, type Workspace } from '@/lib/domain'
import { openingNextStep, openingPriority, type DetailSection } from './opening-view'
import { mergeAddedApplications } from '@/lib/workspace-merge'
import { directReminderDue } from '@/lib/referrals'
import { ContactForm, JobDetail, JobForm, WatchForm, type Update } from './forms'
import { Clock, CompanyMark, External, field, Modal } from './ui'
import { CollegeMatchSelect } from './referral-flow'
import { ThemeSelect, ThemeToggle } from './theme-controls'

const nav = [
  ['overview','Overview',LayoutDashboard],['openings','Openings',Compass],['companies','Companies & watches',Building2],
  ['referrals','Referrals',Users],['applications','Applications',BriefcaseBusiness],['settings','Settings',Settings],
] as const
type View = typeof nav[number][0] | 'watches'
type Panel = {kind:'watch';watch?:Watch;company?:string}|{kind:'contact';contact?:Contact}|{kind:'job';job:Job;section?:DetailSection}|{kind:'company';name:string}|{kind:'auth'|'manual'|'activity'|'help'|'search'}|{kind:'delete';target:'watch'|'contact'|'import';id?:string}
const demoKey = 'first48.workspace.v1'
const intros:Record<View,string> = {
  overview:'Keep your job search moving.', openings:'Explore early-career engineering roles in India.',
  companies:'Browse employers, check feed coverage, and manage your watches.', watches:'Choose which openings should appear in your matches.',
  referrals:'Import your connections and verify potential referrers.', applications:'Track submissions, referrals, and next steps by role.',
  settings:'Manage your profile, referral project, and email preferences.',
}

export default function Dashboard({demo,initialNow}: {demo:{workspace:Workspace;jobs:Job[]};initialNow:number}) {
  const [view,setView] = useState<View>('overview')
  const [workspace,setWorkspace] = useState(demo.workspace)
  const [samples,setSamples] = useState(demo.jobs)
  const [boards,setBoards] = useState<Board[]>([])
  const [feed,setFeed] = useState('Syncing…')
  const [user,setUser] = useState<string|null>(null)
  const [configured,setConfigured] = useState(true)
  const [ready,setReady] = useState(false)
  const [now,setNow] = useState(initialNow)
  const [selectedPanel,setPanel] = useState<Panel|null>(null)
  const [linkedJobId,setLinkedJobId] = useState<string|null>(null)
  const [toast,setToast] = useState('')
  const [importError,setImportError] = useState('')
  const [query,setQuery] = useState('')
  const [track,setTrack] = useState('')
  const [pay,setPay] = useState('')
  const [companyFilter,setCompanyFilter] = useState('')
  const [watchOnly,setWatchOnly] = useState(false)
  const [dueOnly,setDueOnly] = useState(false)
  const [stage,setStage] = useState('')
  const [mobile,setMobile] = useState(false)
  const [busy,setBusy] = useState(false)
  const [authMessage,setAuthMessage] = useState('')
  const [activity,setActivity] = useState<string[]>([])
  const revision = useRef(0)
  const writing = useRef(false)
  const current = useRef(workspace)
  const timer = useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  const upload = useRef<HTMLInputElement>(null)
  const managingCompanies = view==='companies'||view==='watches'
  const label = nav.find(item=>item[0]===(managingCompanies?'companies':view))?.[1]

  function notify(message:string) {
    setToast(message);clearTimeout(timer.current);timer.current=setTimeout(()=>setToast(''),5200)
  }
  function close() {
    setPanel(null);setLinkedJobId(null);setAuthMessage('')
    const url=new URL(location.href)
    if (url.searchParams.has('job')||url.searchParams.has('auth')) {
      url.searchParams.delete('job');url.searchParams.delete('auth');history.replaceState(null,'',url)
    }
  }
  function go(page:View,onlyDue=false) {
    close();setView(page);setCompanyFilter('');setQuery('');setTrack('');setPay('');setWatchOnly(false);setDueOnly(onlyDue);setStage('');setMobile(false)
    history.pushState(null,'',page==='overview'?'/':'/?tab='+page+(onlyDue?'&due=1':''));window.scrollTo(0,0)
  }
  useEffect(()=>{
    function readLocation() {
      const params=new URLSearchParams(location.search)
      const tab=params.get('tab')
      setView(tab==='watches'?'watches':nav.find(item=>item[0]===tab)?.[0]??'overview')
      setDueOnly(tab==='openings'&&params.get('due')==='1')
      setLinkedJobId(params.get('job'))
      const authFailed=params.get('auth')==='failed'
      setPanel(authFailed?{kind:'auth'}:null)
      setAuthMessage(authFailed?'Google sign-in could not be completed. Try again in this browser.':'')
    }
    readLocation()
    const keyboard=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setPanel({kind:'search'})}}
    window.addEventListener('popstate',readLocation);window.addEventListener('keydown',keyboard)
    const tick=setInterval(()=>setNow(Date.now()),30000)
    return ()=>{window.removeEventListener('popstate',readLocation);window.removeEventListener('keydown',keyboard);clearInterval(tick);clearTimeout(timer.current)}
  },[])
  useEffect(()=>{
    let active=true
    async function load() {
      try {
        const raw=localStorage.getItem(demoKey)
        if(raw){const saved=JSON.parse(raw) as typeof demo;current.current=saved.workspace;setWorkspace(saved.workspace);setSamples(saved.jobs)}
      } catch { /* A clean sample workspace is available. */ }
      try {
        const response=await fetch('/api/workspace',{cache:'no-store'})
        if(!response.ok) throw new Error()
        const auth=await response.json()
        if(!active)return
        setConfigured(auth.configured)
        if(auth.user){setUser(auth.user);current.current=auth.data;setWorkspace(auth.data);revision.current=auth.revision}
      } catch {if(active)notify('Account service unavailable. The sample workspace is available locally.')}
      finally {if(active)setReady(true)}
    }
    void load()
    return ()=>{active=false}
  },[])
  const refresh=useCallback(()=>fetch('/api/feed',{cache:'no-store'})
    .then(async response=>{
      if(!response.ok)throw new Error()
      const {boards:next}=await response.json() as {boards:Board[]}
      setBoards(old=>next.map(board=>{
        if(!board.delayed||board.synced)return board
        const prior=old.find(item=>item.company===board.company)
        return prior ? {...board,jobs:prior.jobs,synced:prior.synced,checked:board.checked??prior.checked} : board
      }))
      setFeed(next.some(b=>b.delayed)?'Some feeds delayed':'Feeds synced')
    })
    .catch(()=>{
      setFeed('Sync delayed')
      setBoards(old=>old.map(b=>({...b,delayed:true})))
    }),[])
  useEffect(()=>{void refresh();const poll=setInterval(()=>void refresh(),900000);return ()=>clearInterval(poll)},[refresh])
  const tracked=workspace.applications.map(a=>({...a,job:reconcileJob(a.job,boards)}))
  const applications=new Map(tracked.map(a=>[a.job.id,a]))
  const byTimeLeft=(a:Job,b:Job)=>{
    const left=openingPriority(a,applications.get(a.id),now)
    const right=openingPriority(b,applications.get(b.id),now)
    return left===right ? deadline(a)-deadline(b) : left-right
  }
  const jobs=uniqueOpenings(user?boards.flatMap(b=>b.jobs.filter(j=>!j.closed)):samples)
    .map(job=>applications.get(job.id)?.job??job)
    .sort(byTimeLeft)
  const matched=new Set(jobs.filter(j=>workspace.watches.some(w=>matches(w,j))).map(j=>j.id))
  const watches=workspace.watches.filter(w=>w.active)
  const openingIds=new Set(jobs.map(job=>job.id))
  const searchJobs=[...jobs,...tracked.map(a=>a.job).filter(j=>!openingIds.has(j.id))]
  const dueJobs=searchJobs.filter(job=>openingPriority(job,applications.get(job.id),now)<=now+12*3600000).sort(byTimeLeft)
  const directReminders=dueJobs.filter(job=>applications.has(job.id)&&directReminderDue(job,applications.get(job.id),now))
  const visibleJobs=(dueOnly?dueJobs:jobs).filter(j=>(!track||j.track===track)&&(!companyFilter||j.company===companyFilter)&&(!pay||matches({id:'filter',company:'',role:'',location:'',track:'',pay,active:true},j))&&(!watchOnly||matched.has(j.id))&&[j.title,j.company,j.location].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const feedProblem=Boolean(user&&(feed==='Sync delayed'||feed==='Some feeds delayed'))
  const feedEmpty=user&&feed==='Syncing…'?'Loading employer feeds…'
    : feedProblem?'Could not load all employer feeds. Refresh feeds to try again.'
    : 'No qualifying openings are available in the latest feeds.'
  const openingEmpty=user&&feed==='Syncing…'?feedEmpty
    : dueOnly&&!dueJobs.length&&!feedProblem?'No unsubmitted openings are due within 12 hours.'
    : !(dueOnly?dueJobs:jobs).length?feedEmpty
    : 'No openings match these filters. Try clearing a filter.'
  const visibleApps=tracked.filter(a=>!stage||a.stage===stage)
  const linkedJob=ready&&linkedJobId ? searchJobs.find(job=>job.id===linkedJobId) : undefined
  const panel:Panel|null=selectedPanel??(linkedJob?{kind:'job',job:linkedJob}:null)
  function openJob(job:Job,section?:DetailSection) {
    const url=new URL(location.href);url.searchParams.set('job',job.id);history.replaceState(null,'',url);setPanel({kind:'job',job,section})
  }
  const update:Update=async(fn,message)=>{
    if(!ready||writing.current){notify('Wait for the workspace to finish loading or saving.');return false}
    const before=current.current
    writing.current=true
    try {
      let next=fn(before)
      if(user){
        const put=(data:Workspace)=>fetch('/api/workspace',{
          method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:revision.current,data}),
        })
        let response=await put(next)
        if(response.status===409){
          const latestResponse=await fetch('/api/workspace',{cache:'no-store'})
          const latest=latestResponse.ok ? await latestResponse.json() : null
          if(latest?.user!==user||!latest.data||!Number.isInteger(latest.revision)){
            throw new Error('Could not refresh your workspace. Try again.')
          }
          current.current=latest.data
          revision.current=latest.revision
          setWorkspace(latest.data)
          const merged=mergeAddedApplications(before,latest.data,next)
          if(!merged)throw new Error('Your workspace changed. Review the latest values before saving again.')
          next=merged
          response=await put(next)
        }
        const result=await response.json()
        if(!response.ok)throw new Error(result.error||'Could not save changes.')
        revision.current=result.revision
      } else localStorage.setItem(demoKey,JSON.stringify({workspace:next,jobs:samples}))
      current.current=next;setWorkspace(next);setActivity(items=>[message,...items].slice(0,20));notify(message);return true
    } catch(error){notify(error instanceof Error?error.message:'Could not save changes.');return false}
    finally{writing.current=false}
  }
  async function saveWatch(watch:Watch) {
    const ok=await update(s=>({...s,watches:s.watches.some(w=>w.id===watch.id)?s.watches.map(w=>w.id===watch.id?watch:w):[watch,...s.watches]}),'Watch saved.')
    if(ok)close();return ok
  }
  async function saveContact(contact:Contact) {
    const ok=await update(s=>({...s,contacts:s.contacts.some(c=>c.id===contact.id)?s.contacts.map(c=>c.id===contact.id?contact:c):[contact,...s.contacts]}),'Contact saved.')
    if(ok)close();return ok
  }
  function saveCollegeMatch(contactId:string,selection:CollegeMatch) {
    return update(state=>({...state,contacts:state.contacts.map(contact=>contact.id===contactId?{...contact,collegeMatch:selection}:contact)}),'College match saved.')
  }
  async function importCsv(file?:File) {
    if(!file)return
    setImportError('')
    try {
      if(file.size>4_000_000)throw new Error('Choose a CSV smaller than 4 MB.')
      const contacts=parseConnections(await file.text())
      if(!contacts.length)throw new Error('The CSV has no contacts with both a name and an employer. Choose a LinkedIn Connections.csv export with contact rows.')
      if(contacts.length>20000)throw new Error('This CSV has more than 20,000 contacts. Import a smaller export.')
      const saved=await update(s=>{
        const prior=new Map(s.contacts.map(c=>[c.id,c]))
        const imported=contacts.map(c=>{
          const old=prior.get(c.id)
          if(!old)return c
          const sameEmployer=normalizeCompany(old.company)===normalizeCompany(c.company)
          return {...c,college:old.college,collegeMatch:old.collegeMatch,start:sameEmployer?old.start:'',checked:sameEmployer?old.checked:''}
        })
        const ids=new Set(imported.map(c=>c.id))
        return {...s,contacts:[...s.contacts.filter(c=>!c.fromImport&&!ids.has(c.id)),...imported],snapshot:new Date().toISOString()}
      },'Imported '+contacts.length+' connections. Mark the college match for each contact.')
      if(!saved)setImportError('Could not save the imported contacts. Try importing the CSV again.')
    }catch(error){setImportError(error instanceof Error?error.message:'Could not read the CSV. Try importing again.')}
  }
  async function auth(action:'google'|'signout') {
    setBusy(true);setAuthMessage('')
    try{
      const response=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action==='google'?{provider:'google',next:location.pathname+location.search}:{signout:true})})
      const result=await response.json()
      if(!response.ok)throw new Error(result.error)
      if(action==='signout'){history.replaceState(null,'','/');location.reload();return}
      if(typeof result.url!=='string')throw new Error('Could not start Google sign-in.')
      location.assign(result.url)
    }catch(error){setAuthMessage(error instanceof Error&&error.message?error.message:'Could not reach email sign-in.')}
    finally{setBusy(false)}
  }
  const company=panel?.kind==='company'?companies.find(c=>c.name===panel.name):undefined
  const board=company&&boards.find(b=>b.company===company.name)
  const stripe=boards.find(b=>b.company==='Stripe')
  const job=panel?.kind==='job'?reconcileJob(panel.job,boards):undefined
  const contacts=workspace.contacts.filter(c=>[c.name,c.company,c.college].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const employers=companies.filter(c=>(c.name+' '+c.industry).toLowerCase().includes(query.trim().toLowerCase()))
  const table=(list:Job[],empty:string)=><JobTable jobs={list} applications={applications} now={now} openJob={openJob} empty={empty}/>
  return <div className="shell">
    <a className="skip" href="#main">Skip to content</a>
    {mobile&&<button className="scrim" aria-label="Close navigation" onClick={()=>setMobile(false)}/>}
    <aside className={'sidebar '+(mobile?'is-open':'')}>
      <Link className="brand" href="/" onClick={e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();go('overview')}}><span className="brand-mark"><Radar size={24} strokeWidth={2.4}/></span><span>First<span>48</span></span></Link>
      <div className="workspace-chip"><span className="workspace-icon"><BriefcaseBusiness size={17}/></span><span><strong>First48</strong><small>Personal workspace</small></span></div>
      <p className="nav-label">WORKSPACE</p>
      <nav aria-label="Workspace">{nav.map(([id,name,Icon])=><a key={id} href={id==='overview'?'/':'/?tab='+id} onClick={e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();go(id)}} aria-current={(view===id||(id==='companies'&&managingCompanies))?'page':undefined}><Icon size={18} strokeWidth={1.8}/><span>{name}</span>{id==='companies'&&watches.length>0&&<small>{watches.length}</small>}</a>)}</nav>
      <div className="sidebar-bottom"><button className="sidebar-help" onClick={()=>setPanel({kind:'help'})}><CircleHelp size={18}/>Help & access</button><button className="account" onClick={()=>user?go('settings'):setPanel({kind:'auth'})}><span className="avatar">{(workspace.profile.name||user||'G').charAt(0).toUpperCase()}</span><span><strong>{workspace.profile.name||(user?user.split('@')[0]:'Guest')}</strong><small>{user?'Signed in':'Sample workspace'}</small></span><ChevronDown size={14}/></button></div>
    </aside>
    <div className="body">
      <header className="topbar"><div className="breadcrumb"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={()=>setMobile(true)}><Menu size={22}/></button><span>Workspace</span><ChevronRight size={13}/><strong>{label}</strong></div><div className="top-actions"><button className="search-button" aria-label="Search workspace" onClick={()=>setPanel({kind:'search'})}><Search size={17}/><span>Search anything…</span><kbd>Ctrl K</kbd></button><button className="icon-button notification-button" aria-label="Activity" onClick={()=>setPanel({kind:'activity'})}><Bell size={19}/>{activity.length>0&&<i/>}</button><ThemeToggle/>{!user&&<button className="button top-signin" onClick={()=>setPanel({kind:'auth'})}><LogIn size={16}/>Sign in</button>}</div></header>
      <main id="main" tabIndex={-1} className="main">
        <div className="page-intro"><div><h1>{label}</h1><p>{intros[view]}</p></div>
          {(view==='overview'||managingCompanies)&&<button className="button primary" onClick={()=>setPanel({kind:'watch'})}><Plus size={18}/>New watch</button>}
          {view==='openings'&&<button className="button" onClick={()=>{setFeed('Syncing…');void refresh()}} disabled={feed==='Syncing…'}><Activity size={17}/>{feed==='Syncing…'?'Syncing…':'Refresh feeds'}</button>}
          {view==='applications'&&<button className="button primary" onClick={()=>setPanel({kind:'manual'})}><Plus size={18}/>Track a role</button>}
          {view==='referrals'&&<div className="actions"><input ref={upload} hidden type="file" accept=".csv,text/csv" aria-label="LinkedIn connections CSV" onChange={e=>{void importCsv(e.target.files?.[0]);e.currentTarget.value=''}}/><button className="button" onClick={()=>upload.current?.click()}><Upload size={16}/>Import CSV</button><button className="button primary" onClick={()=>setPanel({kind:'contact'})}><Plus size={17}/>Add contact</button></div>}
        </div>

        {directReminders.length>0&&<aside className="scope-card" aria-label="Direct application reminders">
          <span className="tile-icon orange"><CalendarClock size={20} aria-hidden="true"/></span>
          <div className="grow" aria-live="polite"><strong>Hour 36 reminder</strong><p>{directReminders.length===1
            ? 'Apply directly for '+directReminders[0].title+' at '+directReminders[0].company+'.'
            : directReminders.length+' tracked openings are ready for direct application.'}</p></div>
          <button className="button compact" onClick={()=>directReminders.length===1?openJob(directReminders[0],'application'):go('openings',true)}>
            {directReminders.length===1?'Review application':'Review due openings'}
          </button>
        </aside>}
        {view==='overview'&&<>
          <section className="hero" aria-labelledby="hero-title">
            <div className="hero-copy"><h2 id="hero-title">Make the first 48 hours count.</h2><p>Find fresh engineering roles, reach the right people, and get your application in early.</p><button className="button hero-button" onClick={()=>go('openings')}>Explore openings <ArrowRight size={16}/></button></div>
            <div className="hero-art" aria-hidden="true"><div className="orbit one"/><div className="orbit two"/><div className="orbit three"/><div className="orbit four"/><div className="orbit-axis"/><div className="orbit-axis second"/><span className="signal a"/><span className="signal b"/><span className="signal c"/><span className="signal d"/><div className="clock-face"><Clock3 size={16}/><strong>48<span>h</span></strong><small>APPLICATION TARGET</small></div></div>
          </section>
          <div className="metrics">{([
            ['Matching openings',matched.size,Compass,'purple','Across active watches',()=>{go('openings');setWatchOnly(true)}],
            ['Active watches',watches.length,Bell,'blue','Role alerts configured',()=>go('watches')],
            ['Due within 12 hours',dueJobs.length,CalendarClock,'orange','Openings awaiting submission',()=>go('openings',true)],
            ['Applications sent',tracked.filter(a=>a.submitted).length,BriefcaseBusiness,'mint','Confirmed submissions',()=>go('applications')],
          ] as const).map(([name,value,Icon,tone,caption,click])=><button className="metric" key={name} onClick={click}><span className={'tile-icon '+tone}><Icon size={19}/></span><ArrowUpRight size={16} className="metric-arrow"/><span className="metric-label">{name}</span><strong>{value}</strong><small>{caption}</small></button>)}</div>
          <section className="scope-card" aria-label="Stripe Greenhouse feed">
            <span className="tile-icon purple"><Activity size={20} aria-hidden="true"/></span>
            <div className="grow"><strong>Stripe Greenhouse feed</strong><StripeCheck board={stripe} feed={feed}/></div>
            <button className="button compact" onClick={()=>setPanel({kind:'company',name:'Stripe'})}>View Stripe</button>
          </section>
          <div className="overview-grid">
            <section className="card"><div className="card-head"><div><h2>Openings by time left</h2><p>{user?'Eligible roles from supported employer feeds':'Sample roles for exploring the workflow'}</p></div><button className="button compact" onClick={()=>go('openings')}>View all <ArrowRight size={15}/></button></div>{table(jobs.slice(0,5),feedEmpty)}</section>
            <section className="card"><div className="card-head"><div><h2>Watched companies</h2><p>Your active company watches</p></div><button className="icon-button" aria-label="Add watch" onClick={()=>setPanel({kind:'watch'})}><Plus size={20}/></button></div>
            {watches.length?<div className="watched-list">{[...new Set(watches.map(w=>w.company))].slice(0,5).map(name=>{const count=jobs.filter(j=>watches.some(w=>w.company===name&&matches(w,j))).length;return <button key={name} onClick={()=>name?setPanel({kind:'company',name}):(go('openings'),setWatchOnly(true))}><CompanyMark name={name||'All'}/><span><strong>{name||'All companies'}</strong><small>{count} matching {count===1?'opening':'openings'}</small></span><ChevronRight size={16}/></button>})}</div>:<div className="empty"><Bell size={23}/><p>Create a watch to track a company.</p></div>}
            <button className="card-link" onClick={()=>go('watches')}>Manage watches <ArrowRight size={15}/></button></section>
          </div>
        </>}
        {view==='openings'&&<section className="card"><div className="filters">
          <SearchBox value={query} setValue={setQuery} label="Filter openings" placeholder="Search roles, companies, or locations…"/>
          <select aria-label="Company" value={companyFilter} onChange={e=>setCompanyFilter(e.target.value)}><option value="">All companies</option>{companies.map(c=><option key={c.name}>{c.name}</option>)}</select>
          <select aria-label="Hiring track" value={track} onChange={e=>setTrack(e.target.value)}><option value="">Any track</option><option>Direct FTE</option><option>Intern + PPO</option></select>
          <select aria-label="Pay band" value={pay} onChange={e=>setPay(e.target.value)}><option value="">Any pay</option><option value="25">₹25 LPA+</option><option value="20">₹20–&lt;25 LPA</option></select>
          <label className="check"><input type="checkbox" checked={watchOnly} onChange={e=>setWatchOnly(e.target.checked)}/>Watch matches</label>
          <label className="check"><input type="checkbox" checked={dueOnly} onChange={e=>{
            setDueOnly(e.target.checked)
            const url=new URL(location.href)
            if(e.target.checked)url.searchParams.set('due','1')
            else url.searchParams.delete('due')
            history.replaceState(null,'',url)
          }}/>Due within 12 hours</label>
          </div><div className="results-line">{visibleJobs.length} {visibleJobs.length===1?'opening':'openings'} · {user?feed:'Sample workspace'}</div>{table(visibleJobs,openingEmpty)}</section>}
        {managingCompanies&&<nav className="directory-tabs" aria-label="Companies and watches">
          <Link href="/?tab=companies" aria-current={view==='companies'?'page':undefined} onClick={event=>{if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();go('companies')}}>Companies</Link>
          <Link href="/?tab=watches" aria-current={view==='watches'?'page':undefined} onClick={event=>{if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();go('watches')}}>Watches</Link>
        </nav>}
        {view==='companies'&&<><div className="filters company-filters"><SearchBox value={query} setValue={setQuery} label="Find companies" placeholder="Find a company…"/></div><div className="company-grid">
          {employers.map(c=>{const source=boards.find(b=>b.company===c.name);return <button className="company-card" key={c.name} onClick={()=>setPanel({kind:'company',name:c.name})}><CompanyMark name={c.name}/><ArrowUpRight className="metric-arrow" size={17}/><h2>{c.name}</h2><p>{c.industry}</p><span className={'badge '+(!c.board?'quiet':source?.delayed?'amber':'green')}>{!c.board?'Careers link only':source?.delayed?'Sync delayed':source?.synced?'Feed synced':'Feed pending'}</span></button>})}
          {!employers.length&&<div className="empty"><Search size={22}/><p>No companies found.</p></div>}
        </div></>}
        {view==='watches'&&<section className="card list-card">{workspace.watches.length?workspace.watches.map(w=><article className="list-row" key={w.id}><CompanyMark name={w.company||'All'}/><div className="grow"><h2>{w.company||'All companies'}</h2><p>{[w.role||'Any role',w.location,w.track,w.pay==='25'?'₹25 LPA+':w.pay==='20'?'₹20–<25 LPA':''].filter(Boolean).join(' · ')}</p></div><span className={'badge '+(w.active?'green':'quiet')}>{w.active?'Active':'Paused'}</span><div className="actions"><button className="button compact" onClick={()=>setPanel({kind:'watch',watch:w})}>Edit</button><button className="button compact" onClick={()=>void update(s=>({...s,watches:s.watches.map(i=>i.id===w.id?{...i,active:!i.active}:i)}),w.active?'Watch paused.':'Watch resumed.')}>{w.active?'Pause':'Resume'}</button><button className="button compact" onClick={()=>setPanel({kind:'delete',target:'watch',id:w.id})}>Delete</button></div></article>):<div className="empty"><BellPlus size={25}/><p>You have no watches yet.</p><button className="button primary" onClick={()=>setPanel({kind:'watch'})}>Create a watch</button></div>}</section>}
        {view==='referrals'&&<><div className="scope-card"><span className="tile-icon purple"><Users size={20}/></span><div className="grow"><strong>LinkedIn connections</strong><p>{workspace.snapshot?'Snapshot imported '+new Date(workspace.snapshot).toLocaleDateString()+'.':'Upload Connections.csv from your LinkedIn export.'} College selections are saved across openings. Employment dates help rank outreach drafts.</p></div>{workspace.snapshot&&<button className="button compact" onClick={()=>setPanel({kind:'delete',target:'import'})}>Remove import</button>}</div>
          {importError&&<p className="scope-card error" role="alert">{importError}</p>}
          <section className="card list-card"><div className="filters"><SearchBox value={query} setValue={setQuery} label="Find contacts" placeholder="Search contacts…"/></div>
          {contacts.slice(0,100).map(c=><article className="list-row" key={c.id}><CompanyMark name={c.company}/><div className="grow"><h2>{c.name}</h2><p>{[c.company,c.title,c.college].filter(Boolean).join(' · ')}</p></div><CollegeMatchSelect contact={c} college={workspace.profile.college} save={selection=>void saveCollegeMatch(c.id,selection)}/><div className="actions"><button className="button compact" onClick={()=>setPanel({kind:'contact',contact:c})}>Edit</button><button className="button compact" onClick={()=>setPanel({kind:'delete',target:'contact',id:c.id})}>Delete</button></div></article>)}
          {!contacts.length&&<div className="empty"><Users size={24}/><p>{workspace.contacts.length?'No matching contacts.':'No contacts added yet.'}</p></div>}
          {contacts.length>100&&<p className="results-line">Showing 100 contacts. Refine your search to find more.</p>}</section></>}
        {view==='applications'&&<section className="card list-card"><div className="filters"><label>Stage <select value={stage} onChange={e=>setStage(e.target.value)}><option value="">All stages</option>{['Tracking','Applied','Interview','Offer','Rejected','Withdrawn'].map(s=><option key={s}>{s}</option>)}</select></label></div>
          {[...new Set(visibleApps.map(a=>a.job.company))].map(name=><section className="application-group" key={name}><h2>{name}</h2>{visibleApps.filter(a=>a.job.company===name).map(a=><button className="list-row application-row" key={a.job.id} onClick={()=>openJob(a.job)}><CompanyMark name={name}/><span className="grow"><strong>{a.job.title}</strong><small>{a.submitted?'Submitted '+new Date(a.submitted).toLocaleDateString()+(a.stage!=='Applied'?' · '+a.stage:''):openingNextStep(a.job,a,now).referral}</small></span><span className={'badge '+(a.submitted?'green':'lavender')}>{a.submitted?"Applied":a.stage}</span>{!a.submitted&&<Clock job={a.job} now={now}/>}<ChevronRight size={17}/></button>)}</section>)}
          {!visibleApps.length&&<div className="empty"><BriefcaseBusiness size={25}/><p>{tracked.length?'No applications in this stage.':'Track an opening to start an application.'}</p></div>}</section>}
        {view==='settings'&&<div className="settings-grid"><section className="card settings-card"><h2>Applicant profile</h2><form key={(user||'sample')+ready} className="form" onSubmit={e=>{
          e.preventDefault();const data=new FormData(e.currentTarget)
          void update(s=>({...s,profile:{name:field(data,'name'),college:field(data,'college'),experience:field(data,'experience'),wait:s.profile.wait,alerts:data.has('alerts')}}),'Settings saved.')
        }}><label>Name<input name="name" defaultValue={workspace.profile.name} autoComplete="name" maxLength={150}/></label><label>College<input name="college" defaultValue={workspace.profile.college} maxLength={150}/></label><label>One project for referral drafts<textarea name="experience" defaultValue={workspace.profile.experience} maxLength={500}/></label><label className="check"><input name="alerts" type="checkbox" defaultChecked={workspace.profile.alerts}/>Email opening, referral, and deadline alerts</label><button className="button primary">Save settings</button></form></section><section className="card settings-card"><h2>Account</h2><p>{user||'You’re using the sample workspace. Progress is saved in this browser.'}</p><button className="button" disabled={busy} onClick={()=>user?void auth('signout'):setPanel({kind:'auth'})}>{user?<LogOut size={17}/>:<LogIn size={17}/>} {user?'Sign out':'Sign in with Google'}</button>{authMessage&&<p role="status">{authMessage}</p>}<ThemeSelect/></section></div>}
        <footer className="footer"><span>First48</span><span className="footer-status"><i/>{user?feed:'Sample workspace · Sign in for live roles'}</span></footer>
      </main>
    </div>

    {panel?.kind==='watch'&&<Modal title={panel.watch?'Edit watch':'Create a watch'} close={close}><WatchForm existing={panel.watch} company={panel.company} save={saveWatch}/></Modal>}
    {panel?.kind==='contact'&&<Modal title={panel.contact?'Verify contact':'Add a contact'} close={close}><ContactForm existing={panel.contact} save={saveContact}/></Modal>}
    {panel?.kind==='job'&&job&&<Modal title={job.title} close={close} wide><JobDetail key={job.id} job={job} application={applications.get(job.id)} initialSection={panel.section} workspace={workspace} now={now} update={update} notify={notify} feedDelayed={!job.sample&&Boolean(boards.find(b=>b.company===job.company)?.delayed)}/></Modal>}
    {panel?.kind==='company'&&company&&<Modal title={company.name} close={close} wide><div className="detail"><div className="detail-intro"><CompanyMark name={company.name}/><span>{company.industry}</span></div>{company.board==='stripe'?<StripeCheck board={board} feed={feed}/>:<p className="muted">{company.board?board?.delayed?'Sync delayed. The latest available results are shown.':board?.synced?'Last synced '+new Date(board.synced).toLocaleString():'Awaiting first feed sync.':'Careers link only. You can track roles from the employer’s site.'}</p>}<div className="actions"><External url={company.url}>Careers website</External><button className="button primary" onClick={()=>setPanel({kind:'watch',company:company.name})}><BellPlus size={17}/>Watch company</button></div>{table(jobs.filter(j=>j.company===company.name),company.board?'No qualifying roles in this workspace.':'Browse the employer careers site for current openings.')}</div></Modal>}
    {panel?.kind==='manual'&&<Modal title="Track an employer posting" close={close}><JobForm save={async j=>{const ok=await update(s=>s.applications.some(a=>a.job.id===j.id||a.job.url===j.url)?s:{...s,applications:[{job:j,tracked:j.seen,stage:'Tracking'},...s.applications]},'Posting is in your tracker.');if(ok)close();return ok}}/></Modal>}
    {panel?.kind==='delete'&&<Modal title={panel.target==='import'?'Remove LinkedIn import?':'Delete this '+panel.target+'?'} close={close}><p className="muted">This removes {panel.target==='import'?'the imported contacts':'the selected '+panel.target} from your workspace.</p><div className="actions"><button className="button" onClick={close}>Cancel</button><button className="button danger" onClick={async()=>{const ok=await update(s=>panel.target==='watch'?{...s,watches:s.watches.filter(w=>w.id!==panel.id)}:panel.target==='contact'?{...s,contacts:s.contacts.filter(c=>c.id!==panel.id)}:{...s,contacts:s.contacts.filter(c=>!c.fromImport),snapshot:undefined},'Removed from your workspace.');if(ok)close()}}>Remove</button></div></Modal>}
    {panel?.kind==='auth'&&<Modal title="Sign in to First48" close={close}>
      <p className="muted">Continue with Google to save your private workspace and browse live openings.</p>
      <div className="form"><button className="button primary" disabled={busy||!configured} onClick={()=>void auth('google')}><LogIn size={17}/>{busy?'Connecting…':'Continue with Google'}</button>
        {!configured&&<p className="callout">Google sign-in requires Supabase configuration.</p>}
        {authMessage&&<p role="status" className="callout">{authMessage}</p>}
      </div>
    </Modal>}
    {panel?.kind==='activity'&&<Modal title="Recent activity" close={close}>{activity.length?<ul className="activity-list">{activity.map((message,index)=><li key={index}><Activity size={17}/>{message}</li>)}</ul>:<div className="empty"><Bell size={24}/><p>Changes in this session will appear here.</p></div>}</Modal>}
    {panel?.kind==='help'&&<Modal title="Help & access" close={close}><div className="detail"><p>Watches match supported employer feeds. Companies marked “Careers link only” support manually tracked postings.</p><p>Import your LinkedIn connections, mark college matches, and copy the prepared outreach drafts into LinkedIn. Open the official posting or an employer referral invite to submit.</p><External url="https://www.linkedin.com/help/linkedin/answer/a566336">Export LinkedIn connections</External></div></Modal>}
    {panel?.kind==='search'&&<Modal title="Search workspace" close={close}><SearchPanel jobs={searchJobs} openJob={openJob} openCompany={name=>setPanel({kind:'company',name})}/></Modal>}
    <div role="status" aria-live="polite" className={toast?'toast':'sr-only'}>{toast&&<><span>{toast}</span><button className="icon-button" aria-label="Dismiss message" onClick={()=>setToast('')}><X size={17}/></button></>}</div>
  </div>
}

function reconcileJob(job:Job,boards:Board[]) {
  const updated=boards.find(b=>b.company===job.company)?.jobs.find(j=>j.id===job.id)
  return updated?{...updated,seen:job.seen,published:job.published??updated.published}:job
}

function StripeCheck({board,feed}:{board?:Board;feed:string}) {
  const checked=board?.checked??null
  const issue=feed==='Sync delayed'?'status-unavailable':board?.issue
  const status=issue==='check-failed'?'Last scheduled check failed.'
    : issue==='overdue'?'Scheduled check is overdue.'
    : issue==='status-unavailable'?'Could not load scheduled feed status.'
    : checked?'Scheduled check succeeded.'
    : feed==='Syncing…'?'Loading scheduled feed status…':'Awaiting the first scheduled check.'
  return <div className="muted" aria-live="polite">
    <p>Last checked {checked?<time dateTime={checked}>{new Date(checked).toLocaleString()}</time>:<span>· No recorded time</span>}</p>
    <p>{status}{issue&&board?.synced?' Showing the last successful snapshot.':''}</p>
  </div>
}

function SearchBox({value,setValue,label,placeholder}:{value:string;setValue:(v:string)=>void;label:string;placeholder:string}) {
  return <label className="search-input"><Search size={17}/><input type="search" aria-label={label} value={value} onChange={e=>setValue(e.target.value)} placeholder={placeholder}/></label>
}

function SearchPanel({jobs,openJob,openCompany}:{jobs:Job[];openJob:(j:Job)=>void;openCompany:(n:string)=>void}) {
  const [value,setValue]=useState('')
  const term=value.trim().toLowerCase()
  const hits=jobs.filter(j=>[j.company,j.title,j.location].join(' ').toLowerCase().includes(term)).slice(0,6)
  const employers=companies.filter(c=>c.name.toLowerCase().includes(term)).slice(0,5)
  return <div className="form"><SearchBox value={value} setValue={setValue} label="Search jobs and companies" placeholder="Search jobs and companies…"/><div className="search-results">{hits.map(j=><button key={j.id} className="list-row" onClick={()=>openJob(j)}><CompanyMark name={j.company}/><span className="grow"><strong>{j.title}</strong><small>{j.company}</small></span><ChevronRight size={16}/></button>)}{employers.map(c=><button key={c.name} className="list-row" onClick={()=>openCompany(c.name)}><CompanyMark name={c.name}/><strong className="grow">{c.name}</strong><ChevronRight size={15}/></button>)}{!hits.length&&!employers.length&&<p className="muted">No results found.</p>}</div></div>
}

function JobTable({jobs,applications,now,openJob,empty}:{
  jobs:Job[];applications:Map<string,Workspace['applications'][number]>;now:number;
  openJob:(job:Job,section?:DetailSection)=>void;empty:string
}) {
  if(!jobs.length)return <div className="empty"><Compass size={25}/><p>{empty}</p></div>
  return <div className="job-table">
    <div className="table-label" aria-hidden="true"><span>Role</span><span>Time left</span><span>Referral</span><span>Next action</span></div>
    <ul className="job-list" role="list" aria-label="Openings by time left">
      {jobs.map(job=>{
        const application=applications.get(job.id)
        const next=openingNextStep(job,application,now)
        return <li className="job-row" key={job.id}>
          <div className="role-cell"><CompanyMark name={job.company}/><div><strong>{job.title}</strong><small>{job.company} · {job.location}</small><span className={'badge role-track '+(job.track==='Intern + PPO'?'green':'quiet')}>{job.track}</span></div></div>
          <div>{application?.submitted?<span className="badge green">Applied</span>:<Clock job={job} now={now}/>}</div>
          <div className="job-referral"><span className="sr-only">Referral: </span><span>{next.referral}</span></div>
          <button className="button compact job-action" aria-label={next.action+' for '+job.title+' '+job.company} onClick={()=>openJob(job,next.section)}>{next.action}</button>
        </li>
      })}
    </ul>
  </div>
}
