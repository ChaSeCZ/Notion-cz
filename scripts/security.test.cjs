'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { check } = require('./check-secrets.cjs')
const fs = require('node:fs')
const vm = require('node:vm')

test('private paths including forced adds and nested files', () => {
  for (const name of ['.env.local', 'nested/.env', 'secrets/a', '.test-oauth/skill.log',
    'logs/id', 'test_context_input.json', 'data.json', '.vercel/project.json',
    '.notion-api-lock', 'client.pem', 'backup.sqlite', 'backup.sql.gz', 'dump.zip']) {
    assert.ok(check(name, Buffer.alloc(0)), name)
  }
  assert.equal(check('.env.example', Buffer.from('NOTION_PAGE_ID=\n# REDIS_URL=\n')), undefined)
  assert.ok(check('.env.example', Buffer.from('# EXAMPLE=filled')))
})

test('tokens, URIs, public secrets and literal fallbacks', () => {
  const dummy = 'a'.repeat(38)
  for (const value of [
    'ntn_' + dummy, 'ghp_' + dummy, 'Bearer ' + dummy,
    'redis://' + 'user:' + dummy + '@localhost',
    '-----BEGIN ' + 'PRIVATE KEY-----',
    'OAUTH_CLIENT_' + 'SECRET=' + dummy,
    'NOTION_PAGE_' + 'ID=' + dummy,
    'const client' + 'Secret = ' + JSON.stringify(dummy),
    'process.env.NEXT_PUBLIC_' + 'COMMENT_GITALK_CLIENT_SECRET',
    'tok' + 'en: process.env.TOKEN || ' + JSON.stringify(dummy)
  ]) assert.ok(check('src/config.js', Buffer.from(value)))
  assert.equal(check('src/config.js', Buffer.from('token: process.env.NOTION_TOKEN_V2 || null')), undefined)
})

test('nested public configuration excludes secrets, preserves public fields', async () => {
  const source = fs.readFileSync('lib/public-config.js', 'utf8')
  const { publicConfig } = await import('data:text/javascript,' + encodeURIComponent(source))
  const data = { TITLE: 'site', INLINE_CONFIG: [{ REDIS_URL: 'x', THEME: 'hexo' }], OAUTH_CLIENT_SECRET: 'x' }
  assert.deepEqual(publicConfig(data), { TITLE: 'site', INLINE_CONFIG: [{ THEME: 'hexo' }] })
})

test('OAuth success, failure and missing settings return fixed status only', async () => {
  const source = fs.readFileSync('lib/server/notion-auth.js', 'utf8')
    .replace("import axios from 'axios'", '').replaceAll('export async', 'async')
  const env = {}
  let calls = 0
  const axios = { post: async () => {
    if (calls++ > 0) throw new Error('private-error')
    return { status: 200, data: { access_token: 'x', owner: 'private-user' } }
  } }
  const context = vm.createContext({ process: { env }, axios, URLSearchParams, console: {} })
  vm.runInContext(source, context)
  const headers = {}
  const res = { setHeader: (k, v) => { headers[k] = v } }
  const run = async () => decodeURIComponent(await context.notionAuthRedirect({ code: 'private-code' }, res))
  assert.equal(await run(), '/auth/result?msg=无效请求')
  assert.equal(calls, 0)
  Object.assign(env, { OAUTH_CLIENT_ID: 'x', OAUTH_CLIENT_SECRET: 'x', OAUTH_REDIRECT_URI: 'x' })
  assert.equal(await run(), '/auth/result?msg=成功了')
  assert.equal(await run(), '/auth/result?msg=请求失败')
  assert.equal(headers['Cache-Control'], 'private, no-store')
  assert.equal(headers['Referrer-Policy'], 'no-referrer')
})
