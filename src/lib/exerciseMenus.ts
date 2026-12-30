import type { ExerciseEntry } from '../types'

/** 1日の運動目標として選べるメニュー（すべて30分以下）。METsは目安値。 */
export interface ExerciseMenu {
  name: string
  minutes: number
  mets: number
  howTo: string
  /** 息が上がる・衝撃があるもの。65歳以上には出さない。 */
  intense?: boolean
}

export const EXERCISE_MENUS: readonly ExerciseMenu[] = [
  { name: 'タバタ式HIIT', minutes: 4, mets: 8, intense: true, howTo: 'スクワットやもも上げを「20秒動く＋10秒休む」×8回。前後に軽く足踏みを。' },
  { name: 'ラジオ体操', minutes: 7, mets: 4, howTo: '第1と第2を続けて。大きく動くほど効果的。' },
  { name: '階段昇降', minutes: 10, mets: 4, howTo: '自宅や職場の階段をゆっくり上り下り。手すりの近くで。' },
  { name: 'スクワット・体幹', minutes: 10, mets: 3.8, howTo: 'スクワット10回・壁腕立て10回・プランク20秒を、休みながら繰り返す。' },
  { name: 'スロージョギング', minutes: 15, mets: 6, intense: true, howTo: '会話できる速さで、小さな歩幅で走る。その場で足踏みするように走ってもOK。' },
  { name: 'インターバル速歩', minutes: 18, mets: 4, howTo: '「速歩き3分＋ゆっくり3分」を3回。' },
  { name: '早歩き', minutes: 20, mets: 4.5, howTo: '少し息が弾む速さで。通勤や買い物のついでに。' },
  { name: 'ウォーキング', minutes: 30, mets: 3.5, howTo: 'いつもの速さで。10分×3回に分けてもOK。' },
]

export const DEFAULT_MENU_NAME = 'ウォーキング'
const FULL_GOAL_MINUTES = 30
const STORAGE_KEY = 'mintbody_exercise_menu'

export function getExerciseMenus(age: number): readonly ExerciseMenu[] {
  return age >= 65 ? EXERCISE_MENUS.filter((m) => !m.intense) : EXERCISE_MENUS
}

export function findExerciseMenu(menus: readonly ExerciseMenu[], name: string): ExerciseMenu {
  return menus.find((m) => m.name === name) ?? menus.find((m) => m.name === DEFAULT_MENU_NAME)!
}

/** どれか1メニューを規定時間こなすか、合計30分以上動けば達成。 */
export function isExerciseGoalAchieved(exercises: ExerciseEntry[], menus: readonly ExerciseMenu[]): boolean {
  const total = exercises.reduce((s, e) => s + e.minutes, 0)
  if (total >= FULL_GOAL_MINUTES) return true
  return menus.some(
    (m) => exercises.filter((e) => e.name === m.name).reduce((s, e) => s + e.minutes, 0) >= m.minutes,
  )
}

export function loadSelectedMenuName(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? DEFAULT_MENU_NAME
  } catch {
    return DEFAULT_MENU_NAME
  }
}

export function saveSelectedMenuName(name: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, name)
  } catch {
    // 保存できなくても、この画面の選択は有効
  }
}
