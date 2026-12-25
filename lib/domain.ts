export const companies = [
  ['Stripe','S','Payments infrastructure','https://stripe.com/jobs','stripe','#6558e9'],
  ['Databricks','◈','Data & AI platform','https://www.databricks.com/company/careers','databricks','#ce503c'],
  ['Rubrik','◆','Cloud data security','https://www.rubrik.com/company/careers','rubrik','#147e87'],
  ['Google','G','Search, cloud & AI','https://www.google.com/about/careers/applications/','','#4285f4'],
  ['Microsoft','⊞','Enterprise software','https://careers.microsoft.com/','','#097a90'],
  ['Amazon','a','Commerce & cloud','https://www.amazon.jobs/','','#986517'],
  ['Apple','A','Consumer technology','https://jobs.apple.com/','','#26314c'],
  ['Uber','U','Mobility & delivery','https://www.uber.com/careers/','','#242530'],
  ['Sprinklr','S','Customer experience','https://www.sprinklr.com/careers/','','#5b39a4'],
  ['Salesforce','S','Enterprise CRM','https://careers.salesforce.com/','','#2e72b9'],
  ['Intuit','i','Financial software','https://www.intuit.com/careers/','','#275ac4'],
  ['Adobe','A','Creative software','https://careers.adobe.com/','','#d63342'],
  ['Atlassian','A','Team software','https://www.atlassian.com/company/careers','','#285bd2'],
  ['NVIDIA','N','Accelerated computing','https://www.nvidia.com/en-us/about-nvidia/careers/','','#577e14'],
  ['Razorpay','R','Payments','https://razorpay.com/jobs/','','#2455be'],
  ['Groww','G','Investing','https://groww.in/careers','','#20795e'],
  ['BrowserStack','B','Testing infrastructure','https://www.browserstack.com/careers','','#a45020'],
  ['Postman','P','API development','https://www.postman.com/company/careers/','','#c35431'],
  ['Meesho','M','E-commerce','https://www.meesho.io/jobs','','#9a3c88'],
  ['CRED','C','Financial technology','https://careers.cred.club/','','#252633'],
].map(([name, mark, industry, url, board, color]) => ({ name, mark, industry, url, board, color }))

export type Track = 'Direct FTE' | 'Intern + PPO'
export type Job = { id: string; company: string; title: string; location: string; track: Track; url: string; published: string | null; seen: string; closes?: string; closed?: boolean; pay?: number; payMax?: number; stipend?: string; evidence?: string; sample?: boolean }
export type Watch = { id: string; company: string; role: string; location: string; track: string; pay: string; active: boolean }
export type CollegeMatch = 'same' | 'other' | 'unknown'
export type Contact = { id: string; name: string; company: string; title: string; url: string; college: string; start: string; checked: string; fromImport?: boolean; collegeMatch?: CollegeMatch }
export type Attempt = { contact: Contact; sent: string; reply?: string; details?: string; replyAt?: string; invite?: string; batch?: number }
export type Application = { job: Job; stage: string; tracked: string; submitted?: string; primary?: Attempt; alternate?: Attempt; searchComplete?: boolean; direct?: boolean; outreach?: Attempt[] }
export type Profile = { name: string; college: string; experience: string; wait: number; alerts: boolean }
export type Workspace = { profile: Profile; watches: Watch[]; contacts: Contact[]; applications: Application[]; snapshot?: string }
export type Board = {
  company: string
  jobs: Job[]
  synced: string | null
  delayed?: boolean
  checked?: string | null
  issue?: 'check-failed' | 'overdue' | 'status-unavailable'
}

