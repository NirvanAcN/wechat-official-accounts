# wechat-pub

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org)

> **Note:** The GitHub repository is `NirvanAcN/wechat-official-accounts` while the npm/CLI package name remains `wechat-pub`.

> Scrape WeChat Official Account articles via MCP server or CLI. Based on the approach used by [vikiboss/60s](https://github.com/vikiboss/60s).

## Features

- **Search accounts** — Find any WeChat Official Account by name
- **Manage subscriptions** — Add, remove, list configured accounts
- **Search articles** — Browse recent articles from an account
- **Fetch & parse** — Extract title, author, cover, content (plain text + markdown), sections
- **Extract news items** — Pull numbered/bulleted headings from articles
- **MCP server** — Integrate with AI agents (Claude Desktop, etc.)
- **CLI tool** — Direct command-line usage

## Quick Start

```bash
npm install -g wechat-pub

# Set credentials (see below)
export WECHAT_TOKEN=your_token
export WECHAT_COOKIE=your_cookie

# Search for an account
wechat-pub search-account "36氪"

# Fetch an article (no token needed)
wechat-pub fetch-article "https://mp.weixin.qq.com/s/xxxxx"
```

Or install from source:

```bash
git clone https://github.com/NirvanAcN/wechat-official-accounts.git
cd wechat-official-accounts
npm install && npm run build
cp .env.example .env   # Edit with your credentials
```

## Getting Credentials

Some operations (account search, article search) require a valid session token and cookie from [mp.weixin.qq.com](https://mp.weixin.qq.com). Article fetching works without credentials.

1. Log in to [mp.weixin.qq.com](https://mp.weixin.qq.com)
2. Open DevTools (F12) → Network tab
3. Navigate to **新建群发 → 图文消息 → 搜索任一公众号**
4. Find the `appmsg` request → copy `token` from URL and `Cookie` header

Credentials expire every 24–72 hours. Set them via environment variables or a `.env` file:

```bash
WECHAT_TOKEN=your_token
WECHAT_COOKIE=your_cookie
```

> **Security:** Never commit `.env` or credentials to version control. Rotate expired cookies promptly. Only access accounts and content you are authorized to use. Comply with WeChat's terms of service and applicable laws.

## Installation

```bash
npm install
npm run build
```

Requires Node.js >= 18.

## CLI Usage

```bash
# Account management
wechat-pub list-accounts
wechat-pub add-account "公众号名" "fakeId" "[wechatId]"
wechat-pub remove-account "fakeId"
wechat-pub search-account "关键词"

# Article operations (search-account/search-articles need token+cookie)
wechat-pub search-articles "fakeId" "[query]" [count]
wechat-pub fetch-article "https://mp.weixin.qq.com/s/xxxxx"
wechat-pub extract-news "https://mp.weixin.qq.com/s/xxxxx"
```

Or via npm scripts:

```bash
npm run cli -- list-accounts
npm run cli -- fetch-article "https://mp.weixin.qq.com/s/xxxxx"
```

## MCP Server

### Run

```bash
npm start
```

### Claude Desktop Config

```json
{
  "mcpServers": {
    "wechat-pub": {
      "command": "node",
      "args": ["/absolute/path/to/wechat-pub/dist/index.js"],
      "env": {
        "WECHAT_TOKEN": "your_token",
        "WECHAT_COOKIE": "your_cookie"
      }
    }
  }
}
```

### Tools

| Tool | Auth | Description |
|------|------|-------------|
| `list_accounts` | No | List all configured accounts |
| `add_account` | No | Add account (name, fakeId, wechatId) |
| `remove_account` | No | Remove account by fakeId |
| `search_account` | Yes | Search accounts by keyword |
| `search_articles` | Yes | Search articles by fakeId + keyword |
| `fetch_article` | No | Fetch & parse article (URL must be from WeChat domains) |
| `extract_news` | No | Extract numbered/bulleted item headings from article |

### fetch_article Response

```json
{
  "title": "Article Title",
  "author": "Author Name",
  "cover": "https://mmbiz.qpic.cn/...",
  "publishTime": null,
  "content": "**Section Title**\nSection text...",
  "textContent": "Section Title\nSection text...",
  "sections": [{ "title": "Section Title", "content": "Section text" }]
}
```

- `content` — Markdown-ish (section titles in `**bold**`)
- `textContent` — Pure plain text
- `publishTime` — Best-effort extraction, may be `null`

### extract_news Markers

Supported: `1.`, `1、`, `1)`, `1）`, `（1）`, `●`, `◆`, `■`, `▸`, `►`

Items shorter than 5 characters are filtered. Output preserves original article order.

## Configuration

Accounts are stored in a JSON config file at a user-writable location:

- **macOS/Linux:** `~/.config/wechat-pub/config.json` (or `$XDG_CONFIG_HOME/wechat-pub/config.json` if set)
- **Windows:** `%APPDATA%\wechat-pub\config.json`

The file format is:

```json
{
  "accounts": [
    {
      "name": "每天60秒知天下",
      "fakeId": "MzIxNzczMjE0OQ==",
      "wechatId": "zhitx365"
    }
  ]
}
```

Override config path with `WECHAT_CONFIG_PATH` environment variable. The parent directory is created automatically if it doesn't exist.

## Development

```bash
npm run dev        # Run MCP server with tsx (hot reload)
npm run cli --     # Run CLI with tsx
```

### Project Structure

```
src/
  index.ts       # MCP server entry point
  cli.ts         # CLI entry point
  wechat.ts      # WeChat API service (searchbiz, list_ex, fetch)
  parser.ts      # HTML article parser (cheerio)
  constants.ts   # Config management, types
```

## Testing

```bash
npm test
```

Tests cover: parser extraction, marker formats, DOM dedup, ancestor/sibling filtering, min length boundaries.

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Security

See [SECURITY.md](SECURITY.md) for responsible-use guidelines and how to report vulnerabilities.

## Code of Conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
