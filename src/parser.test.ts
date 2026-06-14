import { describe, it, expect } from 'vitest'
import { extractNewsItems } from './parser.js'

const nestedSectionHtml = `
<html><body>
<div id="js_content">
  <section>
    <span>1、打开终端，执行对应安装命令进行部署操作</span>
    <p>这里是详细说明文本，不应该被提取</p>
  </section>
  <section>
    <span>2、等待自动安装完成大约需要15分钟</span>
  </section>
  <section>
    <span>3、初始化配置文件设置默认参数即可</span>
  </section>
</div>
</body></html>
`

const duplicateTextHtml = `
<html><body>
<div id="js_content">
  <section>
    <p>1、第一条新闻标题内容比较长的版本</p>
  </section>
  <p>这里是正文段落不会被匹配</p>
  <section>
    <p>2、第二条新闻标题内容比较长的版本</p>
  </section>
</div>
</body></html>
`

const parentContainsChildHtml = `
<html><body>
<div id="js_content">
  <section>
    <span>1、安装步骤详细说明文档</span>
    <p>1、安装步骤详细说明文档的内容，这段文字更长一些</p>
  </section>
  <section>
    <span>2、配置参数详细说明文档</span>
    <p>2、配置参数详细说明文档的内容，这段文字更长一些</p>
  </section>
</div>
</body></html>
`

const mixedMarkersHtml = `
<html><body>
<div id="js_content">
  <p>● 第一项内容是这个标题比较长的内容</p>
  <p>● 第二项内容是这个标题比较长的内容</p>
  <p>● 第三项内容是这个标题比较长的内容</p>
  <p>这里是没有编号的正文内容</p>
</div>
</body></html>
`

const dualNumberingHtml = `
<html><body>
<div id="js_content">
  <p>1、外层标题是这个比较短的文本<span>1、内层标题说明不应赢这个更长</span></p>
  <p>2、第二个条目独立出现的内容比较长</p>
  <p>3、第三个条目独立出现的内容也比较长</p>
</div>
</body></html>
`

const multiSectionHtml = `
<html><body>
<div id="js_content">
  <section><p>1、外层标题是这个比较短的文本</p></section>
  <section><p><span>2、只有内层标题说明这个内容也比较长</span></p></section>
  <section><p>3、重复标题出现在第三个位置</p></section>
</div>
</body></html>
`

const sameTextDifferentPositionsHtml = `
<html><body>
<div id="js_content">
  <p>1、重复标题</p>
  <p>2、中间有个不同的标题内容比较长</p>
  <p>1、重复标题</p>
</div>
</body></html>
`

describe('extractNewsItems', () => {
  it('skips parent nodes that contain accepted child nodes', () => {
    const items = extractNewsItems(nestedSectionHtml)
    expect(items).toEqual([
      '打开终端，执行对应安装命令进行部署操作',
      '等待自动安装完成大约需要15分钟',
      '初始化配置文件设置默认参数即可',
    ])
    expect(items.every(item => !item.includes('详细说明文本'))).toBe(true)
  })

  it('preserves original DOM order', () => {
    const items = extractNewsItems(duplicateTextHtml)
    expect(items).toEqual([
      '第一条新闻标题内容比较长的版本',
      '第二条新闻标题内容比较长的版本',
    ])
  })

  it('filters long parent text, keeps short heading', () => {
    const items = extractNewsItems(parentContainsChildHtml)
    expect(items).toEqual([
      '安装步骤详细说明文档',
      '配置参数详细说明文档',
    ])
  })

  it('extracts bullet marker items', () => {
    const items = extractNewsItems(mixedMarkersHtml)
    expect(items).toEqual([
      '第一项内容是这个标题比较长的内容',
      '第二项内容是这个标题比较长的内容',
      '第三项内容是这个标题比较长的内容',
    ])
  })

  it('returns empty array when no numbered/bulleted items found', () => {
    const html = `
      <html><body>
      <div id="js_content">
        <p>这是一段普通正文，没有编号列表</p>
        <p>另一段普通正文</p>
      </div>
      </body></html>
    `
    const items = extractNewsItems(html)
    expect(items).toEqual([])
  })

  it('prefers block-level p over nested span when both have numbering', () => {
    const items = extractNewsItems(dualNumberingHtml)
    expect(items).toEqual([
      '外层标题是这个比较短的文本',
      '第二个条目独立出现的内容比较长',
      '第三个条目独立出现的内容也比较长',
    ])
  })

  it('does not let section containers filter out later items', () => {
    const items = extractNewsItems(multiSectionHtml)
    expect(items).toEqual([
      '外层标题是这个比较短的文本',
      '只有内层标题说明这个内容也比较长',
      '重复标题出现在第三个位置',
    ])
  })

  it('preserves same-text items at different DOM positions', () => {
    const items = extractNewsItems(sameTextDifferentPositionsHtml)
    expect(items).toEqual([
      '重复标题',
      '中间有个不同的标题内容比较长',
      '重复标题',
    ])
  })

  it('extracts bracket-style numbered items', () => {
    const html = `
      <html><body><div id="js_content">
        <p>1) 括号编号标题内容比较长</p>
        <p>1）全角括号编号标题内容比较长</p>
        <p>（1）中文括号编号标题内容比较长</p>
      </div></body></html>
    `
    const items = extractNewsItems(html)
    expect(items).toEqual([
      '括号编号标题内容比较长',
      '全角括号编号标题内容比较长',
      '中文括号编号标题内容比较长',
    ])
  })

  it('filters items shorter than MIN_ITEM_LENGTH', () => {
    const html = `
      <html><body><div id="js_content">
        <p>1、短</p>
        <p>2、正常标题内容比较长</p>
      </div></body></html>
    `
    const items = extractNewsItems(html)
    expect(items).toEqual(['正常标题内容比较长'])
  })
})
