import { expect, test } from '@playwright/test'

test('rapid wheel zoom keeps implicit curves complete and redraws after resizing', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await page.getByLabel('Expression 1', { exact: true }).fill('|y^2 - x^2| = 1')
  await page.getByRole('button', { name: 'Hide expression 2', exact: true }).click()
  await page.getByRole('button', { name: 'Hide expression 3', exact: true }).click()
  const canvas = page.locator('.graph-area canvas')
  for (const deltaY of [100, -100, 100, -100, 100]) {
    await canvas.evaluate((element, delta) => {
      const rect = element.getBoundingClientRect()
      for (let i = 0; i < 40; i++) element.dispatchEvent(new WheelEvent('wheel', { deltaY: delta, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, bubbles: true, cancelable: true }))
    }, deltaY)
    await expect(canvas).toHaveAttribute('data-render-scale', deltaY > 0 ? '8' : '800')
  }
  const coverage = await canvas.evaluate(element => {
    const c = element as HTMLCanvasElement, rect = c.getBoundingClientRect(), scale = Number(c.dataset.renderScale)
    const ctx = c.getContext('2d')!, dprX = c.width / rect.width, dprY = c.height / rect.height
    let total = 0, found = 0
    for (const sign of [-1, 1]) for (let x = -35; x <= 35; x += 0.7) {
      const px = rect.width / 2 + x * scale, py = rect.height / 2 - sign * Math.sqrt(x * x + 1) * scale
      if (px < 5 || px > rect.width - 5 || py < 5 || py > rect.height - 5) continue
      total++
      const data = ctx.getImageData(Math.floor((px - 3) * dprX), Math.floor((py - 3) * dprY), Math.ceil(6 * dprX), Math.ceil(6 * dprY)).data
      for (let i = 0; i < data.length; i += 4) if (data[i] < 180 && data[i + 1] < 160 && data[i + 2] > 185 && data[i + 3] === 255) { found++; break }
    }
    return { total, found }
  })
  expect(coverage.total).toBeGreaterThan(50)
  expect(coverage.found / coverage.total).toBeGreaterThan(0.98)
  await page.getByTitle('Hide sidebar', { exact: true }).click()
  await expect.poll(() => canvas.evaluate(e => Number((e as HTMLCanvasElement).dataset.renderWidth) === e.getBoundingClientRect().width)).toBe(true)
  await page.setViewportSize({ width: 960, height: 700 })
  await expect.poll(() => canvas.evaluate(e => Number((e as HTMLCanvasElement).dataset.renderHeight) === e.getBoundingClientRect().height)).toBe(true)
  expect(errors).toEqual([])
})

test.describe('high pixel density', () => {
  test.use({ deviceScaleFactor: 3 })
  test('uses a bounded backing store and a fully painted frame after button zoom', async ({ page }) => {
    await page.goto('/')
    const canvas = page.locator('.graph-area canvas')
    await page.getByTitle('Zoom in', { exact: true }).click()
    await expect(canvas).toHaveAttribute('data-render-scale', '81.25')
    const result = await canvas.evaluate(element => {
      const c = element as HTMLCanvasElement, r = c.getBoundingClientRect()
      const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
      let opaque = true
      for (let i = 3; i < data.length; i += 4096) if (data[i] !== 255) { opaque = false; break }
      return { dpr: c.width / r.width, pixels: c.width * c.height, opaque }
    })
    expect(result.dpr).toBeLessThanOrEqual(2.01)
    expect(result.pixels).toBeLessThanOrEqual(16_010_000)
    expect(result.opaque).toBe(true)
  })
})
