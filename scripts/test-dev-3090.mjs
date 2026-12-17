/**
 * Dev-profile (3090) browser simulation test.
 *
 * Starts DSH dev profile on port 3090 if needed, captures the signed startup
 * URL from stdout, opens it with the installed Edge browser through
 * playwright-core, runs panel simulation checks, saves screenshots/logs,
 * and stops the dev server it started.
 *
 * This tests that the built client actually boots in the DSH dev profile.
 * It does not replace the repository Vitest suite.
 */
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, '.tmp', 'dev-3090-e2e')
const LOG = path.join(OUT, 'dsh.log')
const PORT = 3090
const BASE = `http://127.0.0.1:${PORT}`
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const URL_RE = /https?:\/\/127\.0\.0\.1:3090\/\?token=[^\s]+/

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function isListening() {
  try {
    const res = await fetch(BASE, { redirect: 'manual', signal: AbortSignal.timeout(1500) })
    // 401 is expected without token; it still proves a listener is present.
    return res.status === 401 || res.ok || res.status === 302
  } catch {
    return false
  }
}

async function waitFor(fn, timeoutMs, label) {
  const end = Date.now() + timeoutMs
  let last
  while (Date.now() < end) {
    try {
      last = await fn()
      if (last) return last
    } catch (err) {
      last = err
    }
    await sleep(300)
  }
  throw new Error(`timeout waiting for ${label}: ${last instanceof Error ? last.message : String(last)}`)
}

