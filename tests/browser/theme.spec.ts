import { expect, test, type Locator } from '@playwright/test'

const lightBackground = 'rgb(248, 247, 252)'
const darkBackground = 'rgb(21, 17, 31)'

async function textContrast(locator: Locator) {
  return locator.evaluate(element => {
    const luminance = (value: string) => {
      const channels = value.match(/[\d.]+/g)!.slice(0, 3).map(channel => Number(channel) / 255)
      const [red, green, blue] = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue
    }
    const foreground = luminance(getComputedStyle(element).color)
    let surface = element
    while (getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)' && surface.parentElement) {
      surface = surface.parentElement
    }
    const background = luminance(getComputedStyle(surface).backgroundColor)
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05)
  })
}

test.beforeEach(async ({page}) => {
  await page.route('**/api/workspace',route=>route.fulfill({json:{configured:true,user:null}}))
  await page.route('**/api/feed',route=>route.fulfill({json:{boards:[]}}))
})

test('System follows the OS and explicit changes take effect before hydration', async ({page}) => {
  await page.emulateMedia({colorScheme:'dark'})
  await page.goto('/?tab=settings')
  const root = page.locator('html')
  const appearance = page.getByLabel('Appearance')
  await expect(appearance).toHaveValue('system')
  await expect(root).toHaveCSS('background-color',darkBackground)
  await page.emulateMedia({colorScheme:'light'})
  await expect(root).toHaveCSS('background-color',lightBackground)
  await page.getByRole('button',{name:'Toggle color theme'}).click()
  await expect(appearance).toHaveValue('dark')
  await expect(root).toHaveCSS('background-color',darkBackground)
  await page.reload()
  await expect(appearance).toHaveValue('dark')
  await appearance.selectOption('light')
  await page.emulateMedia({colorScheme:'dark'})
  await expect(root).toHaveCSS('background-color',lightBackground)
  await appearance.selectOption('system')
  await expect(root).toHaveCSS('background-color',darkBackground)
  await appearance.selectOption('light')

  // Leave the inline initializer available while blocking app bundles and hydration.
  await page.route('**/_next/static/**/*.js',route=>route.abort())
  await page.reload()
  await expect(root).toHaveAttribute('data-theme','light')
  await expect(root).toHaveCSS('background-color',lightBackground)
})

for (const width of [320, 1440]) {
  test(`dark views and dialogs fit at ${width}px and maintain text contrast`, async ({page}) => {
    await page.setViewportSize({width,height:900})
    await page.emulateMedia({colorScheme:'dark'})
    await page.goto('/')
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
    await expect(page.locator('html')).toHaveCSS('background-color',darkBackground)
    expect(await fits()).toBe(true)
    expect(await textContrast(page.getByRole('button',{name:'New watch'}))).toBeGreaterThanOrEqual(4.5)

    await page.getByRole('button',{name:'Sign in',exact:true}).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toHaveCSS('background-color','rgb(32, 25, 44)')
    expect(await textContrast(dialog.getByRole('button',{name:'Continue with Google'}))).toBeGreaterThanOrEqual(4.5)
    await dialog.getByRole('button',{name:'Close dialog'}).click()
    await page.getByRole('button',{name:'Search workspace'}).click()
    await expect(dialog.locator('input')).toHaveCSS('background-color','rgb(32, 25, 44)')
    await dialog.getByRole('button',{name:'Close dialog'}).click()
    if (width < 760) {
      await page.getByRole('button',{name:'Open navigation'}).click()
      await expect(page.getByRole('link',{name:'Referrals'})).toBeVisible()
    }

    for (const [tab, heading] of [['openings','Openings'],['companies','Companies & watches'],['watches','Companies & watches'],['referrals','Referrals'],['applications','Applications'],['settings','Settings']]) {
      await page.goto('/?tab='+tab)
      await expect(page.getByRole('heading',{name:heading,exact:true})).toBeVisible()
      expect(await fits()).toBe(true)
    }

    await page.goto('/?tab=referrals')
    const empty = page.getByText('No contacts added yet.')
    await expect(empty).toBeVisible()
    expect(await textContrast(empty)).toBeGreaterThanOrEqual(4.5)
    await page.getByLabel('LinkedIn connections CSV').setInputFiles({
      name:'Connections.csv',mimeType:'text/csv',buffer:Buffer.from('broken'),
    })
    const importError = page.getByRole('main').getByRole('alert')
    await expect(importError).toBeVisible()
    expect(await textContrast(importError)).toBeGreaterThanOrEqual(4.5)

    await page.goto('/?tab=openings')
    const row = page.locator('.job-row').first()
    await expect(row).toBeVisible()
    const statuses = ['amber','lavender','green','quiet']
    await row.evaluate((element, names) => {
      for (const name of names) {
        const badge = document.createElement('span')
        badge.className = 'badge '+name
        badge.dataset.testid = 'status-'+name
        element.append(badge)
      }
    },statuses)
    const colors = new Set<string>()
    for (const status of statuses) {
      const badge = page.getByTestId('status-'+status)
      expect(await textContrast(badge)).toBeGreaterThanOrEqual(4.5)
      colors.add(await badge.evaluate(element => getComputedStyle(element).color))
    }
    expect(colors.size).toBe(statuses.length)
  })
}
