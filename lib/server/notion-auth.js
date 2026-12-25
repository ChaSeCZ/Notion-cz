import axios from 'axios'

// Server only. Never return the exchange response or an Axios error to the browser.
export async function notionAuthResult(code) {
  const { OAUTH_CLIENT_ID: id, OAUTH_CLIENT_SECRET: secret, OAUTH_REDIRECT_URI: uri } = process.env
  if (!id || !secret || !uri || typeof code !== 'string' || !code) return '无效请求'

  try {
    const response = await axios.post(
      'https://api.notion.com/v1/oauth/token',
      { grant_type: 'authorization_code', code, redirect_uri: uri },
      {
        auth: { username: id, password: secret },
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        maxRedirects: 0,
        timeout: 10000
      }
    )
    return response.status === 200 && response.data?.access_token ? '成功了' : '请求失败'
  } catch {
    return '请求失败'
  }
}

export async function notionAuthRedirect(query, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  const msg = await notionAuthResult(query.code)
  return '/auth/result?' + new URLSearchParams({ msg }).toString()
}
