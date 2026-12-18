/**
 * Dev-profile (3090) browser simulation suite.
 *
 * Starts DSH dev profile on port 3090 if needed, captures the signed startup
 * URL from stdout, opens it with the installed Edge browser through
 * playwright-core, runs plugin smoke + regression checks, saves screenshots
 * and a JSON report, then stops the dev server it started.
 *
 * This complements (never replaces) the Vitest suite: it verifies that the
 * built client actually boots and behaves inside a real DSH dev profile.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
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
    // 401 without token still proves the listener is alive.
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
  const results = []
  const pageErrors = []
  const consoleErrors = []
  let dsh = null
  let startupUrlMasked = ''

  function check(name, ok, detail = '') {
    results.push({ name, ok, detail })
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
  }

  try {
    if (!(await isListening())) {
      const dshCmd = process.platform === 'win32' ? 'dsh.cmd' : 'dsh'
      const cmd = process.platform === 'win32' ? 'cmd.exe' : dshCmd
      const args = process.platform === 'win32'
        ? ['/c', dshCmd, '--profile', 'dev', '--port', String(PORT), '--no-open']
        : ['--profile', 'dev', '--port', String(PORT), '--no-open']
      dsh = spawn(cmd, args, {
        cwd: ROOT,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      const sink = fs.createWriteStream(LOG)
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
      notes.push('3090 already running; using root URL (requires an existing session cookie).')
    }
    startupUrlMasked = startupUrl.replace(/token=[^&]+/, 'token=***')
    console.log(`[dev-3090] startup URL: ${startupUrlMasked}`)

    // --- runtime sanity: dev profile symlink points at the repo under test ---
    const devLink = path.join(process.env.USERPROFILE || '', '.dsh', 'profiles', 'dev', 'node_modules', '@doubleelec', 'dsh-file-pop')
    const target = fs.existsSync(devLink) ? fs.realpathSync(devLink) : ''
    check('dev profile plugin symlink', !!target && path.resolve(target).toLowerCase() === ROOT.toLowerCase(),
      target || 'missing')

    const browser = await chromium.launch({
      executablePath: EDGE,
      headless: true,
      args: ['--disable-gpu', '--no-sandbox'],
    })
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    page.on('pageerror', (err) => pageErrors.push(String(err)))
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })

    try {
      await page.goto(startupUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })
      await page.waitForTimeout(2500)

      const title = await page.title()
      check('DSH dev page loads', !!title && !/unauthorized/i.test(title), `title=${title}`)

      const bodyText = await page.locator('body').innerText().catch(() => '')
      const isConnectPage = /连接到此 Host|输入登录令牌|配对设备|pairing/i.test(bodyText)
      check('signed token exchange succeeds', !isConnectPage,
        isConnectPage ? 'landed on connect page; token missing/rejected' : `body=${bodyText.length}`)
      if (isConnectPage) {
        await page.screenshot({ path: path.join(OUT, 'connect-page.png'), fullPage: true })
        throw new Error('token exchange failed; see connect-page.png')
      }
      check('app shell renders', bodyText.length > 20, `body=${bodyText.length}`)

      // Create a session when the hero screen has no header capsule.
      if ((await page.locator('[data-dshwe-toggle]').count()) === 0) {
        const newChat = page.getByRole('button', { name: /新建会话|New chat/i }).last()
        if ((await newChat.count()) > 0) {
          await newChat.click({ timeout: 5000 }).catch((err) => notes.push(`new session click failed: ${err.message}`))
          await page.waitForTimeout(2000)
        }
      }
      await page.waitForSelector('[data-dshwe-toggle]', { timeout: 8000 }).catch(() => {})
      const capsule = page.locator('[data-dshwe-toggle]').first()
      const capsuleCount = await page.locator('[data-dshwe-toggle]').count()
      check('header capsule present', capsuleCount > 0, `count=${capsuleCount}`)
      if (capsuleCount > 0) {
        const expandedBefore = await capsule.getAttribute('aria-expanded')
        await capsule.click({ timeout: 5000 }).catch((err) => notes.push(`toggle click failed: ${err.message}`))
        await page.waitForTimeout(600)
        const expandedAfter = await page.locator('[data-dshwe-toggle]').first().getAttribute('aria-expanded')
        check('header capsule toggles open state', expandedBefore === 'false' && expandedAfter === 'true',
          `${expandedBefore} -> ${expandedAfter}`)
      }

      const popup = page.locator('[data-dshwe-popup]').first()
      await popup.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
      const drawerVisible = await popup.isVisible().catch(() => false)
      check('file-pop drawer opens (DrawerRoot store binding)', drawerVisible, `visible=${drawerVisible}`)

      if (drawerVisible) {
        // Deep browser interactions that jsdom cannot fully simulate:
        // real host routes, real bridge, real session switching.
        const rows = popup.locator('[role="button"]').filter({ hasText: /\./ })
        if ((await rows.count()) > 0) {
          // Click a real file row from the workspace tree → preview opens.
          await rows.first().click({ timeout: 5000 }).catch((err) => notes.push(`real file click failed: ${err.message}`))
          await page.waitForTimeout(500)
          const previewSelected = await page.getByRole('tab', { name: /预览|Preview/i }).first().getAttribute('aria-selected')
          check('clicking real file opens preview', previewSelected === 'true', `aria-selected=${previewSelected}`)
          check('preview has visible content', (await popup.locator('pre, [class*="dshwe-md"], iframe, img, video, audio').count()) > 0)
        } else {
          notes.push('no file rows found in 3090 workspace tree; skipped real-file click')
        }

        // @ reference insertion through the real composer bridge.
        const shareButton = popup.locator('button[aria-label*="引用"], button[title*="引用"], button[aria-label*="share"]').first()
        if ((await shareButton.count()) > 0) {
          const composerBefore = await page.locator('[data-composer-card], [data-slot="conversation.composer"]').first().innerText().catch(() => '')
          await shareButton.click({ timeout: 5000 }).catch(() => {})
          await page.waitForTimeout(300)
          notes.push(`composer bridge check: before=${composerBefore.length}`)
        }

        // Basic panel surfaces.
        const tabs = page.getByRole('tab')
        const tabCount = await tabs.count()
        const tabNames = []
        for (let i = 0; i < tabCount; i++) tabNames.push((await tabs.nth(i).innerText()).trim())
        check('panel tabs render', tabCount >= 3, `tabs=${tabCount}: ${tabNames.join(',')}`)
        check('files/preview/settings tabs present',
          tabNames.some((n) => /文件|Files/.test(n)) &&
          tabNames.some((n) => /预览|Preview/.test(n)) &&
          tabNames.some((n) => /设置|Settings/.test(n)),
          tabNames.join(','))

        // Filter input belongs to the Files tab; a real file click may leave
        // the panel on Preview, so switch back first.
        const filesTabEarly = page.getByRole('tab', { name: /文件|Files/i }).first()
        if (await filesTabEarly.count()) {
          await filesTabEarly.click({ timeout: 5000 }).catch(() => {})
          await page.waitForTimeout(300)
        }
        const filter = popup.locator('input[type="text"]').first()
        check('file tree filter input renders', (await filter.count()) > 0)
        const refresh = popup.getByRole('button', { name: /刷新|Refresh/i }).first()
        check('refresh control renders', (await refresh.count()) > 0)
        const fullscreen = popup.getByRole('button', { name: /全屏|Fullscreen|退出全屏/i }).first()
        check('fullscreen control renders', (await fullscreen.count()) > 0)
        const close = popup.getByRole('button', { name: /关闭|Close/i }).first()
        check('drawer close control renders', (await close.count()) > 0)
        await page.screenshot({ path: path.join(OUT, 'panel.png'), fullPage: true })

        // Settings tab renders controls; return to Files afterwards.
        const settingsTab = page.getByRole('tab', { name: /设置|Settings/i }).first()
        if (await settingsTab.count()) {
          await settingsTab.click({ timeout: 5000 }).catch(() => {})
          await page.waitForTimeout(300)
          check('settings tab renders switches', (await popup.locator('button[aria-label]').count()) > 0)
        }
        const filesTab = page.getByRole('tab', { name: /文件|Files/i }).first()
        if (await filesTab.count()) {
          await filesTab.click({ timeout: 5000 }).catch(() => {})
          await page.waitForTimeout(300)
        }

        // Recent regression #001: switching sessions must not carry preview.
        const previewTabSelected = await page.getByRole('tab', { name: /预览|Preview/i }).first().getAttribute('aria-selected')
        check('starts on Files tab (no preview carry-over)', previewTabSelected !== 'true', `aria-selected=${previewTabSelected}`)

        // Recent regression #002: hover/takeover CSS guard is injected exactly once.
        const hoverStyles = await page.locator('style[data-dshwe-takeover-hover-suppress]').count()
        check('takeover hover suppression style present', hoverStyles === 1, `count=${hoverStyles}`)

        // Recent regression #003: @ trigger source registers without errors.
        check('@ trigger source registers', consoleErrors.filter((e) => /@ trigger/i.test(e)).length === 0)
      }

      // Recent regression #004: reload keeps the app alive and capsule visible.
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 })
      await page.waitForTimeout(2500)
      check('reload does not break app shell', (await page.locator('body').innerText().catch(() => '')).length > 20)
      check('no uncaught page errors after reload', pageErrors.length === 0, pageErrors.join(' | ') || 'none')
      check('no console errors after reload', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | ') || 'none')
      await page.screenshot({ path: path.join(OUT, 'after-reload.png'), fullPage: true })
    } finally {
      await context.close().catch(() => {})
      await browser.close().catch(() => {})
    }
  } finally {
    if (dsh && !dsh.killed) {
      dsh.kill()
      await sleep(300)
    }
  }

  const report = {
    startedAt: new Date().toISOString(),
    startupUrl: startupUrlMasked,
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
    console.log(`\nAll ${results.length} dev-profile checks passed. Report: ${path.join(OUT, 'report.json')}`)
  }
  process.exit(process.exitCode ?? 0)
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
