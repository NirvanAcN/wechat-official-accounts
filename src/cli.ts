#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { WeChatService } from './wechat.js'
import { parseArticleHtml, extractNewsItems } from './parser.js'
import { loadAccounts, addAccount, removeAccount } from './constants.js'

// Load .env synchronously before reading env vars
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const envPath = path.resolve(__dirname, '..', '.env')
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf-8').split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx === -1) continue
    const key = trimmed.slice(0, eqIdx).trim()
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '')
    if (!(key in process.env)) process.env[key] = val
  }
}

const WECHAT_TOKEN = process.env.WECHAT_TOKEN || ''
const WECHAT_COOKIE = process.env.WECHAT_COOKIE || ''

const WECHAT_DOMAINS = ['mp.weixin.qq.com', 'weixin.qq.com', 'mp.weixinbridge.com']

const usage = `
Usage: wechat-pub <command> [args]

Account Management:
  list-accounts                       List configured accounts
  add-account <name> <fakeId> [wid]   Add an account
  remove-account <fakeId>             Remove an account
  search-account <keyword>            Search accounts by name

Article Operations:
  search-articles <fakeId> [query] [count]  Search articles
  fetch-article <url>                       Fetch & parse article
  extract-news <url>                        Extract news items
`

function assertWechatCredentials() {
  if (!WECHAT_TOKEN || !WECHAT_COOKIE) {
    console.error('Error: WECHAT_TOKEN and WECHAT_COOKIE required. Set them in .env or export.')
    process.exit(1)
  }
}

function assertWechatUrl(url: string) {
  try {
    const host = new URL(url).hostname
    if (!WECHAT_DOMAINS.includes(host)) {
      console.error(`Error: URL must be from WeChat domains (${WECHAT_DOMAINS.join(', ')}). Got: ${host}`)
      process.exit(1)
    }
  } catch {
    console.error(`Error: Invalid URL: ${url}`)
    process.exit(1)
  }
}

function parseCount(raw: string | undefined): number {
  if (!raw) return 6
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 1 || n > 50) {
    console.error(`Error: count must be an integer between 1 and 50, got: ${raw}`)
    process.exit(1)
  }
  return n
}

async function searchAccount(keyword: string) {
  assertWechatCredentials()

  const sp = new URLSearchParams({
    action: 'search_biz',
    scene: '1',
    begin: '0',
    count: '10',
    query: keyword,
    token: WECHAT_TOKEN,
    lang: 'zh_CN',
    f: 'json',
    ajax: '1',
  })

  const url = `https://mp.weixin.qq.com/cgi-bin/searchbiz?${sp.toString()}`
  const response = await fetch(url, {
    headers: {
      Cookie: WECHAT_COOKIE,
      'X-Requested-With': 'XMLHttpRequest',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36',
    },
  })

  const data = await response.json() as {
    base_resp: { ret: number; err_msg: string }
    list: { fakeid: string; nickname: string; alias: string; signature: string }[]
  }

  if (data?.base_resp?.ret !== 0) {
    console.error(`Error: ${data?.base_resp?.err_msg}`)
    process.exit(1)
  }

  const accounts = (data.list || []).map(a => ({
    fakeId: a.fakeid,
    name: a.nickname,
    wechatId: a.alias,
    signature: a.signature,
  }))

  console.log(JSON.stringify({ count: accounts.length, accounts }, null, 2))
}

async function searchArticles(fakeId: string, query: string, count: number) {
  assertWechatCredentials()

  const service = new WeChatService(WECHAT_TOKEN, WECHAT_COOKIE)
  const result = await service.searchPosts({ fakeId, query, count })

  if (!result.isOK) {
    console.error(`Error: ${result.error}`)
    process.exit(1)
  }

  const posts = result.posts.map(p => ({
    title: p.title.replace(/<\/?em>/g, ''),
    link: p.link,
    author: p.author_name,
    cover: p.cover,
    createTime: new Date(p.create_time * 1000).toISOString(),
    updateTime: new Date(p.update_time * 1000).toISOString(),
  }))

  console.log(JSON.stringify({ count: result.count, posts }, null, 2))
}

async function fetchArticle(url: string) {
  assertWechatUrl(url)
  const service = new WeChatService(WECHAT_TOKEN, WECHAT_COOKIE)
  const html = await service.fetchArticle(url)
  const parsed = parseArticleHtml(html)
  console.log(JSON.stringify(parsed, null, 2))
}

async function extractNews(url: string) {
  assertWechatUrl(url)
  const service = new WeChatService(WECHAT_TOKEN, WECHAT_COOKIE)
  const html = await service.fetchArticle(url)
  const items = extractNewsItems(html)
  console.log(JSON.stringify({ newsCount: items.length, news: items }, null, 2))
}

async function main() {
  const args = process.argv.slice(2)
  const cmd = args[0]

  if (!cmd || cmd === '--help' || cmd === '-h') {
    console.log(usage)
    return
  }

  switch (cmd) {
    case 'list-accounts': {
      const accounts = loadAccounts()
      if (accounts.length === 0) {
        console.log('No accounts configured. Use add-account to add one.')
      } else {
        console.log(JSON.stringify(accounts, null, 2))
      }
      break
    }
    case 'add-account': {
      const [, name, fakeId, wechatId] = args
      if (!name || !fakeId) {
        console.error('Usage: wechat-pub add-account <name> <fakeId> [wechatId]')
        process.exit(1)
      }
      const result = addAccount({ name, fakeId, wechatId })
      if (result === 'exists') {
        console.log(`Account with fakeId "${fakeId}" already exists.`)
      } else {
        console.log(`Account "${name}" added.`)
      }
      break
    }
    case 'remove-account': {
      const fakeId = args[1]
      if (!fakeId) {
        console.error('Usage: wechat-pub remove-account <fakeId>')
        process.exit(1)
      }
      const removed = removeAccount(fakeId)
      console.log(removed ? 'Account removed.' : 'Account not found.')
      break
    }
    case 'search-account': {
      const keyword = args[1]
      if (!keyword) {
        console.error('Usage: wechat-pub search-account <keyword>')
        process.exit(1)
      }
      await searchAccount(keyword)
      break
    }
    case 'search-articles': {
      const fakeId = args[1]
      if (!fakeId) {
        console.error('Usage: wechat-pub search-articles <fakeId> [query] [count]')
        process.exit(1)
      }
      const query = args[2] || ''
      const count = parseCount(args[3])
      await searchArticles(fakeId, query, count)
      break
    }
    case 'fetch-article': {
      const url = args[1]
      if (!url) {
        console.error('Usage: wechat-pub fetch-article <url>')
        process.exit(1)
      }
      await fetchArticle(url)
      break
    }
    case 'extract-news': {
      const url = args[1]
      if (!url) {
        console.error('Usage: wechat-pub extract-news <url>')
        process.exit(1)
      }
      await extractNews(url)
      break
    }
    default:
      console.error(`Unknown command: ${cmd}`)
      console.log(usage)
      process.exit(1)
  }
}

main().catch(err => {
  console.error(err.message)
  process.exit(1)
})
