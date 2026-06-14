import { USER_AGENT } from './constants.js'

export interface PostItem {
  aid: string
  appmsgid: number
  author_name: string
  cover: string
  create_time: number
  digest: string
  link: string
  title: string
  update_time: number
}

export interface FetchPostsResult {
  isOK: boolean
  posts: PostItem[]
  count: number
  error: string | null
}

export interface SearchOptions {
  fakeId?: string
  query?: string
  begin?: number
  count?: number
}

export class WeChatService {
  private token: string
  private cookie: string

  constructor(token: string, cookie: string) {
    this.token = token
    this.cookie = cookie
  }

  private get headers() {
    const sp = new URLSearchParams({
      t: 'media/appmsg_edit_v2',
      action: 'edit',
      isNew: '1',
      type: '10',
      token: this.token,
      lang: 'zh_CN',
      timestamp: Date.now().toString(),
    })

    return {
      Cookie: this.cookie,
      'X-Requested-With': 'XMLHttpRequest',
      Referer: `https://mp.weixin.qq.com/cgi-bin/appmsg?${sp.toString()}`,
      'User-Agent': USER_AGENT,
    }
  }

  async searchPosts(options: SearchOptions): Promise<FetchPostsResult> {
    const { fakeId, query = '', begin = 0, count = 6 } = options

    if (!fakeId) {
      throw new Error('fakeId is required')
    }

    const sp = new URLSearchParams({
      action: 'list_ex',
      fakeid: fakeId,
      query,
      begin: begin.toString(),
      count: count.toString(),
      type: '9',
      need_author_name: '1',
      token: this.token,
      lang: 'zh_CN',
      f: 'json',
      ajax: '1',
    })

    const url = `https://mp.weixin.qq.com/cgi-bin/appmsg?${sp.toString()}`

    const response = await fetch(url, { headers: this.headers })

    if (response.status !== 200) {
      throw new Error(`fetch failed, status: ${response.status}`)
    }

    const data = (await response.json()) as {
      app_msg_cnt: number
      app_msg_list: PostItem[]
      base_resp: { ret: number; err_msg: string }
    }

    const isOK = data?.base_resp?.ret === 0

    return {
      isOK,
      posts: data?.app_msg_list || [],
      count: data?.app_msg_cnt || 0,
      error: isOK ? null : data?.base_resp?.err_msg ?? JSON.stringify(data?.base_resp || {}),
    }
  }

  async fetchArticle(url: string): Promise<string> {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
    })

    if (!response.ok) {
      throw new Error(`Failed to fetch article: ${response.status}`)
    }

    return response.text()
  }
}
