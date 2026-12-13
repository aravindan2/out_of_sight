import { expect, test, type Page } from '@playwright/test'

test('two independent players play both Physical rounds, publish radar clues, refresh, and see standings', async ({ browser }) => {
  test.setTimeout(360_000)
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()
  await hostContext.addInitScript(() => localStorage.setItem('playerName', 'Physical host'))
  await guestContext.addInitScript(() => localStorage.setItem('playerName', 'Physical guest'))
  const host = await hostContext.newPage()
  const guest = await guestContext.newPage()

  async function arrive(page: Page, name: string, station: string) {
    await page.getByLabel(name).selectOption(station)
    await expect(page.getByText(/Simulated travel · arrival in \d+s/)).toBeVisible()
    await expect(page.getByText(/You arrived at this simulated station\./)).toBeVisible({ timeout: 40_000 })
  }

  async function playRound(hider: Page, seeker: Page) {
    await arrive(hider, 'Move to neighboring station', '413')
    await expect(seeker.locator('.physical-demo')).toContainText(/Your simulated station: 14 St/)
    await hider.getByRole('button', { name: 'LOCK THIS STATION' }).click()
    await expect(seeker.getByText('Find the hider')).toBeVisible()

    await arrive(seeker, 'Travel to neighboring station', '414')
    await seeker.getByLabel('Range').selectOption('0.5')
    await seeker.getByRole('button', { name: 'ASK RADAR' }).click()
    const clue = seeker.locator('.physical-clue-result').last()
    await expect(clue).toBeVisible()
    await expect(clue).toContainText(/^(Yes|No) —/)
    await expect(clue).toContainText(/8 → 7 candidates/)
    await expect(seeker.getByRole('heading', { name: /Radar clue · 2 remaining/ })).toBeVisible()
    await arrive(seeker, 'Travel to neighboring station', '413')
    await seeker.getByRole('button', { name: /^GUESS Wall St/ }).click()

    await expect(hider.locator('.physical-demo').getByText(/^\d{6}$/)).toBeVisible()
    const code = await hider.locator('.physical-demo').getByText(/^\d{6}$/).innerText()
    await seeker.getByRole('textbox', { name: 'Capture code' }).fill(code)
    await seeker.getByRole('button', { name: 'REQUEST CAPTURE CONFIRMATION' }).click()
    await hider.getByRole('button', { name: 'CONFIRM CAPTURE' }).click()
    await expect(seeker.getByRole('heading', { name: 'Capture confirmed' })).toBeVisible()
  }

  try {
    await host.goto('/')
    await host.getByRole('button', { name: 'CREATE ROOM' }).click()
    await host.getByRole('radio', { name: /Physical demo · simulated/ }).check()
    const invite = await host.getByLabel('Room invite URL').inputValue()
    await guest.goto(invite)

    await host.getByRole('button', { name: 'I’M READY' }).click()
    await guest.getByRole('button', { name: 'I’M READY' }).click()
    await host.getByRole('button', { name: 'START TOGETHER' }).click()
    await expect(host.locator('.physical-demo-label').first()).toContainText('NO GPS')

    await playRound(guest, host)
    await host.getByRole('button', { name: 'START NEXT PLAYER’S TURN' }).click()
    await expect(host.getByRole('heading', { name: /Get ready at/ })).toBeVisible()

    // Rehydrate the second player from the same room before Round 2.
    await guest.reload()
    await expect(guest.getByRole('heading', { name: /Get ready at/ })).toBeVisible()
    await host.getByRole('button', { name: 'I’M READY' }).click()
    await guest.getByRole('button', { name: 'I’M READY' }).click()
    await host.getByRole('button', { name: 'START TOGETHER' }).click()

    await playRound(host, guest)
    await expect(host.getByRole('heading', { name: 'Room standings' })).toBeVisible()
    await expect(host.getByRole('row', { name: /Physical host/ })).toBeVisible()
    await expect(host.getByRole('row', { name: /Physical guest/ })).toBeVisible()
    await expect(host.getByText('2/2 scheduled turns complete')).toBeVisible()
  } finally {
    await hostContext.close()
    await guestContext.close()
  }
})