async function main() {
  await mkdir(OUT, { recursive: true })
  const notes = []
  const started = []

  let dsh = null
  if (!(await isListening())) {
    const dshCmd = process.platform === 'win32' ? 'dsh.cmd' : 'dsh'
    // Windows cannot spawn .cmd directly without a shell; use cmd.exe
    // detached while keeping stdout/stderr captured to the log file.
    const cmd = process.platform === 'win32' ? 'cmd.exe' : dshCmd
    const args = process.platform === 'win32'
      ? ['/c', dshCmd, '--profile', 'dev', '--port', String(PORT), '--no-open']
      : ['--profile', 'dev', '--port', String(PORT), '--no-open']
    dsh = spawn(cmd, args, {
      cwd: ROOT,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    started.push(dsh)
    const sink = await import('node:fs').then((fs) => fs.createWriteStream(LOG))
    dsh.stdout.pipe(sink, { end: false })
    dsh.stderr.pipe(sink, { end: false })
  }

  await waitFor(isListening, 30000, '3090 listener')

  let startupUrl = `${BASE}/`
  if (dsh) {
    const tokenUrl = await waitFor(async () => {
      const text = await readFile(LOG, 'utf8').catch(() => '')
      const match = text.match(URL_RE)
      return match ? match[0] : null
    }, 30000, 'signed startup URL')
    startupUrl = tokenUrl
  } else {
    notes.push('3090 was already running; token URL not available. Using root URL. The page may require an existing session cookie.')
  }
  console.log(`[dev-3090] startup URL: ${startupUrl.replace(/token=[^&]+/, 'token=***')}`)

  const browser = await chromium.launch({
    executablePath: EDGE,
    headless: true,
    args: ['--disable-gpu', '--no-sandbox'],
  })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)

  const pageErrors = []
  const consoleErrors = []
  page.on('pageerror', (err) => pageErrors.push(String(err)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  const results = []
  function check(name, ok, detail = '') {
    results.push({ name, ok, detail })
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
  }

  try {
    await page.goto(startupUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })

    // Signed token exchange may navigate; wait for the app shell.
    await page.waitForTimeout(2500)

    const title = await page.title()
    check('DSH dev page loaded', !!title && !/unauthorized/i.test(title), `title=${title}`)

    const bodyText = await page.locator('body').innerText().catch(() => '')
    const isConnectPage = /连接到此 Host|输入登录令牌|配对设备|pairing/i.test(bodyText)
    check('token exchange succeeded', !isConnectPage,
      isConnectPage ? 'landed on DSH connect/login page; signed startup token missing or rejected' : `body length=${bodyText.length}`)
    if (isConnectPage) {
      await page.screenshot({ path: path.join(OUT, 'connect-page.png'), fullPage: true })
      throw new Error('token exchange failed; see connect-page.png and dsh.log')
    }
    check('app shell rendered', bodyText.length > 20, `body length=${bodyText.length}`)

    // Wait for the SPA to hydrate; a title-only page is not enough.
    await page.waitForTimeout(2000)
    const hydratedText = await page.locator('body').innerText().catch(() => '')
    console.log(`[dev-3090] body: ${JSON.stringify(hydratedText.slice(0, 500))}`)

    // Create a new session if no session is active yet (hero screen has no
    // header capsule until a session exists).
    const toggle = page.locator('[data-dshwe-toggle]').first()
    if ((await toggle.count()) === 0) {
      const newChat = page.getByRole('button', { name: /新建会话|New chat/i }).last()
      if ((await newChat.count()) > 0) {
        await newChat.click({ timeout: 5000 }).catch((err) => notes.push(`new session click failed: ${err.message}`))
        await page.waitForTimeout(2000)
      }
    }
    // Wait for the capsule to mount (session header renders after create).
    await page.waitForSelector('[data-dshwe-toggle]', { timeout: 8000 }).catch(() => {})
    const toggleCount = await page.locator('[data-dshwe-toggle]').count()
    if (toggleCount > 0) {
      await page.locator('[data-dshwe-toggle]').first()
        .click({ timeout: 5000 })
        .catch((err) => notes.push(`toggle click failed: ${err.message}`))
      await page.waitForTimeout(700)
    }
    const popup = page.locator('[data-dshwe-popup]').first()
    const popupVisible = (await popup.count()) > 0
    check('file-pop drawer opens', popupVisible, `capsule count=${toggleCount}`)

    if (popupVisible) {
      const tabs = page.getByRole('tab')
      const tabCount = await tabs.count()
      check('panel tabs rendered', tabCount >= 3, `tabs=${tabCount}`)

      const names = []
      for (let i = 0; i < tabCount; i++) names.push((await tabs.nth(i).innerText()).trim())
      check('files/preview/settings tabs present',
        names.some((n) => /文件|Files/.test(n)) &&
        names.some((n) => /预览|Preview/.test(n)) &&
        names.some((n) => /设置|Settings/.test(n)),
        names.join(','))

      await page.screenshot({ path: path.join(OUT, 'panel.png'), fullPage: true })
    }

    await page.screenshot({ path: path.join(OUT, 'page.png'), fullPage: true })

    check('no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | ') || 'none')
    check('no console errors', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | ') || 'none')
  } finally {
    await context.close().catch(() => {})
    await browser.close().catch(() => {})
    if (dsh && !dsh.killed) {
      dsh.kill()
      // Kill the node child too (dsh.cmd spawns it on Windows).
      await sleep(300)
    }
  }

  // Force-exit after the report is written. The DSH child can keep inherited
  // stdio handles open even after kill, which would otherwise hang the runner.
  const report = {
    startedAt: new Date().toISOString(),
    startupUrl: startupUrl.replace(/token=[^&]+/, 'token=***'),
    results,
    notes,
    pageErrors,
    consoleErrors,
  }
  await writeFile(path.join(OUT, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8')

  const failed = results.filter((r) => !r.ok)
  if (failed.length) {
    console.error(`\n${failed.length} dev-profile check(s) failed. Report: ${path.join(OUT, 'report.json')}`)
    process.exitCode = 1
  } else {
    console.log(`\nAll dev-profile checks passed. Report: ${path.join(OUT, 'report.json')}`)
  }
  process.exit(process.exitCode ?? 0)
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
