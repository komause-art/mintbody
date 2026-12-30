import { describe, expect, it } from 'vitest'
import { EXERCISE_MENUS, findExerciseMenu, getExerciseMenus, isExerciseGoalAchieved } from '../exerciseMenus'
import { STAPLE_MEALS } from '../stapleMeals'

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
    expect(isExerciseGoalAchieved([entry('ラジオ体操', 7)], menus)).toBe(true)
    expect(isExerciseGoalAchieved([entry('ウォーキング', 10)], menus)).toBe(false)
    expect(isExerciseGoalAchieved([entry('掃除', 15), entry('ウォーキング', 15)], menus)).toBe(true)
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
