'use strict'
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { existsSync } = require('node:fs')

// The build may run from a CLI upload without Git metadata. Never infer clean
// provenance from a supplied SHA, the package version or the production flag.
function localIntegrity(revision) {
  if (!existsSync('.git')) return 'unknown'
  const git = (...args) => execFileSync('git', [
    '--no-optional-locks', '-c', 'core.fsmonitor=false', ...args
  ], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  try {
    if (git('rev-parse', 'HEAD') !== revision) return 'modified'
    return git('status', '--porcelain', '--untracked-files=normal') ? 'modified' : 'verified'
  } catch {
    return 'unknown'
  }
}

function buildVersion(env, inspect = localIntegrity, now = new Date()) {
  const revision = env.VERCEL_GIT_COMMIT_SHA
  const deployment = env.VERCEL_DEPLOYMENT_ID
  const environment = env.VERCEL_TARGET_ENV || env.VERCEL_ENV
  if (env.VERCEL !== '1' || !['production', 'preview', 'development'].includes(environment) ||
      !/^(?!0{40})[a-f0-9]{40}$/.test(revision || '') ||
      !/^dpl_[A-Za-z0-9]{10,64}$/.test(deployment || '')) return null
  return Object.freeze({
    schemaVersion: 1,
    service: 'notion-cz',
    revision,
    buildId: createHash('sha256').update('notion-cz/v1/' + deployment).digest('hex'),
    builtAt: now.toISOString(),
    environment,
    sourceIntegrity: inspect(revision)
  })
}
module.exports = { buildVersion }
