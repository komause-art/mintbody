import type { DailyRecord } from '../types'
import { createEmptyRecord } from './storage'

export interface HealthDay {
  steps?: number
  weight?: number
  sleepMinutes?: number
  healthExerciseMinutes?: number
}

/** 取り込んだ値を記録に重ねる。手で入れた体重は上書きしない。変化がなければ同じオブジェクトを返す */
export function mergeHealth(
  records: Record<string, DailyRecord>,
  days: Record<string, HealthDay>,
): Record<string, DailyRecord> {
  let next = records
  for (const [date, day] of Object.entries(days)) {
    const current = next[date] ?? createEmptyRecord(date)
    const patch: HealthDay = {}
    for (const key of ['steps', 'sleepMinutes', 'healthExerciseMinutes'] as const) {
      const value = day[key]
      if (value !== undefined && value > 0 && value !== current[key]) patch[key] = Math.round(value)
    }
    if (current.weight === undefined && day.weight !== undefined && day.weight >= 20 && day.weight <= 300) {
      patch.weight = Math.round(day.weight * 10) / 10
    }
    if (Object.keys(patch).length === 0) continue
    next = { ...next, [date]: { ...current, ...patch } }
  }
  return next
}
