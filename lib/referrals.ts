import { deadline, normalizeCollege, normalizeCompany, type Application, type Attempt, type CollegeMatch, type Contact, type Job } from './domain.ts'

const hour = 3600000
export const batchWait = 12 * hour

export function collegeMatch(contact: Contact, college: string): CollegeMatch {
  if (contact.collegeMatch) return contact.collegeMatch
  if (!contact.college.trim() || !college.trim()) return 'unknown'
  return normalizeCollege(contact.college)===normalizeCollege(college) ? 'same' : 'other'
}

export function employerMatches(contacts: Contact[],job: Job, college: string, now: number) {
  const tenure = (contact: Contact) => {
    const start = Date.parse(contact.start)
    return Number.isFinite(start) && start<=now ? now-start : -1
  }
  const employer = normalizeCompany(job.company)
  const team = contacts.filter(contact=>normalizeCompany(contact.company)===employer)
    .sort((a,b)=>tenure(b)-tenure(a)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id))
  return {
    alumni:team.filter(contact=>collegeMatch(contact,college)==='same'),
    others:team.filter(contact=>collegeMatch(contact,college)==='other'),
    unverified:team.filter(contact=>collegeMatch(contact,college)==='unknown'),
  }
}

export function outreachAttempts(app: Application | undefined): Attempt[] {
  if (app?.outreach) return app.outreach
  return [app?.primary,app?.alternate].flatMap((item,index)=>item?[{...item,batch:index+1}]:[])
}

export function firstAccepted(attempts: Attempt[]) {
  return attempts.filter(item=>item.reply==='Yes')
    .sort((a,b)=>Date.parse(a.replyAt??a.sent)-Date.parse(b.replyAt??b.sent))[0]
}

export function nextOutreachBatch(app: Application, contacts: Contact[], college: string, now: number) {
  const attempts = outreachAttempts(app)
  const matches = employerMatches(contacts,app.job,college,now)
  const lastBatch = Math.max(0,...attempts.map(attempt=>attempt.batch??1))
  const lastAttempts = attempts.filter(attempt=>(attempt.batch??1)===lastBatch)
  const nextAt = lastAttempts.length ? Math.max(...lastAttempts.map(attempt=>Date.parse(attempt.sent)))+batchWait : null
  const newBatch = nextAt===null || now>=nextAt
  const batch = newBatch ? lastBatch+1 : lastBatch
  const sentInBatch = newBatch ? 0 : lastAttempts.length
  const alreadySent = new Set(attempts.map(attempt=>attempt.contact.id))
  const alumni = matches.alumni.filter(contact=>!alreadySent.has(contact.id))
  const others = matches.others.filter(contact=>!alreadySent.has(contact.id))
  const candidates = alumni.slice(0,Math.max(0,5-sentInBatch))
  if (candidates.length+sentInBatch<3 && (matches.alumni.length || !matches.unverified.length)) {
    candidates.push(...others.slice(0,3-sentInBatch-candidates.length))
  }
  const stopped = Boolean(app.submitted || app.direct || app.job.closed || deadline(app.job)<=now || firstAccepted(attempts))
  return {batch,nextAt,newBatch,attempts,matches,stopped,candidates:stopped?[]:candidates}
}

export function directReminderAt(job: Job) {
  return Date.parse(job.published??job.seen)+36*hour
}

export function directReminderDue(job: Job, app: Application | undefined, now: number) {
  return !job.closed && !app?.submitted && !firstAccepted(outreachAttempts(app))
    && now>=directReminderAt(job) && now<deadline(job)
}

export function thankYou(contact: Contact, job: Job, applicant: string) {
  const firstName = contact.name.trim().split(/\s+/)[0]
  return `Hi ${firstName}, thanks for taking the time to consider my request for the ${job.title} role at ${job.company}. I’ve arranged a referral and I appreciate your help!${applicant.trim()?' — '+applicant.trim():''}`
}
