import {test} from 'node:test'
import assert from 'node:assert/strict'
import {alternateStatus,contactGroup,deadline,demo,matches,parseConnections,payBand,type Application,type Contact} from '../lib/domain.ts'
import {classify} from '../lib/feed.ts'

const now=Date.parse('2026-12-24T12:00:00Z')
const hour=3600000
const {jobs}=demo(now)
const job=jobs[0]
const person:Contact={id:'1',name:'Ananya Singh',company:'Stripe, Inc.',title:'Engineer',url:'',college:'NSIT',start:'2025-12-24',checked:'2026-12-24'}

test('posting clocks use first seen as fallback and honor an earlier employer closing time',()=>{
  assert.equal(deadline({...job,published:null}),now+42*hour)
  assert.equal(deadline({...job,closes:new Date(now+2*hour).toISOString()}),now+2*hour)
})

test('the posting window ends at exactly 48 hours',()=>{
  const start=new Date('2026-12-25T00:00:00Z').toISOString()
  assert.equal(deadline({...job,published:start,seen:start})-Date.parse(start),48*3600000)
})

test('bad LinkedIn CSV headers and malformed quoting are rejected',()=>{
  assert.throws(()=>parseConnections('Name,Employer\nSam,Stripe'),/First Name and Last Name/)
  assert.throws(()=>parseConnections('First Name,Last Name\nSam,Ortiz'),/Company column/)
  assert.throws(()=>parseConnections('First Name,Last Name,Company\n"Sam,Ortiz,Stripe'),/incomplete quoted field/)
  assert.throws(()=>parseConnections('First Name,Last Name,Company\nSam,O"rtiz",Stripe'),/malformed quoted field/)
  assert.throws(()=>parseConnections('First Name,Last Name,Company\n"Sam"x,Ortiz,Stripe'),/malformed quoted field/)
})
test('₹25 LPA starts the upper band and undisclosed amounts fail pay-filtered watches',()=>{
  assert.equal(payBand({...job,pay:25}),'25')
  assert.equal(payBand({...job,pay:24.99}),'20')
  assert.equal(matches({id:'pay',company:'',active:true,track:'',pay:'25',role:'',location:''},{...job,pay:undefined,stipend:'₹40,000'}),false)
})
test('LinkedIn CSV deduplicates, handles quoted commas and never treats connection date as tenure',()=>{
  const line='Ananya,Singh,https://www.linkedin.com/in/ananya,"Stripe, Inc.",Engineer,24 Dec 2024'
  const result=parseConnections('Notes:\r\n\r\nFirst Name,Last Name,URL,Company,Position,Connected On\r\n'+line+'\r\n'+line)
  assert.equal(result.length,1)
  assert.equal(result[0].company,'Stripe, Inc.')
  assert.equal(contactGroup(result[0],job,'NSUT',now),'unverified')
  assert.equal(contactGroup(person,job,'NSUT',now),'primary')
  assert.equal(contactGroup({...person,start:'2026-01-24'},job,'NSUT',now),'short')
  assert.equal(contactGroup({...person,college:'IIT Delhi'},job,'NSUT',now),'alternate')
})
test('fallback distinguishes incomplete, immediate, timed, late, and stopped referral paths',()=>{
  const app:Application={job,stage:'Tracking',tracked:new Date(now).toISOString()}
  const sent=new Date(now).toISOString()
  assert.equal(alternateStatus(app,24,now),'searching')
  assert.equal(alternateStatus({...app,searchComplete:true},24,now),'ready')
  assert.equal(alternateStatus({...app,primary:{contact:person,sent}},24,now),'waiting')
  assert.equal(alternateStatus({...app,primary:{contact:person,sent}},24,now+24*hour),'check')
  assert.equal(alternateStatus({...app,job:jobs[2],primary:{contact:person,sent}},24,now),'late')
  assert.equal(alternateStatus({...app,primary:{contact:person,sent,reply:'Needs follow-up'}},24,now+24*hour),'responded')
  assert.equal(alternateStatus({...app,submitted:sent,searchComplete:true},24,now),'closed')
})
test('feed excludes senior, international and standalone intern roles',()=>{
  const listing={id:1,title:'Software Engineer Intern',content:'Monthly stipend: ₹40,000. Considered for a full-time offer.',absolute_url:'https://example.com/jobs/1',location:{name:'Bengaluru'},first_published:'2026-12-24'}
  const seen=new Date(now).toISOString()
  const converted=classify('Stripe',listing,seen)
  assert.equal(converted?.track,'Intern + PPO')
  assert.equal(converted?.published,null)
  assert.equal(converted?.pay,undefined)
  assert.equal(classify('Stripe',{...listing,content:'This is a standalone internship.'},seen),null)
  assert.equal(classify('Stripe',{...listing,title:'Senior Software Engineer'},seen),null)
  assert.equal(classify('Stripe',{...listing,location:{name:'Toronto'}},seen),null)
  assert.equal(classify('Stripe',{...listing,title:'Software Engineer I',content:'Annual total compensation: ₹25 LPA.'},seen)?.pay,25)
})
