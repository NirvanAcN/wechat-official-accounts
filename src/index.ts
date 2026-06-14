import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { WeChatService } from './wechat.js'
import { parseArticleHtml, extractNewsItems } from './parser.js'
import { loadAccounts, addAccount, removeAccount } from './constants.js'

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

const wechatToken = process.env.WECHAT_TOKEN || ''
const wechatCookie = process.env.WECHAT_COOKIE || ''
const WECHAT_DOMAINS = ['mp.weixin.qq.com', 'weixin.qq.com', 'mp.weixinbridge.com']

function validateWechatUrl(url: string): string | null {
  try {
    const host = new URL(url).hostname
    if (!WECHAT_DOMAINS.includes(host)) {
      return `URL must be from WeChat domains (${WECHAT_DOMAINS.join(', ')}). Got: ${host}`
    }
  } catch {
    return `Invalid URL: ${url}`
  }
  return null
}

const server = new McpServer({
  name: 'wechat-pub',
  version: '1.0.0',
})

const wechatService = new WeChatService(wechatToken, wechatCookie)

// ========== Account Management ==========

server.tool(
  'list_accounts',
  'List all configured WeChat Official Account accounts',
  {},
  async () => {
    try {
      const accounts = loadAccounts()
      return {
        content: [{
          type: 'text' as const,
          text: accounts.length === 0
            ? 'No accounts configured. Use add_account to add one.'
            : JSON.stringify(accounts, null, 2),
        }],
      }
    } catch (e: any) {
      return {
        content: [{ type: 'text' as const, text: `Error: ${e.message}` }],
        isError: true,
      }
    }
  }
)

server.tool(
  'add_account',
  'Add a WeChat Official Account for article scraping',
  {
    name: z.string().describe('Account display name'),
    fakeId: z.string().describe('The fakeId from WeChat platform (e.g. MzIxNzczMjE0OQ==)'),
    wechatId: z.string().optional().describe('WeChat ID (optional)'),
  },
  async ({ name, fakeId, wechatId }) => {
    try {
      const result = addAccount({ name, fakeId, wechatId })
      return {
        content: [{
          type: 'text' as const,
          text: result === 'added'
            ? `Account "${name}" added successfully.`
            : `Account with fakeId "${fakeId}" already exists.`,
        }],
      }
    } catch (e: any) {
      return {
        content: [{ type: 'text' as const, text: `Error: ${e.message}` }],
        isError: true,
      }
    }
  }
)

server.tool(
  'remove_account',
  'Remove a configured WeChat Official Account by fakeId',
  {
    fakeId: z.string().describe('The fakeId of the account to remove'),
  },
  async ({ fakeId }) => {
    try {
      const removed = removeAccount(fakeId)
      return {
        content: [{
          type: 'text' as const,
          text: removed ? 'Account removed.' : 'Account not found.',
        }],
      }
    } catch (e: any) {
      return {
        content: [{ type: 'text' as const, text: `Error: ${e.message}` }],
        isError: true,
      }
    }
  }
)

server.tool(
  'search_account',
  'Search for WeChat Official Accounts by name',
  {
    keyword: z.string().describe('Search keyword (account name)'),
  },
  async ({ keyword }) => {
    if (!wechatToken || !wechatCookie) {
      return {
        content: [{
          type: 'text' as const,
          text: 'Error: WECHAT_TOKEN and WECHAT_COOKIE required.',
        }],
        isError: true,
      }
    }

    try {
      const sp = new URLSearchParams({
        action: 'search_biz',
        scene: '1',
        begin: '0',
        count: '10',
        query: keyword,
        token: wechatToken,
        lang: 'zh_CN',
        f: 'json',
        ajax: '1',
      })

      const url = `https://mp.weixin.qq.com/cgi-bin/searchbiz?${sp.toString()}`

      const response = await fetch(url, {
        headers: {
          Cookie: wechatCookie,
          'X-Requested-With': 'XMLHttpRequest',
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36',
        },
      })

      const data = await response.json() as {
        base_resp: { ret: number; err_msg: string }
        list: { fakeid: string; nickname: string; alias: string; signature: string }[]
      }

      if (data?.base_resp?.ret !== 0) {
        return {
          content: [{
            type: 'text' as const,
            text: `Error: ${data?.base_resp?.err_msg}`,
          }],
          isError: true,
        }
      }

      const accounts = (data.list || []).map(a => ({
        fakeId: a.fakeid,
        name: a.nickname,
        wechatId: a.alias,
        signature: a.signature,
      }))

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ count: accounts.length, accounts }, null, 2),
        }],
      }
    } catch (e: any) {
      return {
        content: [{
          type: 'text' as const,
          text: `Error: ${e.message}`,
        }],
        isError: true,
      }
    }
  }
)

