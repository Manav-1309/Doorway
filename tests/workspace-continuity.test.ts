import assert from 'node:assert/strict'
import { test } from 'node:test'
import { workspaceDestination } from '../lib/auth-return.ts'
import { blank, demo, type Application } from '../lib/domain.ts'
import { mergeAddedApplications } from '../lib/workspace-merge.ts'

test('sign-in destinations retain workspace selections and reject external redirects',()=>{
  assert.equal(workspaceDestination('/?tab=applications&job=role%3A123&auth=failed'),'/?tab=applications&job=role%3A123')
  assert.equal(workspaceDestination('https://example.com'),'/')
  assert.equal(workspaceDestination('//example.com'),'/')
  assert.equal(workspaceDestination('/\\example.com'),'/')
  assert.equal(workspaceDestination('/?tab=other&job=%0Arole'),'/')
})

test('only additive tracking changes can be merged into a pending edit',()=>{
  const job=demo(Date.now()).jobs[0]
  const caseEntry:Application={job,stage:'Tracking',tracked:job.seen}
  const before=blank()
  const edited={...before,profile:{...before.profile,name:'Applicant'}}
  const latest={...before,applications:[caseEntry]}
  assert.deepEqual(mergeAddedApplications(before,latest,edited),{...edited,applications:[caseEntry]})
  assert.equal(mergeAddedApplications(before,{...latest,profile:{...before.profile,wait:30}},edited),null)
  assert.equal(mergeAddedApplications(before,latest,{...edited,applications:[caseEntry]}),null)
  assert.equal(mergeAddedApplications(before,{...latest,applications:[{...caseEntry,stage:'Applied'}]},edited),null)
  assert.equal(mergeAddedApplications(latest,before,edited),null)
})
