import { expect, test } from '@playwright/test'

test('AI sample preview works without configuration and never calls the AI endpoint', async ({ page }) => {
  let chatRequests = 0
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/ai/status', route => route.fulfill({ json: { configured: false } }))
  await page.route('**/api/ai/chat', route => { chatRequests++; return route.fulfill({ status: 500, json: { error: 'Unexpected real request' } }) })
  await page.goto('/')
  await page.getByRole('button', { name: 'AI assistant', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Message AI assistant' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Preview a sample chat' })).toBeInViewport({ ratio: 1 })
  await page.getByRole('button', { name: 'Preview a sample chat' }).click()
  await expect(page.locator('.app')).toHaveClass(/panel-expanded/)
  await expect(page.getByRole('note')).toContainText('local preview, no AI request')
  await expect(page.getByText('A circle centered at the origin with radius 3 follows x² + y² = 9.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Add to graph', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Added to graph', exact: true })).toBeVisible()
  await expect(page.getByText('4 / 40 expressions')).toBeVisible()
  expect(chatRequests).toBe(0)
  await page.getByRole('button', { name: 'Manual', exact: true }).click()
  await expect(page.getByLabel('Expression 4', { exact: true })).toHaveValue('x^2 + y^2 = 9')
})

test('first live prompt after preview starts a clean API conversation', async ({ page }) => {
  await page.route('**/api/ai/status', route => route.fulfill({ json: { configured: true } }))
  await page.route('**/api/ai/chat', async route => {
    expect(route.request().postDataJSON().messages).toEqual([{ role: 'user', content: 'Explain my current graph' }])
    await route.fulfill({ json: { reply: 'Your graph has three expressions.', expressions: [] } })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'AI assistant', exact: true }).click()
  await page.getByRole('button', { name: 'Preview a sample chat' }).click()
  const composer = page.getByRole('textbox', { name: 'Message AI assistant' })
  await composer.fill('Explain my current graph')
  await page.getByRole('button', { name: 'Send message', exact: true }).click()
  await expect(page.getByText('Your graph has three expressions.', { exact: true })).toBeVisible()
  await expect(page.getByRole('note')).toHaveCount(0)
})
