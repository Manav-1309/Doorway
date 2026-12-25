import assert from 'node:assert/strict'
import { test } from 'node:test'
import { demo, type Application, type Contact } from '../lib/domain.ts'
import { batchWait, directReminderDue, employerMatches, firstAccepted, nextOutreachBatch } from '../lib/referrals.ts'

const now = Date.parse('2026-12-25T12:00:00Z')
const [job] = demo(now).jobs
const app: Application = {job,stage:'Tracking',tracked:job.seen}
function employee(name:string, collegeMatch:Contact['collegeMatch'], start=''): Contact {
  return {id:name,name,company:'Stripe, Inc.',title:'Engineer',url:'',college:'',start,checked:'',collegeMatch}
}

test('alumni with short or unknown tenure remain eligible and rank after longer tenure',()=>{
  const alumni = [employee('Asha','same'),employee('Bela','same','2026-11-01'),employee('Charu','same','2022-01-01')]
  const matches = employerMatches([...alumni,employee('Dina','unknown')],job,'NSUT',now)
  assert.deepEqual(matches.alumni.map(contact=>contact.name),['Charu','Bela','Asha'])
  assert.equal(matches.unverified.length,1)
})

test('unverified matches keep the zero-alumni fallback pending',()=>{
  const colleague = employee('Bela','other')
  assert.deepEqual(nextOutreachBatch(app,[employee('Asha','unknown'),colleague],'NSUT',now).candidates,[])
  assert.deepEqual(nextOutreachBatch(app,[employee('Asha','other'),colleague],'NSUT',now).candidates.map(contact=>contact.name),['Asha','Bela'])
})

test('batches are capped at five and become available 12 hours after the last mark sent',()=>{
  const contacts = Array.from({length:8},(_,i)=>employee('Alum '+i,'same'))
  assert.deepEqual(nextOutreachBatch(app,contacts,'NSUT',now).candidates.map(contact=>contact.id),contacts.slice(0,5).map(contact=>contact.id))
  const outreach = contacts.slice(0,5).map((contact,index)=>({
    contact, batch:1, sent:new Date(now+(index===4?60000:0)).toISOString(), reply:index===0?'Declined':undefined,
  }))
  const current = {...app,outreach}
  assert.deepEqual(nextOutreachBatch(current,contacts,'NSUT',now+batchWait).candidates,[])
  assert.equal(nextOutreachBatch(current,contacts,'NSUT',now+batchWait+59999).batch,1)
  const next = nextOutreachBatch(current,contacts,'NSUT',now+batchWait+60000)
  assert.equal(next.batch,2)
  assert.deepEqual(next.candidates.map(contact=>contact.id),contacts.slice(5).map(contact=>contact.id))
  outreach[0].reply='Yes'
  assert.deepEqual(nextOutreachBatch(current,contacts,'NSUT',now+batchWait+60000).candidates,[])
  assert.equal(firstAccepted(outreach)?.contact.id,contacts[0].id)
})

test('the first yes stays the chosen referral after later replies or reopening the workspace',()=>{
  const first = {contact:employee('Asha','same'),sent:job.seen,reply:'Yes',replyAt:new Date(now).toISOString(),batch:1}
  const later = {contact:employee('Bela','same'),sent:job.seen,reply:'Yes',replyAt:new Date(now+60000).toISOString(),batch:1}
  const reopened = JSON.parse(JSON.stringify({...app,outreach:[later,first]})) as Application
  assert.equal(firstAccepted(reopened.outreach!)?.contact.id,first.contact.id)
  const batch = nextOutreachBatch(reopened,[employee('Charu','same')],'NSUT',now+batchWait)
  assert.equal(batch.stopped,true)
  assert.deepEqual(batch.candidates,[])
})

test('the hour-36 reminder follows publication or first-seen time and stops after acceptance, submission, or closure',()=>{
  const published = Date.parse(job.published!)
  const due = published+36*3600000
  const contact = employee('Asha','same')
  assert.equal(directReminderDue(job,app,due-1),false)
  assert.equal(directReminderDue(job,app,due),true)
  assert.equal(directReminderDue({...job,published:null},app,due),true)
  assert.equal(directReminderDue({...job,closes:new Date(due).toISOString()},app,due),false)
  assert.equal(directReminderDue(job,{...app,submitted:job.seen},due),false)
  assert.equal(directReminderDue(job,{...app,outreach:[{contact,sent:job.seen,reply:'Yes'}]},due),false)
})
