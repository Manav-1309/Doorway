import { deadline, type Application, type Job } from '../lib/domain.ts'
import { batchWait, directReminderDue, firstAccepted, outreachAttempts } from '../lib/referrals.ts'

export type DetailSection = 'application' | 'referral'

export function openingPriority(job: Job, application: Application | undefined, now: number) {
  const target = deadline(job)
  return !application?.submitted && !job.closed && target > now ? target : Infinity
}

export function openingNextStep(job: Job, application: Application | undefined, now: number): {
  referral: string
  action: string
  section?: DetailSection
} {
  const attempts = outreachAttempts(application)
  const attempt = attempts.at(-1)
  const accepted = firstAccepted(attempts)
  const shared = attempts.some(item=>item.reply==='Contact shared')
  const referral = accepted ? 'Referral accepted'
    : shared ? 'Contact shared'
    : attempts.some(item=>!item.reply) ? 'Awaiting reply'
    : attempt?.reply==='Declined' ? 'Declined'
    : attempt?.reply==='Needs follow-up' ? 'Follow-up needed'
    : application?.direct ? 'Applying directly' : 'Not started'

  if (application?.submitted) {
    const submittedReferral = !attempt ? 'No referral' : referral==='Awaiting reply' ? 'Outreach ended' : referral
    return {referral:submittedReferral, action:'View application', section:'application'}
  }
  if (job.closed) return {referral,action:'View opening'}
  if (accepted) return {referral,action:'Review referral',section:'referral'}
  if (directReminderDue(job,application,now)) return {referral,action:'Apply directly',section:application?'application':undefined}
  if (!application) return {referral,action:'View opening'}
  if (application.direct || deadline(job)<=now) return {referral,action:'Review application',section:'application'}
  if (shared) return {referral,action:'Review referral',section:'referral'}
  if (attempt && Date.parse(attempt.sent)+batchWait<=now) return {referral,action:'Review next batch',section:'referral'}
  if (attempt?.reply==='Needs follow-up') return {referral,action:'Follow up',section:'referral'}
  if (attempt) return {referral,action:'Review outreach',section:'referral'}
  return {referral,action:'Review referrals',section:'referral'}
}
