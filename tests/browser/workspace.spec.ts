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
  await page.getByRole('link',{name:'Watches'}).click()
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

test('import and verify an alternate, record referral, submit, and advance stage',async ({page})=>{
  await page.getByRole('link',{name:'Referrals'}).click()
  await page.getByLabel('LinkedIn connections CSV').setInputFiles({
    name:'Connections.csv',mimeType:'text/csv',buffer:Buffer.from('First Name,Last Name,URL,Company,Position,Connected On\nAmrita,Sen,https://www.linkedin.com/in/amrita-test,Stripe,Engineer,01 Jan 2020'),
  })
  const entry=page.locator('article').filter({hasText:'Amrita Sen'})
  await expect(entry.getByText('Needs verification')).toBeVisible()
  await entry.getByRole('button',{name:'Edit'}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByLabel('Verified college').fill('IIT Delhi')
  await dialog.getByLabel('Continuous employment start').fill('2022-01-01')
  await dialog.getByLabel('Current employment checked on').fill('2025-01-01')
  await dialog.getByRole('button',{name:'Save contact'}).click()
  await expect(entry.getByText('Evidence recorded')).toBeVisible()

  await page.getByRole('link',{name:'Openings'}).click()
  await page.getByLabel('Hiring track').selectOption('Intern + PPO')
  await expect(page.getByRole('button',{name:/Software Engineer Intern Databricks/})).toBeVisible()
  await page.getByLabel('Hiring track').selectOption('Direct FTE')
  await page.getByRole('button',{name:/Software Engineer, New Grad Stripe/}).click()
  await dialog.getByRole('button',{name:'Track application'}).click()
  await dialog.getByRole('button',{name:'Confirm zero eligible alumni'}).click()
  await dialog.getByLabel('Eligible alternate contacts').selectOption({label:'Amrita Sen · Engineer'})
  await expect(dialog.getByLabel('LinkedIn draft')).toHaveValue(/Hi Amrita, I studied at NSUT/)
  await dialog.getByText('I verified referral eligibility for this opening.').click()
  await dialog.getByRole('button',{name:'Confirm I sent the message'}).click()
  await dialog.getByRole('button',{name:'Record reply'}).click()
  await dialog.getByLabel('Instructions or shared email').fill('Please use the referral link.')
  await dialog.getByLabel('Referral invite URL').fill('https://example.com/invite')
  await dialog.getByRole('button',{name:'Save reply'}).click()
  await expect(dialog.getByRole('link',{name:'Open referral invite'})).toHaveAttribute('href','https://example.com/invite')
  await dialog.getByRole('button',{name:'Confirm I applied'}).click()
  await dialog.getByLabel('Current stage').selectOption('Interview')
  await dialog.getByRole('button',{name:'Close dialog'}).click()
  await page.getByRole('link',{name:'Applications'}).click()
  await expect(page.getByRole('button',{name:/Software Engineer, New Grad.*Interview/})).toBeVisible()
})

test('navigation, search, and job details fit a mobile viewport',async ({page})=>{
  await page.setViewportSize({width:390,height:844})
  await page.getByRole('button',{name:'Open navigation'}).click()
  await page.getByRole('link',{name:'Companies'}).click()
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
  await page.getByRole('dialog').getByRole('button',{name:'Save watch'}).click()
  await expect(page.getByRole('status')).toContainText('Watch saved.')
  expect(writes).toBe(2)
  expect(saved.watches).toHaveLength(1)
  expect(saved.applications).toEqual([added])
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
