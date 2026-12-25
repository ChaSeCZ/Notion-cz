'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const vm = require('node:vm')
const { buildVersion } = require('../lib/server/build-version.cjs')
const env = {
  VERCEL: '1', VERCEL_ENV: 'production', VERCEL_GIT_COMMIT_SHA: 'a'.repeat(40),
  VERCEL_DEPLOYMENT_ID: 'dpl_FixtureDeployment01', PRIVATE: 'not-for-output'
}
const now = new Date('2026-01-01T01:00:00.000Z')
const build = (values, state = 'verified') => buildVersion({ ...env, ...values }, () => state, now)
const src = name => readFileSync(name, 'utf8')
function invoke(manifest, method = 'GET', query = {}) {
  const context = { __NOTION_CZ_BUILD__: manifest }
  vm.runInNewContext(src('pages/api/version.js').replace('export const', 'const').replace('export default ', ''), context)
  const res = {
    headers: {},
    setHeader(name, v) { this.headers[name] = v },
    status(code) { this.code = code; return this },
    end(body) { this.body = body }
  }
  context.version({ method, query }, res)
  return res
}

test('compiled version is fixed, minimal and unique for a rebuild of the same commit', () => {
  const v = build({})
  assert.equal(v.builtAt, now.toISOString())
  assert.equal(v.revision, env.VERCEL_GIT_COMMIT_SHA)
  assert.ok(Object.isFrozen(v))
  assert.notEqual(build({ VERCEL_DEPLOYMENT_ID: 'dpl_FixtureDeployment02' }).buildId, v.buildId)
  assert.equal(build({ VERCEL_ENV: 'preview' }).environment, 'preview')
  for (const state of ['unknown', 'modified']) assert.equal(build({}, state).sourceIntegrity, state)
  for (const values of [{ VERCEL: '' }, { VERCEL_ENV: 'other' }, { VERCEL_TARGET_ENV: 'test' },
    { VERCEL_GIT_COMMIT_SHA: '0'.repeat(40) }, { VERCEL_GIT_COMMIT_SHA: 'abcdef12' },
    { VERCEL_DEPLOYMENT_ID: '../x' }]) assert.equal(build(values), null)
  assert.equal(invoke(null).code, 503)
})

test('GET echoes only a bounded nonce, never exposes the deployment identifier or other configuration', () => {
  const nonce = 'f'.repeat(32)
  const r = invoke(build({}), 'GET', { nonce })
  assert.equal(r.code, 200)
  assert.deepEqual(JSON.parse(r.body), { ...build({}), nonce, status: 'ok' })
  assert.doesNotMatch(r.body, /dpl_|not-for-output|VERCEL_|PRIVATE|Users/)
  assert.equal(invoke(build({})).body, invoke(build({})).body)
  for (const name of ['Cache-Control', 'CDN-Cache-Control', 'Vercel-CDN-Cache-Control']) {
    assert.match(r.headers[name], /no-store/)
  }
})

test('HEAD has no body, unsupported methods and malformed inputs are rejected without caching', () => {
  const head = invoke(build({}), 'HEAD')
  assert.equal(head.code, 200)
  assert.equal(head.body, undefined)
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
    const r = invoke(build({}), method)
    assert.equal(r.code, 405)
    assert.match(r.headers['Cache-Control'], /no-store/)
  }
  for (const query of [{ nonce: ['a'.repeat(32)] }, { nonce: 'bad' }, { path: 'anything' }]) {
    assert.equal(invoke(build({}), 'GET', query).code, 400)
  }
})

test('production cache fix deletes only the requested key and its expiry', () => {
  let data = JSON.stringify({ a: 1, a_expire_time: 3, b: 4 })
  const mock = { existsSync: () => true, readFileSync: () => data, writeFileSync: (_, v) => { data = v } }
  const ctx = { fs: mock, require: () => ({ resolve: () => 'virtual' }) }
  vm.runInNewContext(src('lib/cache/local_file_cache.js').replace(/^import .*$/m, '')
    .replace('export default FileCache', '').replaceAll('export function', 'function'), ctx)
  ctx.delCache('a')
  assert.deepEqual(JSON.parse(data), { b: 4 })
})

test('invalid cached data is evicted and retried once, invalid source data is never accepted', async () => {
  const code = src('lib/db/SiteDataApi.js')
  const good = { siteInfo: {}, allPages: [] }
  let calls = 0, evicted = 0
  const ctx = {
    console: { log() {} }, getOrSetDataWithCache: () => ++calls === 1 ? {} : good,
    delCacheData: () => evicted++, fetchNotionPageBlocks: async () => null
  }
  vm.runInNewContext(code.slice(code.indexOf('async function getSiteDataByPageId'), code.indexOf('async function getNotice')), ctx)
  const run = () => ctx.getSiteDataByPageId({ pageId: 'mock' })
  assert.equal(await run(), good)
  assert.deepEqual([calls, evicted], [2, 1])
  ctx.getOrSetDataWithCache = () => ({})
  await assert.rejects(run, /Invalid Notion/)
  assert.equal(evicted, 2)
  ctx.getOrSetDataWithCache = (_, load) => load()
  await assert.rejects(run, /Unable to fetch/)
})

test('request adapter retains production options and uses only server settings', async () => {
  let options
  const ctx = {
    NotionLibrary: class { constructor(value) { options = value } async getPage() { return true } },
    BLOG: {}, process: { env: {}, cwd: () => '.' }, path: { resolve: () => '' }, RateLimiter: class {}
  }
  vm.runInNewContext(src('lib/db/notion/getNotionAPI.js').replace(/^import .*$/gm, '').split('export const')[0], ctx)
  assert.equal(await ctx.callNotion('getPage'), true)
  assert.ok(options.ofetchOptions.headers.accept)
  assert.equal(options.authToken, null)
  assert.equal(options.activeUser, null)
})
