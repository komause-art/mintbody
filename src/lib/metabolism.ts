import { ACTIVITY_LEVELS } from '../types'
import type { ActivityLevel, DailyRecord, Gender, UserProfile } from '../types'
import { addDays, diffDays, getTodayKey } from './dates'
import { getExerciseMenus } from './exerciseMenus'

export const KCAL_PER_KG = 7200

export interface EffectiveWeightInfo {
  weight: number
  source: 'record' | 'profile'
  date?: string
}

/**
 * Resolve latest recorded weight (up to `asOfDate` when specified),
 * falling back to `profile.initialWeight` only when no weight records exist.
 */
export function getEffectiveWeight(
  records: Record<string, DailyRecord>,
  profile: UserProfile,
  asOfDate?: string,
): EffectiveWeightInfo {
  const candidates = Object.values(records)
    .filter((r) => typeof r.weight === 'number' && Number.isFinite(r.weight) && r.weight > 0)
    .filter((r) => (!asOfDate ? true : r.date <= asOfDate))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))

  if (candidates.length > 0 && candidates[0].weight !== undefined) {
    return {
      weight: round1(candidates[0].weight),
      source: 'record',
      date: candidates[0].date,
    }
  }

  return {
    weight: round1(profile.initialWeight),
    source: 'profile',
  }
}

export function getActivityFactor(level: ActivityLevel): number {
  return ACTIVITY_LEVELS.find((l) => l.id === level)?.factor ?? 1.375
}

/**
 * Mifflin-St Jeor BMR equation (kcal/day)
 */
export function calculateBMR(weightKg: number, heightCm: number, age: number, gender: Gender): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age
  const offset = gender === 'male' ? 5 : gender === 'female' ? -161 : -78
  return Math.max(800, Math.round(base + offset))
}

export function calculateTDEE(bmr: number, activityLevel: ActivityLevel): number {
  return Math.round(bmr * getActivityFactor(activityLevel))
}

export interface MetabolicSummary {
  effectiveWeight: EffectiveWeightInfo
  bmr: number
  tdee: number
  daysRemaining: number
  remainingWeightKg: number
  requiredDailyDeficit: number
  targetIntakeKcal: number
  isBelowBmr: boolean
  isPastTargetDate: boolean
  recommendedSafeTargetDate: string
  recommendedSafeDays: number
  safeFloorKcal: number
}

export function calculateMetabolicSummary(
  records: Record<string, DailyRecord>,
  profile: UserProfile,
  asOfDate?: string,
): MetabolicSummary {
  const referenceDate = asOfDate ?? getTodayKey()
  const effectiveWeight = getEffectiveWeight(records, profile, asOfDate)
  const bmr = calculateBMR(effectiveWeight.weight, profile.heightCm, profile.age, profile.gender)
  const tdee = calculateTDEE(bmr, profile.activityLevel)

  const rawDaysRemaining = diffDays(referenceDate, profile.targetDate)
  const isPastTargetDate = rawDaysRemaining <= 0
  const daysRemaining = Math.max(1, rawDaysRemaining)

  const remainingWeightKg = round1(effectiveWeight.weight - profile.targetWeight)
  // Goal reached: maintain at TDEE (no surplus). Target date passed: never prescribe
  // the whole remainder in one day; hold at BMR until a new date is chosen.
  const requiredDailyDeficit =
    remainingWeightKg <= 0
      ? 0
      : isPastTargetDate
        ? Math.max(0, tdee - bmr)
        : Math.round((remainingWeightKg * KCAL_PER_KG) / daysRemaining)
  const targetIntakeKcal = Math.round(tdee - requiredDailyDeficit)

  // Safety floor is strictly BMR per requirement #7
  const safeFloorKcal = bmr
  const isBelowBmr = remainingWeightKg > 0 && (isPastTargetDate || targetIntakeKcal < bmr)

  const maxSafeDailyDeficit = Math.max(100, tdee - bmr)
  const recommendedSafeDays =
    remainingWeightKg > 0 ? Math.max(1, Math.ceil((remainingWeightKg * KCAL_PER_KG) / maxSafeDailyDeficit)) : daysRemaining
  const recommendedSafeTargetDate = addDays(referenceDate, recommendedSafeDays)

  return {
    effectiveWeight,
    bmr,
    tdee,
    daysRemaining,
    remainingWeightKg,
    requiredDailyDeficit,
    targetIntakeKcal,
    isBelowBmr,
    isPastTargetDate,
    recommendedSafeTargetDate,
    recommendedSafeDays,
    safeFloorKcal,
  }
}

