import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

describe('getDefaultConfigPath', () => {
  it('uses XDG_CONFIG_HOME when set', async () => {
    const { getDefaultConfigPath } = await import('./constants.js')
    const xdgDir = '/custom/xdg'
    const result = getDefaultConfigPath('linux', xdgDir)
    expect(result).toBe(path.join(xdgDir, 'wechat-pub', 'config.json'))
  })

  it('defaults to ~/.config on non-Windows when XDG_CONFIG_HOME not set', async () => {
    const { getDefaultConfigPath } = await import('./constants.js')
    const result = getDefaultConfigPath('linux')
    expect(result).toBe(path.join(os.homedir(), '.config', 'wechat-pub', 'config.json'))
  })

  it('defaults to ~/.config on macOS', async () => {
    const { getDefaultConfigPath } = await import('./constants.js')
    const result = getDefaultConfigPath('darwin')
    expect(result).toBe(path.join(os.homedir(), '.config', 'wechat-pub', 'config.json'))
  })

  it('uses APPDATA on Windows when available', async () => {
    const { getDefaultConfigPath } = await import('./constants.js')
    const result = getDefaultConfigPath('win32', undefined, '/custom/appdata')
    expect(result).toBe(path.join('/custom/appdata', 'wechat-pub', 'config.json'))
  })

  it('falls back to ~/.config/AppData/Roaming on Windows without APPDATA', async () => {
    const { getDefaultConfigPath } = await import('./constants.js')
    const result = getDefaultConfigPath('win32')
    expect(result).toBe(path.join(os.homedir(), 'AppData', 'Roaming', 'wechat-pub', 'config.json'))
  })
})

describe('saveAccounts / loadAccounts with override path', () => {
  const envBackup = { ...process.env }

  afterEach(() => {
    process.env = { ...envBackup }
  })

  it('creates parent directory and reads from override path', async () => {
    const tmpDir = path.join(os.tmpdir(), `test-config-${Date.now()}`)
    const configPath = path.join(tmpDir, 'sub', 'config.json')
    process.env.WECHAT_CONFIG_PATH = configPath

    vi.resetModules()
    const { saveAccounts, loadAccounts } = await import('./constants.js')

    const accounts = [{ name: 'Test', fakeId: 'abc123' }]
    saveAccounts(accounts)

    expect(fs.existsSync(configPath)).toBe(true)
    const loaded = loadAccounts()
    expect(loaded).toEqual(accounts)

    fs.rmSync(tmpDir, { recursive: true, force: true })
  })
})
