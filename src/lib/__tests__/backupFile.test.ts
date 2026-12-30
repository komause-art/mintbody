import { beforeEach, describe, expect, it, vi } from 'vitest'
import { writeBackupFile } from '../native'

const writeFile = vi.hoisted(() => vi.fn())
vi.mock('@capacitor/filesystem', () => ({ Filesystem: { writeFile }, Directory: {}, Encoding: {} }))

describe('バックアップの保存', () => {
  beforeEach(() => {
    writeFile.mockReset()
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    })
  })
  it('書けるときは指定の名前で保存する', async () => {
    await expect(writeBackupFile('a.json', '{}')).resolves.toBe('a.json')
  })
  it('前のインストールのファイルを上書きできないときは別名で保存する', async () => {
    writeFile.mockRejectedValueOnce(new Error('EACCES'))
    const name = await writeBackupFile('a.json', '{}')
    expect(name).toMatch(/^a-\w+\.json$/)
    expect(writeFile.mock.calls[1][0].path).toBe(`MintBody/${name}`)
  })
  it('別名でも書けなければ失敗にする', async () => {
    writeFile.mockRejectedValue(new Error('EACCES'))
    await expect(writeBackupFile('a.json', '{}')).rejects.toThrow()
  })
})
