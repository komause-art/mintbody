import { describe, expect, it } from 'vitest'
import { parseGeminiMealJson } from '../gemini'
import {
  buildExerciseRecommendation,
  calculateMetabolicSummary,
  getEffectiveWeight,
} from '../metabolism'
import { buildRoadmapSeries } from '../roadmap'
import { buildExportPayload, createSampleState, validateAndNormalizeState } from '../storage'

describe('parseGeminiMealJson (Requirement #2)', () => {
  it('strips ```json markdown fences and parses safely', () => {
    const raw = '解析結果です:\n```json\n{"name":"鶏むね丼","kcal":520,"protein":38.5,"fat":11,"carbs":62}\n```\nよろしくお願いします。'
    const res = parseGeminiMealJson(raw)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data.name).toBe('鶏むね丼')
      expect(res.data.kcal).toBe(520)
      expect(res.data.protein).toBe(38.5)
      expect(res.data.fat).toBe(11)
      expect(res.data.carbs).toBe(62)
    }
  })

  it('returns raw snippet on malformed output without throwing', () => {
    const raw = '申し訳ありません、画像が不鮮明でカロリーを特定できませんでした。'
    const res = parseGeminiMealJson(raw)
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.rawSnippet).toContain('画像が不鮮明')
    }
  })

  it('handles string numeric units cleanly', () => {
    const raw = '{"name":"サラダ","kcal":"180 kcal","protein":"8.2g","fat":"6g","carbs":"12g"}'
    const res = parseGeminiMealJson(raw)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data.kcal).toBe(180)
      expect(res.data.protein).toBe(8.2)
    }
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
  it('switches to split 30-min walk + meal adjustment when remaining kcal > 400', () => {
    const rec = buildExerciseRecommendation(560, 62)
    expect(rec.mode).toBe('split')
    expect(rec.suggestedMinutes).toBe(30)
    expect(rec.mealAdjustmentKcal).toBeGreaterThan(0)
    expect(rec.message).toContain('食事')
  })

  it('returns single session recommendation when remaining kcal <= 400', () => {
    const rec = buildExerciseRecommendation(180, 62)
    expect(rec.mode).toBe('single')
    expect(rec.suggestedMinutes).toBeLessThanOrEqual(60)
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
    const res = parseGeminiMealJson('{"name":"丼","kcal":"1,200〜1,400 kcal"}')
    expect(res.ok && res.data.kcal).toBe(1200)
  })
})
