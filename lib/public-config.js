// Notion CONFIG, including INLINE_CONFIG, is delivered to the browser.
const privateName = /(?:SECRET|PASSWORD|ACCESS_TOKEN|REFRESH_TOKEN|AUTH_TOKEN|API_KEY|PRIVATE_KEY|DATABASE_URL|REDIS_URL|NOTION_ACTIVE_USER|NOTION_TOKEN_V2|ALGOLIA_ADMIN_APP_KEY|AI_SUMMARY_KEY|WEBMENTION_TOKEN|VERCEL_OIDC_TOKEN)$/i

export function publicConfig(value) {
  if (Array.isArray(value)) return value.map(publicConfig)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !privateName.test(key) && !['__proto__', 'prototype', 'constructor'].includes(key))
      .map(([key, item]) => [key, publicConfig(item)])
  )
}
