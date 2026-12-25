/* global __NOTION_CZ_BUILD__ */
// Replaced by the server compiler. No runtime environment, page data or Git.
const build = typeof __NOTION_CZ_BUILD__ === 'undefined' ? null : __NOTION_CZ_BUILD__

export const config = { api: { bodyParser: false } }

export default function version(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0, must-revalidate')
  res.setHeader('CDN-Cache-Control', 'no-store')
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Allow', 'GET, HEAD')
  if (!['GET', 'HEAD'].includes(req.method)) return res.status(405).end()
  const { nonce } = req.query
  if (Object.keys(req.query).some(key => key !== 'nonce') ||
      (nonce !== undefined && (typeof nonce !== 'string' || !/^[0-9a-f]{32}$/.test(nonce)))) {
    return res.status(400).end()
  }
  if (!build) return res.status(503).end()
  if (req.method === 'HEAD') return res.status(200).end()
  return res.status(200).end(JSON.stringify({ ...build, status: 'ok', nonce }))
}
