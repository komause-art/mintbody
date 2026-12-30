import { describe, expect, it } from 'vitest'
import { parseGeminiMealsJson } from '../gemini'
import {
  buildExerciseRecommendation,
  calculateMetabolicSummary,
  getEffectiveWeight,
} from '../metabolism'
import { buildRoadmapSeries } from '../roadmap'
import { buildExportPayload, createSampleState, stripSampleData, validateAndNormalizeState } from '../storage'

describe('parseGeminiMealsJson (Requirement #2)', () => {
  it('keeps every item with its meal category', () => {
    const raw = '```json\n{"meals":[{"name":"トースト","category":"breakfast","kcal":200},{"name":"ラーメン","category":"昼食","kcal":"約500kcal"},{"name":"お茶","category":"dinner","kcal":0},{"name":"不明な品"}]}\n```'
    const res = parseGeminiMealsJson(raw)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.meals.map((m) => [m.category, m.kcal])).toEqual([['breakfast', 200], ['lunch', 500], ['dinner', 0]])
      expect(res.skipped).toEqual(['不明な品'])
    }
  })

  it('accepts a single object or a bare array', () => {
    const one = parseGeminiMealsJson('{"name":"丼","kcal":520,"protein":"38.5g"}')
    expect(one.ok && one.meals[0].protein).toBe(38.5)
    const many = parseGeminiMealsJson('[{"name":"a","kcal":1},{"name":"b","kcal":2}]')
    expect(many.ok && many.meals.length).toBe(2)
  })

  it('returns raw snippet on malformed output without throwing', () => {
    const res = parseGeminiMealsJson('画像が不鮮明で特定できませんでした。')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.rawSnippet).toContain('画像が不鮮明')
  })
})

describe('ingredient-based calorie calculation', () => {
  const rice = { name: 'ご飯', grams: 150, kcal100: 156, protein100: 2.5, fat100: 0.3, carbs100: 37.1 }
  const parse = (ingredients: unknown[]) => {
    const res = parseGeminiMealsJson(JSON.stringify({ meals: [{ name: 'ご飯', kcal: 999, ingredients }] }))
    if (!res.ok) throw new Error(res.error)
    return res.meals[0]
  }

  it('computes totals from grams instead of the AI total', () => {
    expect(parse([rice])).toMatchObject({ kcal: 234, protein: 3.8, carbs: 55.7 })
  })

  it('falls back to the AI total when any ingredient is unusable', () => {
    for (const bad of [{ ...rice, grams: 0 }, { ...rice, kcal100: 1500 }, { name: '油', grams: 10 }]) {
      const meal = parse([rice, bad])
      expect(meal.kcal).toBe(999)
      expect(meal.ingredients).toBeUndefined()
    }
  })
})

describe('leaving demo mode', () => {
  it('removes demo data and keeps what the user entered', () => {
    const sample = createSampleState('2026-12-27')
    const mine = { id: 'u', name: '自分の昼食', kcal: 500, protein: 0, fat: 0, carbs: 0, category: 'lunch' as const, source: 'manual' as const, createdAt: '2026-12-28T03:00:00.123Z' }
    sample.records['2026-12-27'].meals.push(mine)
    sample.records['2026-12-27'].weight = 70
    sample.records['2025-01-01'] = { date: '2025-01-01', meals: [], exercises: [], conditionTags: [], weight: 71 }
    const next = stripSampleData(sample)
    expect(Object.keys(next.records).sort()).toEqual(['2025-01-01', '2026-12-27'])
    expect(next.records['2026-12-27'].meals).toEqual([mine])
    expect(next.records['2026-12-27'].weight).toBe(70)
    expect(next.favorites).toEqual([])
    expect(next.isSampleData).toBe(false)
  })
})

describe('weight-linked metabolism & safety guard (Requirements #7 & #10)', () => {
  it('uses latest recorded weight instead of profile.initialWeight', () => {
    const sample = createSampleState('2026-12-27')
    const eff = getEffectiveWeight(sample.records, sample.profile, '2026-12-27')
    expect(eff.source).toBe('record')
    expect(eff.weight).toBe(62.2)
    expect(eff.weight).not.toBe(sample.profile.initialWeight)
  })

  it('flags targetIntake < BMR and produces a safe auto-adjusted target date', () => {
    const sample = createSampleState('2026-12-27')
    const before = calculateMetabolicSummary(sample.records, sample.profile, '2026-12-27')
    expect(before.isBelowBmr).toBe(true)

    const adjustedProfile = { ...sample.profile, targetDate: before.recommendedSafeTargetDate }
    const after = calculateMetabolicSummary(sample.records, adjustedProfile, '2026-12-27')
    expect(after.isBelowBmr).toBe(false)
    expect(after.targetIntakeKcal).toBeGreaterThanOrEqual(after.bmr)
  })
})

