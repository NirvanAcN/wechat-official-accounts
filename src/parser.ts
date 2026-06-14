import * as cheerio from 'cheerio'
import type { AnyNode, Element } from 'domhandler'

export interface ParsedArticle {
  title: string
  content: string
  textContent: string
  cover: string | null
  author: string | null
  publishTime: string | null
  sections: ArticleSection[]
}

export interface ArticleSection {
  title: string
  content: string
}

function collectText(el: AnyNode, $: cheerio.CheerioAPI): string {
  const texts: string[] = []
  $(el).contents().each((_, child) => {
    if (child.type === 'text') {
      const t = $(child).text().trim()
      if (t) texts.push(t)
    } else if (child.type === 'tag') {
      texts.push(collectText(child, $))
    }
  })
  return texts.join(' ')
}

function cleanText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

function dedupWords(raw: string): string {
  const words = raw.split(/\s+/)
  const half = Math.floor(words.length / 2)
  if (half > 0 && words.slice(0, half).join(' ') === words.slice(half).join(' ')) {
    return words.slice(0, half).join(' ')
  }
  return raw
}

export function parseArticleHtml(html: string): ParsedArticle {
  const $ = cheerio.load(html)

  const title = $('h1.rich_media_title').text().trim() ||
    $('#activity-name').text().trim() ||
    $('h2.rich_media_title').text().trim()

  const authorRaw =
    $('#js_author_name').text().trim() ||
    $('meta[name="author"]').attr('content')?.trim() ||
    $('span.rich_media_meta_text').first().text().trim() ||
    null
  const author = authorRaw ? dedupWords(cleanText(authorRaw)) : null

  const publishTime =
    $('em#publish_time').text().trim() ||
    $('span#publish_time').text().trim() ||
    null

  const cover =
    $('img.rich_media_cover_img').attr('data-src') ||
    $('img.rich_media_cover_img').attr('src') ||
    $('meta[property="og:image"]').attr('content') ||
    $('meta[property="twitter:image"]').attr('content') ||
    null

  const contentEl = $('#js_content')
  const sections: ArticleSection[] = []

  function walkElements(el: AnyNode) {
    if (el.type !== 'tag') return
    const $el = $(el)
    const tag = (el as Element).tagName

    if (tag === 'h2' || tag === 'h3') {
      const text = collectText(el, $).trim()
      if (text) sections.push({ title: text, content: '' })
      return
    }

    if (tag === 'section' || tag === 'p' || tag === 'div') {
      const hasBlockChildren = $el.children('section, p, div, h2, h3').length > 0
      if (hasBlockChildren) {
        $el.children().each((_, child) => walkElements(child))
        return
      }
    }

    const text = collectText(el, $).trim()
    if (!text) return

    if ($el.find('strong, b').length > 0 || $el.is('strong, b')) {
      const titleText = $el.is('strong, b') ? text : $el.find('strong, b').first().text().trim()
      if (titleText) sections.push({ title: titleText, content: '' })
    } else if (sections.length > 0 && sections[sections.length - 1].content === '') {
      sections[sections.length - 1].content = text
    } else {
      sections.push({ title: '', content: text })
    }
  }

  contentEl.children().each((_, el) => walkElements(el))

  const content = sections
    .map(s => s.title ? `**${s.title}**\n${s.content}` : s.content)
    .filter(t => t.trim())
    .join('\n\n')

  const textContent = sections
    .map(s => s.title ? `${s.title}\n${s.content}` : s.content)
    .filter(t => t.trim())
    .join('\n\n')

  return { title, content, textContent, cover, author, publishTime, sections }
}

const MIN_ITEM_LENGTH = 5
const MARKER_RE = /^\d+[\.\、\)\）]|^\（\d+\）|^[●◆■▸►]/

export function extractNewsItems(html: string): string[] {
  const $ = cheerio.load(html)
  const contentEl = $('#js_content')

  const candidates: { cleaned: string; el: AnyNode }[] = []

  contentEl.find('p, li, span').each((_, el) => {
    const $el = $(el)
    const text = $el.text().trim()
    if (!text || text.length <= MIN_ITEM_LENGTH) return
    if (text.includes('公众号') || text.includes('关注')) return
    if (!MARKER_RE.test(text)) return

    const hasNumberedChild = $el.children().filter((_, child) => {
      const childText = $(child).text().trim()
      return MARKER_RE.test(childText)
    }).length > 0

    let cleaned: string
    if (hasNumberedChild) {
      const directText = $el.contents().filter((_, child) => child.type === 'text')
        .map((_, child) => $(child).text()).get().join(' ').trim()
      cleaned = directText.replace(/^[\d\.\、\)\）\s]+|^\（\d+\）\s*|^[●◆■▸►\s]+/, '').trim()
      if (!cleaned) {
        cleaned = text.replace(/^[\d\.\、\)\）\s]+|^\（\d+\）\s*|^[●◆■▸►\s]+/, '').trim()
      }
    } else {
      cleaned = text.replace(/^[\d\.\、\)\）\s]+|^\（\d+\）\s*|^[●◆■▸►\s]+/, '').trim()
    }

    if (cleaned) candidates.push({ cleaned, el })
  })

  const byLength = [...candidates].sort((a, b) => a.cleaned.length - b.cleaned.length)

  const accepted: { cleaned: string; el: AnyNode }[] = []

  for (const c of byLength) {
    const cEl = $(c.el)

    const isDescendantOfAccepted = accepted.some(a => {
      return cEl.parents().filter((_, p) => p === a.el).length > 0
    })
    if (isDescendantOfAccepted) continue

    const isAncestorOfAccepted = accepted.some(a => {
      return $(a.el).parents().filter((_, p) => p === c.el).length > 0
    })
    if (isAncestorOfAccepted) continue

    const parent = cEl.parent()[0]
    if (parent) {
      const redundantSibling = accepted.some(a => {
        const aEl = $(a.el)
        return aEl.parent()[0] === parent &&
          a.cleaned !== c.cleaned &&
          (c.cleaned.startsWith(a.cleaned) || a.cleaned.startsWith(c.cleaned))
      })
      if (redundantSibling) continue
    }

    accepted.push(c)
  }

  const result: string[] = []
  for (const c of candidates) {
    if (!accepted.some(a => a.el === c.el)) continue
    result.push(c.cleaned)
  }

  return result
}
