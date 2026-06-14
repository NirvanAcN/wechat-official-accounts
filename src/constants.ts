import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

export const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'

export interface WeChatAccount {
  name: string
  fakeId: string
  wechatId?: string
}

export function getDefaultConfigPath(platform?: string, xdgConfigHome?: string, appdata?: string): string {
  const plat = platform || process.platform
  let configDir: string
  if (plat === 'win32') {
    const appdataDir = appdata || process.env.APPDATA
    configDir = appdataDir
      ? path.join(appdataDir, 'wechat-pub')
      : path.join(os.homedir(), 'AppData', 'Roaming', 'wechat-pub')
  } else {
    configDir = path.join(xdgConfigHome || process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'wechat-pub')
  }
  return path.join(configDir, 'config.json')
}

export function getConfigPath(): string {
  return process.env.WECHAT_CONFIG_PATH || getDefaultConfigPath(process.platform, process.env.XDG_CONFIG_HOME)
}

export const CONFIG_PATH = getConfigPath()

export function loadAccounts(): WeChatAccount[] {
  const configPath = getConfigPath()
  if (!fs.existsSync(configPath)) return []
  const raw = fs.readFileSync(configPath, 'utf-8')
  let data: any
  try {
    data = JSON.parse(raw)
  } catch (e: any) {
    throw new Error(`Failed to parse config.json: ${e.message}`)
  }
  if (!data || !Array.isArray(data.accounts)) {
    throw new Error('config.json has invalid structure: expected { accounts: [...] }')
  }
  return data.accounts
}

export function saveAccounts(accounts: WeChatAccount[]): void {
  const configPath = getConfigPath()
  const data = { accounts }
  const configDir = path.dirname(configPath)
  fs.mkdirSync(configDir, { recursive: true })
  fs.writeFileSync(configPath, JSON.stringify(data, null, 2), 'utf-8')
}

export function addAccount(account: WeChatAccount): 'added' | 'exists' {
  const accounts = loadAccounts()
  const exists = accounts.find(a => a.fakeId === account.fakeId)
  if (exists) return 'exists'
  accounts.push(account)
  saveAccounts(accounts)
  return 'added'
}

export function removeAccount(fakeId: string): boolean {
  const accounts = loadAccounts()
  const filtered = accounts.filter(a => a.fakeId !== fakeId)
  if (filtered.length < accounts.length) {
    saveAccounts(filtered)
    return true
  }
  return false
}
