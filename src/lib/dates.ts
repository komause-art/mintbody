const WEEKDAY_JA = ['日', '月', '火', '水', '木', '金', '土'] as const

export function toDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getTodayKey(): string {
  return toDateKey(new Date())
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function addDays(dateKey: string, delta: number): string {
  const dt = parseDateKey(dateKey)
  dt.setDate(dt.getDate() + delta)
  return toDateKey(dt)
}

export function diffDays(fromKey: string, toKey: string): number {
  const from = parseDateKey(fromKey)
  const to = parseDateKey(toKey)
  const ms = to.getTime() - from.getTime()
  return Math.round(ms / 86_400_000)
}

export function formatShortDate(dateKey: string): string {
  const dt = parseDateKey(dateKey)
  return `${dt.getMonth() + 1}/${dt.getDate()}`
}

export function formatDateJP(dateKey: string): string {
  const dt = parseDateKey(dateKey)
  const w = WEEKDAY_JA[dt.getDay()]
  return `${dt.getMonth() + 1}月${dt.getDate()}日 (${w})`
}

export function formatFullDateJP(dateKey: string): string {
  const dt = parseDateKey(dateKey)
  return `${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日`
}

export function formatNavDateLabel(dateKey: string, todayKey = getTodayKey()): string {
  if (dateKey === todayKey) return '今日'
  if (dateKey === addDays(todayKey, -1)) return '昨日'
  if (dateKey === addDays(todayKey, -2)) return '一昨日'
  return formatDateJP(dateKey)
}

export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const dt = parseDateKey(value)
  return !Number.isNaN(dt.getTime()) && toDateKey(dt) === value
}