describe('realistic exercise recommendation (Requirement #8)', () => {
  it('switches to split 30-min walk + meal adjustment when no menu of 30 minutes is enough', () => {
    const rec = buildExerciseRecommendation(560, 62)
    expect(rec.mode).toBe('split')
    expect(rec.suggestedMinutes).toBe(30)
    expect(rec.mealAdjustmentKcal).toBeGreaterThan(0)
    expect(rec.message).toContain('食事')
  })

  it('returns single session recommendation when one menu of 30 minutes or less is enough', () => {
    const rec = buildExerciseRecommendation(90, 62)
    expect(rec.mode).toBe('single')
    expect(rec.suggestedMinutes).toBeLessThanOrEqual(30)
  })

  it('returns achieved state when remaining kcal <= 0', () => {
    const rec = buildExerciseRecommendation(0, 62)
    expect(rec.mode).toBe('achieved')
  })
})

describe('7-day rolling average & backup validation (Requirements #1 & #6)', () => {
  it('computes 7-day rolling moving average across sample data', () => {
    const sample = createSampleState('2026-12-27')
    const series = buildRoadmapSeries(sample.records, sample.profile, 30, '2026-12-27')
    expect(series.length).toBeGreaterThanOrEqual(21)
    const last = series[series.length - 1]
    expect(last.actualWeight).toBe(62.2)
    expect(last.movingAvg7).not.toBeNull()
    expect(last.theoreticalWeight).toBeGreaterThan(sample.profile.targetWeight)
  })

  it('exports without API key by default and restores cleanly keeping fallback key', () => {
    const sample = createSampleState('2026-12-27')
    sample.settings.geminiApiKey = 'SECRET_TEST_KEY'

    const exported = JSON.parse(buildExportPayload(sample, false))
    expect(exported.settings.geminiApiKey).toBe('')

    const restored = validateAndNormalizeState(exported, {
      geminiApiKey: 'LOCAL_EXISTING_KEY',
      geminiModel: 'gemini-2.5-flash',
    })
    expect(restored.ok).toBe(true)
    if (restored.ok) {
      expect(restored.state.settings.geminiApiKey).toBe('LOCAL_EXISTING_KEY')
      expect(restored.state.settings.geminiModel).toBe('gemini-3.5-flash-lite')
      expect(restored.recordCount).toBe(Object.keys(sample.records).length)
      expect(restored.favoriteCount).toBe(sample.favorites.length)
    }
  })

  it('auto-migrates deprecated gemini-2.5-flash stored in JSON backup', () => {
    const sample = createSampleState('2026-12-27')
    const raw = JSON.parse(buildExportPayload(sample, false))
    raw.settings.geminiModel = 'gemini-2.5-flash'
    const restored = validateAndNormalizeState(raw)
    expect(restored.ok).toBe(true)
    if (restored.ok) {
      expect(restored.state.settings.geminiModel).toBe('gemini-3.5-flash-lite')
    }
  })
})

describe('regressions', () => {
  it('does not prescribe a surplus or a negative intake after the target date', () => {
    const sample = createSampleState('2026-12-27')
    const late = { ...sample.profile, targetDate: '2026-12-01' }
    const behind = calculateMetabolicSummary(sample.records, late, '2026-12-27')
    expect(behind.targetIntakeKcal).toBe(behind.bmr)
    expect(behind.isBelowBmr).toBe(true)

    const reached = calculateMetabolicSummary(sample.records, { ...late, targetWeight: 70 }, '2026-12-27')
    expect(reached.targetIntakeKcal).toBe(reached.tdee)
  })

  it('does not concatenate numeric ranges from the AI', () => {
    const res = parseGeminiMealsJson('{"name":"丼","kcal":"1,200〜1,400 kcal"}')
    expect(res.ok && res.meals[0].kcal).toBe(1200)
  })
})
