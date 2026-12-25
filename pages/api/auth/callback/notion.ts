import type { NextApiRequest, NextApiResponse } from 'next'
import { notionAuthRedirect } from '@/lib/server/notion-auth'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!req.query.code) {
    return res.status(400).json({ error: 'Invalid request, code is missing' })
  }
  res.redirect(302, await notionAuthRedirect(req.query, res))
}