export const blank = (): Workspace => ({ profile: {name:'', college:'', experience:'', wait:24, alerts:true}, watches:[], contacts:[], applications:[] })
const hours = 3600000
export function deadline(job: Job) {
  const target = Date.parse(job.published ?? job.seen) + 48 * hours
  return job.closes ? Math.min(target, Date.parse(job.closes)) : target
}
export function uniqueOpenings(jobs: Job[]) {
  const byId = new Map<string, Job>()
  for (const job of jobs) {
    if (!byId.has(job.id)) byId.set(job.id,job)
  }
  return [...byId.values()]
}
export function payBand(job: Job) {
  if (job.pay === undefined) return 'undisclosed'
  if (job.pay >= 25) return '25'
  return job.pay >= 20 ? '20' : 'below'
}
export function matches(watch: Watch, job: Job) {
  return watch.active && !job.closed
    && (!watch.company || watch.company === job.company)
    && (!watch.track || watch.track === job.track)
    && (!watch.pay || watch.pay === payBand(job))
    && (!watch.role || job.title.toLowerCase().includes(watch.role.toLowerCase()))
    && (!watch.location || job.location.toLowerCase().includes(watch.location.toLowerCase()))
}
const fingerprint = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g,'')
export function normalizeCompany(value: string) {
  return fingerprint(value).replace(/(privatelimited|pvtltd|incorporated|inc|limited|ltd)$/,'')
}
export function normalizeCollege(value: string) {
  const key = fingerprint(value)
  return ['nsut','nsit','netajisubhasuniversityoftechnology','netajisubhasinstituteoftechnology'].includes(key) ? 'nsut' : key
}
export function contactGroup(contact: Contact, job: Job, college: string, now: number) {
  if (normalizeCompany(contact.company) !== normalizeCompany(job.company)) return 'unrelated'
  const start = Date.parse(contact.start)
  const checked = Date.parse(contact.checked)
  if (!contact.college || !college || !Number.isFinite(start) || !Number.isFinite(checked) || checked < start || checked > now) return 'unverified'
  const anniversary = new Date(start)
  anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1)
  if (checked < anniversary.getTime()) return 'short'
  return normalizeCollege(contact.college) === normalizeCollege(college) ? 'primary' : 'alternate'
}
export function alternateStatus(app: Application, wait: number, now: number) {
  if (app.submitted || app.alternate || app.direct || app.job.closed || deadline(app.job) <= now) return 'closed'
  if (app.primary?.reply === 'Declined') return 'ready'
  if (app.primary?.reply) return 'responded'
  if (!app.primary) return app.searchComplete ? 'ready' : 'searching'
  const due = Date.parse(app.primary.sent) + wait * hours
  if (due >= deadline(app.job)) return 'late'
  return due <= now ? 'check' : 'waiting'
}
export function safeUrl(value: string) {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : '' } catch { return '' }
}
export function draft(contact: Contact, job: Job, profile: Profile, alternate: boolean) {
  const college = profile.college.trim()
  const introduction = college ? alternate ? `I studied at ${college}. ` : `I’m a fellow ${college} alum. `
    : alternate ? '' : 'I’m a fellow alum. '
  const experience = profile.experience.trim()
  return `Hi ${contact.name.split(' ')[0]}, ${introduction}I’m applying for ${job.title} at ${job.company} (${job.url}).${experience ? ' ' + experience.replace(/[.!?]?$/, '.') : ''} Would you be comfortable referring me for this opening? I’d be happy to share my résumé. Thanks${profile.name ? ', ' + profile.name : ''}!`
}
export function parseConnections(csv: string) {
  const rows: string[][] = []
  csv = csv.replace(/^\uFEFF/,'')
  let row: string[] = [], field = '', quoted = false, closedQuote = false
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i]
    if (ch === '"') {
      if (quoted && csv[i + 1] === '"') { field += ch; i++ }
      else if (quoted) { quoted = false; closedQuote = true }
      else if (field || closedQuote) throw new Error('The CSV contains a malformed quoted field.')
      else quoted = true
    } else if (ch === ',' && !quoted) { row.push(field); field = ''; closedQuote = false }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && csv[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''; closedQuote = false
    } else if (closedQuote) {
      if (ch !== ' ' && ch !== '\t') throw new Error('The CSV contains a malformed quoted field.')
    } else field += ch
  }
  if (quoted) throw new Error('The CSV contains an incomplete quoted field.')
  if (row.length || field || closedQuote) rows.push([...row, field])
  const headers = rows.findIndex(r => r.map(fingerprint).includes('firstname') && r.map(fingerprint).includes('lastname'))
  if (headers < 0) throw new Error('Choose a LinkedIn Connections.csv file with First Name and Last Name columns.')
  const keys = rows[headers].map(fingerprint)
  if (!keys.includes('company')) throw new Error('The CSV needs a Company column.')
  const contacts = new Map<string, Contact>()
  for (const fields of rows.slice(headers + 1)) {
    const get = (key: string) => fields[keys.indexOf(key)]?.trim() ?? ''
    const company = get('company')
    const name = [get('firstname'), get('lastname')].filter(Boolean).join(' ')
    if (!name || !company) continue
    const url = safeUrl(get('url'))
    const id = url ? url.replace(/\/$/,'').toLowerCase() : [name, company, get('position')].map(fingerprint).join('|')
    contacts.set(id, { id, name, company, title:get('position'), url, college:'', start:'', checked:'', fromImport:true })
  }
  return [...contacts.values()]
}
export function demo(now: number): {workspace: Workspace; jobs: Job[]} {
  const ago = (n: number) => new Date(now - n * hours).toISOString()
  const jobs: Job[] = [
    { id:'sample-stripe', company:'Stripe', title:'Software Engineer, New Grad', location:'Bengaluru, India', track:'Direct FTE', url:companies[0].url, published:ago(6), seen:ago(6), pay:32, evidence:'Illustrative annual total compensation', sample:true },
    { id:'sample-databricks', company:'Databricks', title:'Software Engineer Intern', location:'Bengaluru, India', track:'Intern + PPO', url:companies[1].url, published:ago(18), seen:ago(18), evidence:'Illustrative conditional full-time conversion', sample:true },
    { id:'sample-rubrik', company:'Rubrik', title:'Software Engineer I', location:'Bengaluru, India', track:'Direct FTE', url:companies[2].url, published:ago(38), seen:ago(38), pay:24, evidence:'Illustrative annual total compensation', sample:true },
  ]
  const workspace = blank()
  workspace.profile = {...workspace.profile, name:'Manav', college:'NSUT'}
  workspace.watches = jobs.map(job => ({id:job.id,company:job.company,role:'Software Engineer',location:'',track:'',pay:'',active:true}))
  workspace.applications = [{job:{...jobs[2],id:'sample-applied',title:'Software Engineer, Platform',published:ago(95)},stage:'Applied',tracked:ago(95),submitted:ago(64)}]
  return {workspace,jobs}
}