export function calculateExerciseKcal(mets: number, weightKg: number, minutes: number): number {
  return Math.max(1, Math.round(mets * weightKg * (minutes / 60)))
}

export interface ExerciseRecommendation {
  mode: 'achieved' | 'single' | 'split'
  remainingBurnKcal: number
  suggestedName: string
  suggestedMinutes: number
  suggestedKcal: number
  mealAdjustmentKcal: number
  headline: string
  message: string
}

/**
 * 30分以下のメニューから提案する（年齢条件は1日の目標と同じ）。
 * 1回で足りない場合は、いちばん消費の大きい1回分＋食事で調整する。
 */
export function buildExerciseRecommendation(
  remainingBurnKcal: number,
  weightKg: number,
  age = 30,
): ExerciseRecommendation {
  const safeWeight = Math.max(30, weightKg)

  if (remainingBurnKcal <= 0) {
    return {
      mode: 'achieved',
      remainingBurnKcal: 0,
      suggestedName: 'ストレッチ・リラックス',
      suggestedMinutes: 10,
      suggestedKcal: calculateExerciseKcal(2.3, safeWeight, 10),
      mealAdjustmentKcal: 0,
      headline: '今日の目標バランスを達成中です',
      message: '無理に追い込む必要はありません。軽いストレッチや早めの就寝で明日の代謝を整えましょう。',
    }
  }

  const options = getExerciseMenus(age).map((m) => ({
    ...m,
    kcal: calculateExerciseKcal(m.mets, safeWeight, m.minutes),
  }))
  const over = Math.round(remainingBurnKcal)
  const enough = options.find((m) => m.kcal >= over)
  const pick = enough ?? options.reduce((a, b) => (b.kcal > a.kcal ? b : a))
  const mealAdjustmentKcal = Math.max(0, over - pick.kcal)

  return {
    mode: enough ? 'single' : 'split',
    remainingBurnKcal: over,
    suggestedName: pick.name,
    suggestedMinutes: pick.minutes,
    suggestedKcal: pick.kcal,
    mealAdjustmentKcal,
    headline: enough ? `${pick.name} ${pick.minutes}分で目標ライン` : '無理のない1回分＋食事でゆるやかに調整',
    message: enough
      ? `${pick.name} ${pick.minutes}分で約${pick.kcal} kcalを消費できます。`
      : `残り約${over.toLocaleString()} kcalは1回の運動では大きめです。「${pick.name}${pick.minutes}分（約${pick.kcal} kcal）」にして、残り約${mealAdjustmentKcal.toLocaleString()} kcalは食事で調整しましょう。`,
  }
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10
}

export function getExercisePresets(): readonly { name: string; mets: number; defaultMinutes: number }[] {
  return [
    { name: 'ウォーキング', mets: 3.5, defaultMinutes: 30 },
    { name: '早歩き', mets: 4.5, defaultMinutes: 25 },
    { name: 'ジョギング', mets: 7.0, defaultMinutes: 20 },
    { name: 'サイクリング', mets: 5.5, defaultMinutes: 30 },
    { name: '筋トレ', mets: 4.5, defaultMinutes: 25 },
    { name: 'ヨガ・ストレッチ', mets: 2.5, defaultMinutes: 20 },
  ] as const
}
