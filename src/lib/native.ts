/** Androidアプリでだけ使う機能。Web版では isNativeApp が false になり呼ばれない */
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Health } from '@capgo/capacitor-health'
import type { HealthDataType } from '@capgo/capacitor-health'
import { toDateKey } from './dates'
import type { HealthDay } from './healthMerge'
import { reminderTimes } from './reminders'

export const isNativeApp = Capacitor.isNativePlatform()

const HEALTH_TYPES: HealthDataType[] = ['steps', 'weight', 'sleep', 'workouts']
const REMINDER_KEY = 'mintbody_reminder'

/** 1つでも許可されていれば、許可された項目だけ取り込む */
async function allowedTypes(ask: boolean): Promise<HealthDataType[]> {
  const availability = await Health.isAvailable()
  if (!availability.available) throw new Error('ヘルスコネクトが使えません。インストールと更新を確認してください。')
  const options = { read: HEALTH_TYPES }
  const status = ask ? await Health.requestAuthorization(options) : await Health.checkAuthorization(options)
  return status.readAuthorized
}

export async function readHealth(ask: boolean): Promise<{ days: Record<string, HealthDay>; allowed: number; stepsAllowed: boolean }> {
  const allowed = await allowedTypes(ask)
  const now = new Date()
  const startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).toISOString()
  const endDate = now.toISOString()
  const days: Record<string, HealthDay> = {}
  const day = (iso: string) => (days[toDateKey(new Date(iso))] ??= {})
  // 1項目の失敗で、ほかの項目が取り込めなくならないようにする
  const tasks: Promise<void>[] = []

  if (allowed.includes('steps')) {
    tasks.push(
      Health.queryAggregated({ dataType: 'steps', startDate, endDate, bucket: 'day' }).then(({ samples }) => {
        for (const s of samples) day(s.startDate).steps = s.value
      }),
    )
  }
  if (allowed.includes('weight')) {
    tasks.push(
      Health.readSamples({ dataType: 'weight', startDate, endDate, limit: 200, ascending: true }).then(({ samples }) => {
        for (const s of samples) day(s.endDate).weight = s.value // 同じ日は後の値
      }),
    )
  }
  // 睡眠と運動は、複数のアプリが同じものを書くことがあるので、記録元ごとの合計の最大を使う
  const bySource = (field: 'sleepMinutes' | 'healthExerciseMinutes', items: { date: string; source: string; minutes: number }[]) => {
    const sums = new Map<string, number>()
    for (const item of items) {
      const key = `${toDateKey(new Date(item.date))}|${item.source}`
      sums.set(key, (sums.get(key) ?? 0) + item.minutes)
    }
    for (const [key, minutes] of sums) {
      const date = key.slice(0, 10)
      const target = (days[date] ??= {})
      target[field] = Math.max(target[field] ?? 0, minutes)
    }
  }
  if (allowed.includes('sleep')) {
    tasks.push(
      Health.readSamples({ dataType: 'sleep', startDate, endDate, limit: 500 }).then(({ samples }) =>
        bySource('sleepMinutes', samples.map((s) => ({ date: s.endDate, source: s.sourceId ?? '', minutes: s.value }))),
      ),
    )
  }
  if (allowed.includes('workouts')) {
    tasks.push(
      Health.queryWorkouts({ startDate, endDate, limit: 200 }).then(({ workouts }) =>
        bySource('healthExerciseMinutes', workouts.map((x) => ({ date: x.startDate, source: x.sourceId ?? '', minutes: x.duration / 60 }))),
      ),
    )
  }

  const results = await Promise.allSettled(tasks)
  if (results.length > 0 && results.every((r) => r.status === 'rejected')) {
    throw new Error('健康データを読み取れませんでした。')
  }
  return { days, allowed: allowed.length, stepsAllowed: allowed.includes('steps') }
}

export function isReminderOn(): boolean {
  return localStorage.getItem(REMINDER_KEY) === 'on'
}

/** 予約し直す。アプリを7日開かなければ通知は止まる */
export async function scheduleReminders(dinnerLoggedToday: boolean): Promise<void> {
  await LocalNotifications.cancel({ notifications: [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id })) })
  if (!isReminderOn()) return
  await LocalNotifications.schedule({
    notifications: reminderTimes(new Date(), dinnerLoggedToday).map((at, i) => ({
      id: i + 1,
      title: 'MintBody',
      body: '夕ごはんの記録を忘れずに',
      schedule: { at, allowWhileIdle: true },
    })),
  })
}

/** 通知が許可されなければ false */
export async function setReminderOn(on: boolean, dinnerLoggedToday: boolean): Promise<boolean> {
  if (on && (await LocalNotifications.requestPermissions()).display !== 'granted') return false
  localStorage.setItem(REMINDER_KEY, on ? 'on' : 'off')
  await scheduleReminders(dinnerLoggedToday)
  return true
}

const INSTALL_KEY = 'mintbody_install_id'

/** 再インストールすると localStorage が消えるので、インストールごとに別の値になる */
function installId(): string {
  let id = localStorage.getItem(INSTALL_KEY)
  if (!id) {
    id = Math.random().toString(36).slice(2, 6)
    localStorage.setItem(INSTALL_KEY, id)
  }
  return id
}

/**
 * 端末の「ドキュメント/MintBody」に保存し、実際のファイル名を返す。アプリを消しても残る。
 * Androidは前のインストールが作った同名ファイルを上書きできないので、失敗したら別名で保存する。
 */
export async function writeBackupFile(filename: string, json: string): Promise<string> {
  const write = async (name: string) => {
    await Filesystem.writeFile({
      path: `MintBody/${name}`,
      data: json,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
      recursive: true,
    })
    return name
  }
  try {
    return await write(filename)
  } catch {
    return write(filename.replace(/\.json$/, `-${installId()}.json`))
  }
}

/** 戻るボタン。handler が false を返したらアプリを閉じる */
export function onBackButton(handler: () => boolean): () => void {
  const listener = CapApp.addListener('backButton', () => {
    if (!handler()) void CapApp.exitApp()
  })
  return () => void listener.then((l) => l.remove())
}
