export const REMINDER_HOUR = 20
export const REMINDER_MINUTE = 30

/** 今日から7日分の通知日時。今日は夕ごはん記録済み、または時刻を過ぎていれば除く */
export function reminderTimes(now: Date, dinnerLoggedToday: boolean): Date[] {
  const times: Date[] = []
  for (let i = 0; i < 7; i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, REMINDER_HOUR, REMINDER_MINUTE)
    if (i === 0 && (dinnerLoggedToday || at <= now)) continue
    times.push(at)
  }
  return times
}
