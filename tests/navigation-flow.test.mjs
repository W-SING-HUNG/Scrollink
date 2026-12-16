// Follow actual links from the compiled public pages to the account service.
// This exercises the same SSR dispatcher and forms as the site with a synthetic
// inbox. Layout, on-device interaction and native downloads need separate checks.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pilot, register, email, makePassword} from './fixture.mjs'
import {bindDeskBrand} from '../product/client/workbench.js'

const markup = html => html.replace(/<(style|script|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
const destinations = html => [...markup(html).matchAll(/<a\b[^>]*\shref="([^"]+)"/gi)].map(m => m[1])
const header = html => markup(html).match(/<header\b[^>]*>([\s\S]+?)<\/header>/i)?.[1] ?? ''

async function follow(browser, from, target) {
  const href = destinations(from.html).find(path => path === target)
  assert.ok(href, 'Missing link to ' + target)
  const page = await browser.request(href.split('#')[0])
  assert.equal(page.status, 200, 'Cannot open ' + target)
  return page
}

async function session(t) {
  const f = await pilot()
  t.after(() => f.site.close())
  return {f, browser:f.browser()}
}

function brandReturnURL(workspace) {
  // Exercise the same binding as the hosted application without coupling
  // this flow to a bundled script's local names or source formatting.
  const body = markup(workspace.html)
  assert.ok(/<a\b[^>]*id="desk-brand"/.test(body))
  const runtime = body.match(/<html\b[^>]*data-runtime="([^"]+)"/)?.[1]
  const link = {setAttribute(key, value) { this[key] = value }}
  bindDeskBrand(link, runtime)
  assert.equal(link.href, '/')
  assert.equal(link.target, '_top')
  assert.match(link['aria-label'], /官网/)
  return link.href
}

test('Navigation · a standalone workspace cannot link to the local file system root', () => {
  const link = {setAttribute(key, value) { this[key] = value }}
  bindDeskBrand(link, 'offline')
  assert.equal(link.href, undefined)
})

test('Navigation · from the actual demo and signup links to the workspace, home and logout', async t => {
  const {f,browser} = await session(t)
  const landing = await browser.request('/')
  assert.equal(landing.status, 200)
  const sample = await follow(browser, landing, '/demo')
  const signIn = await follow(browser, sample, '/login')
  assert.ok(destinations(signIn.html).includes('/signup'))
  assert.equal(f.messages.length, 0)

  await register(f, browser, email, makePassword())
  const desk = await browser.request('/app')
  assert.equal(desk.status, 200)
  assert.ok(desk.html.includes('data-runtime="site"'))
  const member = await browser.request(brandReturnURL(desk))
  assert.equal(member.status, 200)
  assert.ok(destinations(header(member.html)).includes('/account'))
  const reentry = await follow(browser, member, '/app')
  assert.ok(reentry.html.includes('data-runtime="site"'))

  const account = await follow(browser, member, '/account')
  const confirmation = await follow(browser, account, '/logout')
  assert.ok(confirmation.html.includes('action="/auth/logout"'))
  const result = await browser.post('logout')
  assert.equal(result.status, 303)
  assert.equal(result.location, '/login')
  const finished = await browser.request(result.location)
  const guest = await follow(browser, finished, '/')
  assert.ok(destinations(header(guest.html)).includes('/login'))
  assert.ok(!destinations(guest.html).includes('/app'))
  assert.equal((await browser.request('/app')).location, '/login')
  assert.equal(f.messages.length, 1)
  assert.deepEqual(f.events, [])
})

test('Navigation · one identity action on each public header before and after sign-in', async t => {
  const {f,browser} = await session(t)
  for (const loggedIn of [false,true]) {
    if (loggedIn) await register(f, browser, email, makePassword())
    for (const path of ['/', '/examples', '/help', '/privacy']) {
      const page = await browser.request(path)
      assert.equal(page.status, 200)
      const links = destinations(header(page.html))
      const action = loggedIn ? (path === '/' ? '/account' : '/app') : '/login'
      assert.deepEqual([...links].sort(), ['/', '/examples', '/help', action].sort(), path)
      const target = await follow(browser, page, action)
      if (action === '/app') assert.ok(target.html.includes('data-runtime="site"'))
      if (action === '/login') assert.ok(target.html.includes('action="/auth/identify"'))
      if (action === '/account') assert.ok(destinations(target.html).includes('/app'))
    }
  }
  assert.equal(f.messages.length, 1)
  assert.deepEqual(f.events, [])
})