// ========== Article Operations ==========

server.tool(
  'search_articles',
  'Search articles from a WeChat Official Account',
  {
    fakeId: z.string().describe('The fakeId of the account'),
    query: z.string().optional().describe('Search keyword'),
    count: z.number().int().min(1).max(50).optional().describe('Number of results (1-50, default 6)'),
  },
  async ({ fakeId, query, count }) => {
    if (!wechatToken || !wechatCookie) {
      return {
        content: [{
          type: 'text' as const,
          text: 'Error: WECHAT_TOKEN and WECHAT_COOKIE required.',
        }],
        isError: true,
      }
    }

    try {
      const result = await wechatService.searchPosts({
        fakeId,
        query,
        count: count || 6,
      })

      if (!result.isOK) {
        return {
          content: [{
            type: 'text' as const,
            text: `Error: ${result.error}`,
          }],
          isError: true,
        }
      }

      const posts = result.posts.map(p => ({
        title: p.title.replace(/<\/?em>/g, ''),
        link: p.link,
        author: p.author_name,
        cover: p.cover,
        createTime: new Date(p.create_time * 1000).toISOString(),
        updateTime: new Date(p.update_time * 1000).toISOString(),
      }))

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ count: result.count, posts }, null, 2),
        }],
      }
    } catch (e: any) {
      return {
        content: [{
          type: 'text' as const,
          text: `Error: ${e.message}`,
        }],
        isError: true,
      }
    }
  }
)

server.tool(
  'fetch_article',
  'Fetch and parse a WeChat article by URL',
  {
    url: z.string().url().describe('The article URL'),
  },
  async ({ url }) => {
    const urlErr = validateWechatUrl(url)
    if (urlErr) {
      return {
        content: [{ type: 'text' as const, text: `Error: ${urlErr}` }],
        isError: true,
      }
    }
    try {
      const html = await wechatService.fetchArticle(url)
      const parsed = parseArticleHtml(html)

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(parsed, null, 2),
        }],
      }
    } catch (e: any) {
      return {
        content: [{ type: 'text' as const, text: `Error: ${e.message}` }],
        isError: true,
      }
    }
  }
)

server.tool(
  'extract_news',
  'Extract news items from a WeChat article',
  {
    url: z.string().url().describe('The article URL'),
  },
  async ({ url }) => {
    const urlErr = validateWechatUrl(url)
    if (urlErr) {
      return {
        content: [{ type: 'text' as const, text: `Error: ${urlErr}` }],
        isError: true,
      }
    }
    try {
      const html = await wechatService.fetchArticle(url)
      const items = extractNewsItems(html)

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ newsCount: items.length, news: items }, null, 2),
        }],
      }
    } catch (e: any) {
      return {
        content: [{ type: 'text' as const, text: `Error: ${e.message}` }],
        isError: true,
      }
    }
  }
)

// ========== Start Server ==========

async function main() {
  const transport = new StdioServerTransport()
  await server.connect(transport)
  console.error('WeChat Pub MCP server running on stdio')
}

main().catch(console.error)
