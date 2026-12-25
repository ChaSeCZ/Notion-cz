import BLOG from '@/blog.config'
import { siteConfig } from '@/lib/config'
import Redis from 'ioredis'

export const redisClient = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL) : {}

const cacheTime = Math.trunc(
  siteConfig('NEXT_REVALIDATE_SECOND', BLOG.NEXT_REVALIDATE_SECOND) * 1.5
)

export async function getCache(key) {
  try {
    const data = await redisClient.get(key)
    return data ? JSON.parse(data) : null
  } catch {
    console.error(`redisClient读取失败`)
  }
}

export async function setCache(key, data, customCacheTime) {
  try {
    await redisClient.set(
      key,
      JSON.stringify(data),
      'EX',
      customCacheTime || cacheTime
    )
  } catch {
    console.error(`redisClient写入失败`)
  }
}

export async function delCache(key) {
  try {
    await redisClient.del(key)
  } catch {
    console.error(`redisClient删除失败`)
  }
}

export default { getCache, setCache, delCache }
