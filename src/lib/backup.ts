import type { AppState } from '../types'

const LAST_KEY = 'mintbody_last_backup'
const SNOOZE_KEY = 'mintbody_backup_snooze'
const DAY = 86_400_000

function read(key: string): number {
  try {
    return Number(localStorage.getItem(key)) || 0
  } catch {
    return 0
  }
}

function write(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    // 保存できない端末では、次回も案内が出るだけ
  }
}

export const markBackupDone = () => write(LAST_KEY, Date.now())
export const snoozeBackupReminder = () => write(SNOOZE_KEY, Date.now() + 3 * DAY)

export function isBackupDue(recordDays: number, last: number, snoozeUntil: number, now: number): boolean {
  if (now < snoozeUntil) return false
  return last ? now - last >= 7 * DAY : recordDays >= 3
}

export function shouldRemindBackup(state: AppState): boolean {
  if (state.isSampleData) return false
  return isBackupDue(Object.keys(state.records).length, read(LAST_KEY), read(SNOOZE_KEY), Date.now())
}
