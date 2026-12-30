import { describe, expect, it } from 'vitest'
import { EXERCISE_MENUS, findExerciseMenu, getExerciseMenus, achievedBy } from '../exerciseMenus'
import { scaleMeal, STAPLE_MEALS } from '../stapleMeals'
import { isBackupDue } from '../backup'
import { buildExerciseRecommendation } from '../metabolism'
import { buildExportPayload, createSampleState, validateAndNormalizeState } from '../storage'

const entry = (name: string, minutes: number) => ({ id: name, name, minutes, kcal: 1, createdAt: '' })

describe('exercise menus', () => {
  it('keeps every menu within 30 minutes', () => {
    expect(EXERCISE_MENUS.every((m) => m.minutes <= 30)).toBe(true)
  })

  it('hides intense menus from 65+ and falls back to walking', () => {
    const senior = getExerciseMenus(65)
    expect(senior.some((m) => m.intense)).toBe(false)
    expect(findExerciseMenu(senior, 'タバタ式HIIT').name).toBe('ウォーキング')
  })

  it('counts one finished menu or 30 minutes in total', () => {
    const menus = getExerciseMenus(30)
    expect(achievedBy([entry('ラジオ体操', 7)], menus)).toBe('ラジオ体操')
    expect(achievedBy([entry('ウォーキング', 10)], menus)).toBeNull()
    expect(achievedBy([entry('掃除', 15), entry('ウォーキング', 15)], menus)).toBe('合計30分')
  })
})

describe('staple meals', () => {
  it('has plausible values in every category', () => {
    for (const list of Object.values(STAPLE_MEALS)) {
      expect(list.length).toBeGreaterThan(0)
      for (const meal of list) {
        const fromPfc = meal.protein * 4 + meal.fat * 9 + meal.carbs * 4
        expect(Math.abs(fromPfc - meal.kcal), meal.name).toBeLessThan(meal.kcal * 0.2 + 10)
      }
    }
  })
})

describe('oni-12', () => {
  it('never recommends more than 30 minutes and respects age', () => {
    for (const over of [1, 100, 300, 900]) {
      for (const age of [30, 70]) {
        const rec = buildExerciseRecommendation(over, 62, age)
        expect(rec.suggestedMinutes).toBeLessThanOrEqual(30)
        if (age >= 65) expect(['タバタ式HIIT', 'スロージョギング']).not.toContain(rec.suggestedName)
      }
    }
  })

  it('scales portions', () => {
    expect(scaleMeal(STAPLE_MEALS.breakfast[0], 0.5, '（半分）').kcal).toBe(117)
  })

  it('reminds backup weekly', () => {
    const day = 86_400_000
    expect(isBackupDue(3, 0, 0, day)).toBe(true)
    expect(isBackupDue(9, day, 0, 2 * day)).toBe(false)
    expect(isBackupDue(9, day, 0, 8 * day)).toBe(true)
    expect(isBackupDue(9, 0, 3 * day, day)).toBe(false)
  })

  it('keeps prefs through a backup round trip', () => {
    const state = createSampleState('2026-12-30')
    state.prefs = { exerciseMenu: '早歩き', customStaples: [{ category: 'snack', name: 'プリン', kcal: 150, protein: 0, fat: 0, carbs: 0 }], hiddenStaples: ['lunch:ラーメン'] }
    const res = validateAndNormalizeState(JSON.parse(buildExportPayload(state)))
    expect(res.ok && res.state.prefs).toEqual(state.prefs)
  })
})
