import {expect,test} from '@playwright/test'

test.beforeEach(async ({page})=>{
  await page.route('**/api/workspace',route=>route.fulfill({json:{configured:true,user:null}}))
  await page.route('**/api/feed',route=>route.fulfill({json:{boards:[]}}))
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible()
})

test('create, pause, resume, persist and remove a watch',async ({page})=>{
  await page.getByRole('button',{name:'New watch'}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByLabel('Company').selectOption('Microsoft')
  await dialog.getByLabel('Role keyword').fill('Developer')
  await dialog.getByRole('button',{name:'Save watch'}).click()
  await expect(page.getByRole('status')).toContainText('Watch saved.')
  await page.getByRole('link',{name:/^Companies & watches/}).click()
  await page.getByRole('link',{name:'Watches',exact:true}).click()
  const watch=page.locator('article').filter({hasText:'Microsoft'})
  await watch.getByRole('button',{name:'Pause'}).click()
  await expect(watch.getByText('Paused')).toBeVisible()
  await page.reload()
  await expect(watch.getByText('Paused')).toBeVisible()
  await watch.getByRole('button',{name:'Resume'}).click()
  await expect(watch.getByText('Active',{exact:true})).toBeVisible()
  await watch.getByRole('button',{name:'Delete'}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Remove'}).click()
  await expect(watch).toHaveCount(0)
})

test('imports college matches, advances the batch after 12 hours, and stops after the first yes',async ({page})=>{
  await page.clock.install()
  await page.reload()
  const alumni=['Asha Rao','Bela Sen','Charu Das','Diya Shah']
  const others=['Esha Ray','Farah Ali']
  const people=[...alumni,...others,'Gauri Roy']
  const csv={
    name:'Connections.csv',mimeType:'text/csv',buffer:Buffer.from(
      'First Name,Last Name,URL,Company,Position,Connected On\n'+people.map(name=>{
        const [first,last]=name.split(' ')
        return [first,last,'https://www.linkedin.com/in/'+first.toLowerCase()+'-test','Stripe','Engineer','01 Jan 2020'].join(',')
      }).join('\n')
    ),
  }
  await page.getByRole('link',{name:'Referrals'}).click()
  await page.getByLabel('LinkedIn connections CSV').setInputFiles(csv)
  await expect(page.getByLabel('College match for Asha Rao')).toHaveValue('unknown')
  await page.getByRole('link',{name:'Openings'}).click()
  await page.getByLabel('Hiring track').selectOption('Direct FTE')
  const opening=page.getByRole('list',{name:'Openings by time left'}).locator('li').filter({hasText:'Software Engineer, New Grad'})
  await opening.getByRole('button').click()
  const dialog=page.getByRole('dialog')
  await dialog.getByRole('button',{name:'Track application'}).click()
  await expect(dialog.getByText('7 contacts have an unverified college')).toBeVisible()
  await expect(dialog.getByText(/No eligible contacts/)).toHaveCount(0)
  await dialog.getByRole('button',{name:'Close dialog'}).click()

  await page.getByRole('link',{name:'Referrals'}).click()
  for(const name of alumni)await page.getByLabel('College match for '+name).selectOption('same')
  for(const name of others)await page.getByLabel('College match for '+name).selectOption('other')
  await page.getByLabel('LinkedIn connections CSV').setInputFiles(csv)
  await expect(page.getByRole('status')).toContainText('Imported 7 connections')
  await page.reload()
  await expect(page.getByLabel('College match for Asha Rao')).toHaveValue('same')
  await expect(page.getByLabel('College match for Esha Ray')).toHaveValue('other')
  await expect(page.getByLabel('College match for Gauri Roy')).toHaveValue('unknown')

  await page.getByRole('link',{name:'Openings'}).click()
  await opening.getByRole('button',{name:/Review referrals/}).click()
  await dialog.getByLabel('One relevant project').fill('I built a booking app with React and Supabase.')
  await dialog.getByRole('button',{name:'Save project and show drafts'}).click()
  await expect(dialog.getByRole('article',{name:/^Draft for /})).toHaveCount(4)
  await expect(dialog.getByRole('article',{name:'Draft for Asha Rao'}).getByLabel('LinkedIn draft'))
    .toHaveValue(/fellow NSUT alum.*Software Engineer, New Grad.*https:\/\/stripe\.com\/jobs.*booking app/)
  for(const name of alumni.slice(0,3)){
    await dialog.getByRole('article',{name:'Draft for '+name}).getByRole('button',{name:'Mark sent'}).click()
    await expect(dialog.getByRole('article',{name:'Outreach to '+name})).toBeVisible()
  }
  const asha=dialog.getByRole('article',{name:'Outreach to Asha Rao'})
  await asha.getByRole('button',{name:'Record reply'}).click()
  await asha.getByLabel('Reply').selectOption('Needs follow-up')
  await asha.getByRole('button',{name:'Save reply'}).click()
  await expect(dialog.getByRole('heading',{name:'Suggested batch 2'})).toHaveCount(0)
  await page.clock.fastForward(12*3600000+31000)
  await expect(dialog.getByRole('heading',{name:'Suggested batch 2'})).toBeVisible()
  await expect(dialog.getByRole('article',{name:/^Draft for /})).toHaveCount(3)
  await expect(dialog.getByRole('article',{name:'Draft for Esha Ray'}).getByText(/Other employee/)).toBeVisible()
  await expect(dialog.getByRole('article',{name:'Draft for Gauri Roy'})).toHaveCount(0)

  const bela=dialog.getByRole('article',{name:'Outreach to Bela Sen'})
  await bela.getByRole('button',{name:'Record reply'}).click()
  await bela.getByLabel('Referral invite URL').fill('https://example.com/invite')
  await bela.getByRole('button',{name:'Save reply'}).click()
  await expect(dialog.getByText('Bela Sen said yes. Outreach is complete.')).toBeVisible()
  await expect(dialog.getByRole('button',{name:'Mark sent'})).toHaveCount(0)
  await expect(dialog.getByRole('link',{name:'Open referral invite'})).toHaveAttribute('href','https://example.com/invite')
  await expect(dialog.getByRole('article',{name:/^Thank-you for /})).toHaveCount(2)
  await expect(dialog.getByRole('article',{name:'Thank-you for Asha Rao'}).getByLabel('Thank-you draft')).toHaveValue(/Hi Asha.*arranged a referral/)

  await dialog.getByRole('button',{name:'Close dialog'}).click()
  await expect(opening.getByText('Referral accepted',{exact:true})).toBeVisible()
  await expect(opening.getByRole('button')).toHaveCount(1)
  await opening.getByRole('button',{name:/Review referral/}).click()
  await expect(dialog.getByRole('heading',{name:'Referral',exact:true})).toBeFocused()
  await dialog.getByRole('button',{name:'Confirm I applied'}).click()
  await dialog.getByLabel('Current stage').selectOption('Interview')
  await dialog.getByRole('button',{name:'Close dialog'}).click()
  await expect(opening.getByText('Applied',{exact:true})).toBeVisible()
  await page.getByRole('link',{name:'Applications'}).click()
  await expect(page.getByRole('button',{name:/Software Engineer, New Grad.*Interview/})).toBeVisible()
})
test('navigation, search, and job details fit a mobile viewport',async ({page})=>{
  await page.setViewportSize({width:390,height:844})
  await page.getByRole('button',{name:'Open navigation'}).click()
  await page.getByRole('link',{name:/^Companies & watches/}).click()
  await page.getByLabel('Find companies').fill('Razorpay')
  await page.getByRole('button',{name:/Razorpay/}).click()
  await expect(page.getByRole('dialog').getByText(/Careers link only/)).toBeVisible()
  await page.getByRole('button',{name:'Close dialog'}).click()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
test('same-origin auth and workspace requests reach their validation gates',async ({request,baseURL})=>{
  const origin=new URL(baseURL!).origin
  const workspace=await request.put('/api/workspace',{headers:{Origin:origin},data:{}})
  expect(workspace.status()).toBe(401)
  const crossOrigin=await request.put('/api/workspace',{headers:{Origin:'https://example.com'},data:{}})
  expect(crossOrigin.status()).toBe(403)
  const invalid=await request.post('/api/auth',{headers:{Origin:origin},data:{provider:'unsupported'}})
  expect([400,503]).toContain(invalid.status())
})

test('a scheduler-added application is kept when an open tab saves a watch',async ({page})=>{
  const {blank,demo}=await import('../../lib/domain')
  const before=blank()
  const job=demo(Date.now()).jobs[0]
  const added={job,stage:'Tracking',tracked:job.seen}
  const user='applicant@example.invalid'
  let writes=0
  let saved=before
  await page.unroute('**/api/workspace')
  await page.route('**/api/workspace',async route=>{
    if(route.request().method()==='GET'){
      if(writes>=2) return route.fulfill({json:{configured:true,user,revision:3,data:saved}})
      return route.fulfill({json:{configured:true,user,revision:writes ? 2 : 1,data:writes ? {...before,applications:[added]} : before}})
    }
    writes++
    if(writes===1) return route.fulfill({status:409,json:{error:'Conflict'}})
    const payload=route.request().postDataJSON()
    expect(payload.revision).toBe(2)
    saved=payload.data
    return route.fulfill({json:{revision:3}})
  })
  await page.reload()
  await expect(page.getByRole('button',{name:'Sign in',exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:'New watch'}).click()
  await page.getByRole('dialog').getByLabel('Company').selectOption('Microsoft')
  await page.getByRole('dialog').getByRole('button',{name:'Save watch'}).click()
  await expect(page.getByRole('status')).toContainText('Watch saved.')
  expect(writes).toBe(2)
  expect(saved.watches).toHaveLength(1)
  expect(saved.applications).toEqual([added])
  await page.goto('/?tab=watches')
  await expect(page.locator('article').filter({hasText:'Microsoft'}).getByText('Active',{exact:true})).toBeVisible()
})

test('a failed callback keeps the original opening so sign-in can be retried',async ({request,baseURL})=>{
  const response=await request.get('/auth/callback',{
    headers:{Cookie:'first48-sign-in-return='+encodeURIComponent('/?tab=applications&job=stripe-123')},maxRedirects:0,
  })
  expect(response.status()).toBe(307)
  expect(response.headers().location).toBe(baseURL+'/?tab=applications&job=stripe-123&auth=failed')
  expect(response.headers()['set-cookie']).toContain('Max-Age=0')
})



test('Google sign-in starts with Supabase PKCE and keeps the selected opening',async ({request,baseURL})=>{
  const origin=new URL(baseURL!).origin
  const response=await request.post('/api/auth',{
    headers:{Origin:origin},data:{provider:'google',next:'/?tab=applications&job=stripe-123'},
  })
  if(response.status()===503 && (await response.json()).error==='Google sign-in is unavailable.'){
    test.skip(true,'Supabase public configuration is required for OAuth.')
  }
  expect(response.status()).toBe(200)
  const authorization=new URL((await response.json()).url)
  expect(authorization.pathname).toBe('/auth/v1/authorize')
  expect(authorization.searchParams.get('provider')).toBe('google')
  expect(authorization.searchParams.get('redirect_to')).toBe(origin+'/auth/callback')
  expect(authorization.searchParams.get('code_challenge_method')).toBe('s256')
  expect(authorization.searchParams.get('code_challenge')).toBeTruthy()
  expect(response.headers()['set-cookie']).toContain('first48-sign-in-return=')
})

test('the account dialog offers Google sign-in',async ({page})=>{
  await page.getByRole('button',{name:'Sign in',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'Sign in to First48'})
  await expect(dialog.getByRole('button',{name:'Continue with Google'})).toBeEnabled()
  await expect(dialog.getByRole('textbox',{name:'Email address'})).toHaveCount(0)
})

test('openings are ordered by deadline and the due count matches unsubmitted roles',async ({page})=>{
  const due=page.getByRole('button',{name:/^Due within 12 hours/})
  await expect(due.locator('strong')).toHaveText('1')
  await expect(page.getByRole('button',{name:/Rubrik 1 matching opening$/})).toBeVisible()
  const rows=page.getByRole('list',{name:'Openings by time left'}).locator('.role-cell strong')
  await expect(rows).toHaveText(['Software Engineer I','Software Engineer Intern','Software Engineer, New Grad'])
  await due.click()
  await expect(page.getByRole('checkbox',{name:'Due within 12 hours'})).toBeChecked()
  await expect(rows).toHaveText(['Software Engineer I'])
  await page.getByRole('button',{name:/Apply directly for Software Engineer I Rubrik/}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByRole('button',{name:'Track application'}).click()
  await dialog.getByRole('button',{name:'Confirm I applied'}).click()
  await dialog.getByRole('button',{name:'Close dialog'}).click()
  await expect(rows).toHaveCount(0)
  await page.getByRole('checkbox',{name:'Due within 12 hours'}).uncheck()
  await expect(rows).toHaveText(['Software Engineer Intern','Software Engineer, New Grad','Software Engineer I'])
  const rubrik=page.getByRole('list',{name:'Openings by time left'}).locator('li').filter({hasText:'Rubrik'})
  await expect(rubrik.getByText('Applied',{exact:true})).toBeVisible()
  await expect(rubrik.getByText('No referral',{exact:true})).toBeVisible()
  await page.getByRole('link',{name:'Overview',exact:true}).click()
  await expect(due.locator('strong')).toHaveText('0')
})

test('Stripe feed shows a new opening, the last check time, and a failed refresh',async ({page})=>{
  const {blank}=await import('../../lib/domain')
  const state=blank()
  const checked=new Date().toISOString()
  const failed=new Date(Date.now()+60000).toISOString()
  const {classify}=await import('../../lib/feed')
  const opening=classify('Stripe',{
    id:470001,title:'Software Engineer I',location:{name:'Bengaluru, India'},
    absolute_url:'https://example.com/jobs/stripe-470001',first_published:checked,
  },checked)
  if(!opening)throw new Error('Expected the Stripe fixture to qualify')
  let board={company:'Stripe',jobs:[] as typeof opening[],synced:checked,checked,delayed:false,issue:undefined as string|undefined}
  await page.unroute('**/api/feed')
  await page.unroute('**/api/workspace')
  await page.route('**/api/feed',route=>route.fulfill({json:{boards:[board]}}))
  await page.route('**/api/workspace',route=>route.fulfill({json:{configured:true,user:'stripe-fixture@example.invalid',revision:1,data:state}}))
  await page.reload()

  const stripe=page.getByRole('region',{name:'Stripe Greenhouse feed'})
  await expect(stripe.locator('time')).toHaveAttribute('datetime',checked)
  await expect(stripe.getByText('Scheduled check succeeded.')).toBeVisible()
  await page.getByRole('link',{name:'Openings',exact:true}).click()
  board={...board,jobs:[opening]}
  await page.getByRole('button',{name:'Refresh feeds'}).click()
  await expect(page.getByRole('button',{name:/View opening for Software Engineer I Stripe/})).toBeVisible()

  board={...board,checked:failed,delayed:true,issue:'check-failed'}
  await page.getByRole('button',{name:'Refresh feeds'}).click()
  await expect(page.getByText(/Some feeds delayed/).first()).toBeVisible()
  await page.getByRole('link',{name:'Overview',exact:true}).click()
  await expect(stripe.locator('time')).toHaveAttribute('datetime',failed)
  await expect(stripe.getByText(/Last scheduled check failed.*last successful snapshot/)).toBeVisible()
  await expect(page.getByRole('button',{name:/View opening for Software Engineer I Stripe/})).toBeVisible()
})

test('a fresh opening counts down from 48 hours and appears once when past its target',async ({page})=>{
  const {blank}=await import('../../lib/domain')
  const now=new Date()
  const published=now.toISOString()
  const job={
    id:'stripe-countdown',company:'Stripe',title:'Graduate Software Engineer',
    location:'Bengaluru, India',track:'Direct FTE',url:'https://example.com/jobs/countdown',published,seen:published,
  }
  await page.clock.install({time:now})
  await page.unroute('**/api/workspace')
  await page.unroute('**/api/feed')
  await page.route('**/api/workspace',route=>route.fulfill({json:{configured:true,user:'clock-fixture@example.invalid',revision:1,data:blank()}}))
  await page.route('**/api/feed',route=>route.fulfill({json:{boards:[{
    company:'Stripe',jobs:[job,{...job},{...job,id:'stripe-closed',title:'Closed role',closed:true}],synced:published,
  }]}}))
  await page.goto('/?tab=openings')
  const list=page.getByRole('list',{name:'Openings by time left'})
  const row=list.locator('li').filter({hasText:'Graduate Software Engineer'})
  await expect(row).toHaveCount(1)
  await expect(list.getByText('Closed role')).toHaveCount(0)
  await page.clock.runFor(30000)
  await expect(row.getByText('48h 0m left',{exact:true})).toBeVisible()
  await page.clock.fastForward(48*3600000)
  await expect(row.getByText('Target elapsed',{exact:true})).toBeVisible()
  await page.getByRole('checkbox',{name:'Due within 12 hours'}).check()
  await expect(page.getByText('No unsubmitted openings are due within 12 hours.')).toBeVisible()
  await expect(list).toHaveCount(0)
})

test('bad CSV files show inline errors and preserve the previous import',async ({page})=>{
  await page.getByRole('link',{name:'Referrals'}).click()
  const input=page.getByLabel('LinkedIn connections CSV')
  const upload=(text:string)=>input.setInputFiles({
    name:'Connections.csv',mimeType:'text/csv',buffer:Buffer.from(text),
  })
  const header='First Name,Last Name,Company'
  await upload(header+'\nAsha,Rao,Stripe')
  await expect(page.getByText('Asha Rao',{exact:true})).toBeVisible()
  const error=page.getByRole('main').getByRole('alert')
  await upload(header+'\nSam,O"rtiz",Stripe')
  await expect(error).toHaveText('The CSV contains a malformed quoted field.')
  await expect(page.getByText('Asha Rao',{exact:true})).toBeVisible()
  await upload(header)
  await expect(error).toContainText('no contacts with both a name and an employer')
  await expect(page.getByText('Asha Rao',{exact:true})).toBeVisible()
  await upload(header+'\nBela,Sen,Stripe')
  await expect(error).toHaveCount(0)
  await expect(page.getByText('Bela Sen',{exact:true})).toBeVisible()
})

test('an unavailable feed and an empty feed give distinct messages',async ({page})=>{
  const {blank}=await import('../../lib/domain')
  let failed=true
  await page.unroute('**/api/workspace')
  await page.unroute('**/api/feed')
  await page.route('**/api/workspace',route=>route.fulfill({json:{configured:true,user:'empty-fixture@example.invalid',revision:1,data:blank()}}))
  await page.route('**/api/feed',route=>failed
    ? route.fulfill({status:503,json:{error:'Unavailable'}})
    : route.fulfill({json:{boards:[]}}))
  await page.goto('/?tab=openings')
  await expect(page.getByText('Could not load all employer feeds. Refresh feeds to try again.')).toBeVisible()
  failed=false
  await page.getByRole('button',{name:'Refresh feeds'}).click()
  await expect(page.getByText('No qualifying openings are available in the latest feeds.')).toBeVisible()
})
