import { expect, test } from '@playwright/test'

test('two guests join by invite, complete a round, rejoin, and keep working without map tiles', async ({ browser, baseURL }) => {
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()
  await hostContext.addInitScript(() => localStorage.setItem('playerName', 'Browser host'))
  await guestContext.addInitScript(() => localStorage.setItem('playerName', 'Browser guest'))
  await hostContext.route('**/tile*.openstreetmap.org/**', route => route.abort())
  const host = await hostContext.newPage()
  const guest = await guestContext.newPage()

  await host.goto('/')
  await host.getByRole('button', { name: 'CREATE ROOM' }).click()
  await expect(host.getByText(/ROOM [A-F0-9]{6} · LOBBY/)).toBeVisible()
  const invite = await host.getByLabel('Room invite URL').inputValue()
  await guest.goto(invite)
  await expect(guest.locator('.player b').filter({ hasText: 'Browser host' })).toBeVisible()
  await expect(host.locator('.player b').filter({ hasText: 'Browser guest' })).toBeVisible({ timeout: 10_000 })
  const code = new URL(invite).searchParams.get('room')
  expect(code).toMatch(/^[A-F0-9]{6}$/)

  await host.getByRole('button', { name: 'START ROTATING ROUNDS' }).click()
  await expect(host.getByText('ROUND 01')).toBeVisible()
  await expect(guest.getByText('Choose a station on the map or list.')).toBeVisible()
  await guest.getByRole('combobox').selectOption({ label: /42 St/ }).catch(async () => {
    await guest.getByRole('combobox').selectOption({ index: 1 })
  })
  await guest.getByRole('button', { name: 'LOCK HIDING STATION' }).click()
  await expect(host.getByText('Find the hider')).toBeVisible()

  // External tile failure must not prevent core game API polling or round completion.
  await expect(host.getByText('Round complete')).toBeVisible({ timeout: 20_000 })
  await expect(host.getByText(/ROOM STANDINGS/)).toBeVisible()
  await host.getByRole('button', { name: 'START NEXT PLAYER’S TURN' }).click()
  await expect(host.getByText('ROUND 02')).toBeVisible()
  const nextHider = await host.getByRole('button', { name: 'LOCK HIDING STATION' }).count() ? host : guest
  await nextHider.locator('select').selectOption({ index: 1 })
  await nextHider.getByRole('button', { name: 'LOCK HIDING STATION' }).click()
  await expect(host.getByText('Round complete')).toBeVisible({ timeout: 20_000 })
  await expect(host.getByText(/ROOM STANDINGS · 2\/2 COMPLETED/)).toBeVisible()
  await expect(host.getByText(/Rotation complete/)).toBeVisible()
  await host.getByRole('button', { name: 'HOME' }).click()
  await expect(host.getByRole('heading', { name: 'Rejoin a game' })).toBeVisible()
  await host.getByRole('button', { name: 'REJOIN' }).click()
  await expect(host.getByText('Round complete')).toBeVisible()
  expect(baseURL).toBeTruthy()

  await hostContext.close()
  await guestContext.close()
})

test('home controls remain operable at 320px with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/')
  await expect(page.getByLabel('Guest name')).toBeVisible()
  await expect(page.getByLabel('Room code')).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.locator(':focus')).toBeVisible()
})
