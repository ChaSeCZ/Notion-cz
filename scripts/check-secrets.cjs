#!/usr/bin/env node
'use strict'

// Read index blobs, including partially staged files. Never print matched text.
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const git = (...args) => execFileSync('git', args, {
  maxBuffer: 64 * 1024 * 1024,
  stdio: ['pipe', 'pipe', 'pipe']
})
const blocked = /(?:^|\/)(?:\.env(?!\.example$)[^/]*|\.vercel|\.netrc|\.npmrc\.local|\.?[^/]*-oauth|\.oauth|\.cache|\.next|\.turbo|logs?|private|secrets|\.notion-api-lock|data\.json|[^/]*context_input\.json|id_(?:rsa|ed25519).*|(?:credentials|service-account)[^/]*\.json|[^/]*\.secrets\.[^/]*|[^/]+\.(?:pem|key|p12|pfx|sqlite[^/]*|db|sql(?:\.gz)?|dump|bak|log(?:\..*)?|zip|tar(?:\.gz)?|tgz|7z|rar))(?:\/|$)/i
const rules = [
  ['private key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/],
  ['service token', /\b(?:gh[pousr]_|github_pat_|glpat-|ntn_|secret_|sk-|sk_live_|xox[baprs]-|AKIA|ASIA|AIza|vercel_)[\w-]{16,}/],
  ['signed token', /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/],
  ['authorization', /\b(?:Bearer|Basic)\s+[A-Za-z0-9+_./=-]{12,}/i],
  ['connection string', /\b(?:mongodb(?:\+srv)?|rediss?|postgres(?:ql)?|mysql|mssql|amqps?|https?):\/\/[^/\s'"]{0,150}:[^/\s'"]{1,250}@/i],
  ['public secret', /\bNEXT_PUBLIC_\w*(?:SECRET|API_KEY|CLIENT_SECRET|PRIVATE_KEY|ADMIN_APP_KEY|SECRET_KEY|WEBMENTION_TOKEN|NOTION_TOKEN_V2|ACCESS_TOKEN|DATABASE_URL|REDIS_URL)\b/],
  ['literal credential', /\b[\w.-]{0,64}(?:token(?:_v2)?|secret(?:_key)?|api_?key|admin_app_key|app_?key|password|passwd|private_?key|ai_summary_key|database_url|redis_url|_authToken)['"]?\s*[:=]\s*(?:process\.env\.\w+\s*\|\|\s*)?['"\x60](?!\$\{)(?!password['"])[^'"\x60\r\n]{3,}['"\x60]/i],
  ['environment credential', /^\s*(?:#\s*)?(?:export\s+)?[\w-]*(?:token(?:_v2)?|secret(?:_key)?|api_?key|app_?key|password|private_key|ai_summary_key|database_url|redis_url)\s*=[ \t]*(?!process\.env\.|os\.getenv\(|null\b|false\b|true\b|undefined\b)[a-z0-9_+/.-]{6,}/im],
  ['Notion source ID', /\bNOTION_PAGE_ID['"]?\s*[:=]\s*(?:process\.env\.NOTION_PAGE_ID\s*\|\|\s*)?['"]?(?:\w+:)?[a-f0-9-]{32,}/i]
]

function check(name, bytes) {
  if (blocked.test(name)) return 'private path'
  if (/^\.env\.example$/i.test(name) && /^\s*#?\s*[\w.-]+\s*=[ \t]*\S/m.test(bytes.toString())) {
    return 'nonempty template'
  }
  const text = bytes.toString('utf8')
  for (const [label, pattern] of rules) {
    const match = pattern.exec(text)
    if (match) return label + ' (line ' + text.slice(0, match.index).split('\n').length + ')'
  }
}

function main(mode) {
  if (!['--staged', '--all', '--working'].includes(mode)) throw Error()
  const staged = mode === '--staged'
    ? new Set(git('diff', '--cached', '--no-renames', '--name-only', '--diff-filter=ACMT', '-z').toString().split('\0'))
    : null
  const paths = mode === '--working'
    ? git('ls-files', '-z', '--cached', '--others', '--exclude-standard')
    : git('ls-files', '--stage', '-z')
  const entries = []
  for (const record of paths.toString().split('\0').filter(Boolean)) {
    if (mode === '--working') {
      if (fs.existsSync(record)) entries.push({ name: record })
      continue
    }
    const tab = record.indexOf('\t')
    const [type, oid, stage] = record.slice(0, tab).split(' ')
    const name = record.slice(tab + 1)
    if (stage !== '0') throw Error()
    if (staged && !staged.has(name)) continue
    if (type === '160000') throw Error()
    entries.push({ name, oid })
  }
  let failed = false
  function inspect(name, bytes) {
    const why = check(name, bytes)
    if (why) {
      const safe = rules.some(([, re]) => re.test(name)) ? '[redacted]' : JSON.stringify(name)
      console.error(safe + ' — ' + why)
      failed = true
    }
  }
  if (mode === '--working') {
    for (const { name } of entries) {
      inspect(name, fs.lstatSync(name).isSymbolicLink() ? Buffer.from(fs.readlinkSync(name)) : fs.readFileSync(name))
    }
  } else if (entries.length) {
    const data = execFileSync('git', ['cat-file', '--batch'], {
      input: entries.map(e => e.oid + '\n').join(''),
      maxBuffer: 128 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe']
    })
    let pos = 0
    for (const { name, oid } of entries) {
      const end = data.indexOf(10, pos)
      const [id, type, size] = data.toString('ascii', pos, end).split(' ')
      if (id !== oid || type !== 'blob' || !/^\d+$/.test(size)) throw Error()
      pos = end + 1
      inspect(name, data.subarray(pos, pos + Number(size)))
      pos += Number(size) + 1
    }
    if (pos !== data.length) throw Error()
  }
  console.log('Security scan ' + mode + ' · ' + entries.length + ' files')
  if (failed) process.exitCode = 1
}

module.exports = { check }
if (require.main === module) {
  try {
    main(process.argv[2] || '--staged')
  } catch {
    console.error('Security scan incomplete. Check Git index, paths and batch size.')
    process.exitCode = 2
  }
}
