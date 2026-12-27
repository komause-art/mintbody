import type { ConditionTag, DailyRecord, UserProfile } from '../types'
import { addDays, diffDays, formatShortDate, getTodayKey } from './dates'
import { round1 } from './metabolism'

export interface RoadmapPoint {
  date: string
  label: string
  actualWeight: number | null
  movingAvg7: number | null
  theoreticalWeight: number
  conditionTags: ConditionTag[]
  conditionScore?: number
  intakeKcal: number
  exerciseKcal: number
}

/**
 * Generates chart series with:
 * - actualWeight: single-day measurement (subtle thin line + dots)
 * - movingAvg7: rolling 7-day calendar average (bold line)
 * - theoreticalWeight: straight ideal line from profile.startDate/initialWeight to targetDate/targetWeight
 */
export function buildRoadmapSeries(
  records: Record<string, DailyRecord>,
  profile: UserProfile,
  rangeDays: 30 | 90 | 'all',
  todayKey = getTodayKey(),
): RoadmapPoint[] {
  const recordedDates = Object.keys(records).sort()
  const earliestRecord = recordedDates[0] ?? todayKey
  const startBase = earliestRecord < profile.startDate ? earliestRecord : profile.startDate

  let rangeStart = startBase
  if (rangeDays !== 'all') {
    const candidate = addDays(todayKey, -(rangeDays - 1))
    rangeStart = candidate > startBase ? candidate : startBase
  }

  const totalPlanDays = Math.max(1, diffDays(profile.startDate, profile.targetDate))
  const totalWeightDelta = profile.targetWeight - profile.initialWeight

  const numDays = Math.max(1, diffDays(rangeStart, todayKey) + 1)
  const points: RoadmapPoint[] = []

  for (let i = 0; i < numDays; i++) {
    const date = addDays(rangeStart, i)
    const rec = records[date]
    const actualWeight =
      rec && typeof rec.weight === 'number' && Number.isFinite(rec.weight)
        ? round1(rec.weight)
        : null

    // 7-day rolling calendar average [date - 6d .. date]
    const windowWeights: number[] = []
    for (let w = -6; w <= 0; w++) {
      const wd = addDays(date, w)
      const wr = records[wd]
      if (wr && typeof wr.weight === 'number' && Number.isFinite(wr.weight)) {
        windowWeights.push(wr.weight)
      }
    }
    const movingAvg7 =
      windowWeights.length > 0
        ? round1(windowWeights.reduce((sum, v) => sum + v, 0) / windowWeights.length)
        : null

    const elapsed = diffDays(profile.startDate, date)
    const progress = Math.min(1, Math.max(0, elapsed / totalPlanDays))
    const theoreticalWeight = round1(profile.initialWeight + totalWeightDelta * progress)

    const intakeKcal = rec ? rec.meals.reduce((s, m) => s + m.kcal, 0) : 0
    const exerciseKcal = rec ? rec.exercises.reduce((s, e) => s + e.kcal, 0) : 0

    points.push({
      date,
      label: formatShortDate(date),
      actualWeight,
      movingAvg7,
      theoreticalWeight,
      conditionTags: rec?.conditionTags ?? [],
      conditionScore: rec?.conditionScore,
      intakeKcal: Math.round(intakeKcal),
      exerciseKcal: Math.round(exerciseKcal),
    })
  }

  return points
}

export interface ConditionHistoryRow {
  date: string
  weight?: number
  weightDelta?: number
  intakeKcal: number
  exerciseKcal: number
  conditionScore?: 1 | 2 | 3 | 4 | 5
  conditionTags: ConditionTag[]
  conditionNote?: string
}

export function buildConditionHistory(
  records: Record<string, DailyRecord>,
  filterTag: ConditionTag | 'all',
): ConditionHistoryRow[] {
  const sortedAsc = Object.values(records).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  let lastWeight: number | undefined

  const rows: ConditionHistoryRow[] = sortedAsc.map((rec) => {
    const hasWeight = typeof rec.weight === 'number' && Number.isFinite(rec.weight)
    const delta = hasWeight && lastWeight !== undefined ? round1(rec.weight! - lastWeight) : undefined
    if (hasWeight) lastWeight = rec.weight

    return {
      date: rec.date,
      weight: hasWeight ? round1(rec.weight!) : undefined,
      weightDelta: delta,
      intakeKcal: Math.round(rec.meals.reduce((s, m) => s + m.kcal, 0)),
      exerciseKcal: Math.round(rec.exercises.reduce((s, e) => s + e.kcal, 0)),
      conditionScore: rec.conditionScore,
      conditionTags: rec.conditionTags,
      conditionNote: rec.conditionNote,
    }
  })

  return rows
    .filter((row) => {
      if (filterTag !== 'all') return row.conditionTags.includes(filterTag)
      return row.conditionTags.length > 0 || row.conditionScore !== undefined || Boolean(row.conditionNote)
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}
