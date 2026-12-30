import type { MealCategory } from '../types'

/** タップで記録できる定番の食事。ご飯・納豆・ヨーグルト・バナナ・牛乳・りんごは食品成分表（八訂）基準、料理は一般的な1人前の目安。 */
export interface StapleMeal {
  name: string
  kcal: number
  protein: number
  fat: number
  carbs: number
}

const m = (name: string, kcal: number, protein: number, fat: number, carbs: number): StapleMeal => ({
  name, kcal, protein, fat, carbs,
})

export const STAPLE_MEALS: Record<MealCategory, readonly StapleMeal[]> = {
  breakfast: [
    m('ご飯（茶碗1杯）', 234, 3.8, 0.5, 55.7),
    m('食パン1枚（6枚切り）', 149, 5.3, 2.5, 27.8),
    m('味噌汁', 40, 3, 1.2, 4.5),
    m('目玉焼き1個', 90, 6.2, 6.8, 0.3),
    m('納豆1パック', 83, 7.4, 4.5, 5.4),
    m('ヨーグルト（100g）', 56, 3.6, 3, 4.9),
    m('バナナ1本', 93, 1.1, 0.2, 22.5),
    m('牛乳（コップ1杯）', 126, 6.8, 7.8, 9.9),
  ],
  lunch: [
    m('おにぎり1個（鮭）', 180, 5, 1.5, 36),
    m('サンドイッチ', 330, 12, 17, 32),
    m('うどん（かけ）', 320, 10, 1.5, 63),
    m('ラーメン', 500, 20, 14, 70),
    m('カレーライス', 750, 18, 24, 110),
    m('牛丼（並）', 700, 21, 23, 98),
    m('幕の内弁当', 750, 27, 23, 105),
    m('サラダチキン', 120, 25, 1.5, 1),
  ],
  dinner: [
    m('ご飯（茶碗1杯）', 234, 3.8, 0.5, 55.7),
    m('味噌汁', 40, 3, 1.2, 4.5),
    m('焼き魚（鮭1切れ）', 130, 20, 5, 0.1),
    m('鶏の唐揚げ（4個）', 350, 22, 22, 14),
    m('豚の生姜焼き', 360, 20, 25, 9),
    m('ハンバーグ', 400, 21, 27, 15),
    m('野菜サラダ', 80, 1.5, 5, 7),
    m('冷奴', 80, 7, 4.5, 2.5),
  ],
  snack: [
    m('チョコレート（3かけ）', 85, 1, 5, 8.5),
    m('クッキー2枚', 100, 1.2, 5, 13),
    m('せんべい2枚', 110, 2, 0.5, 24),
    m('アイスクリーム1個', 220, 4, 12, 24),
    m('菓子パン1個', 350, 7, 12, 52),
    m('りんご（半分）', 66, 0.1, 0.3, 19.4),
    m('素焼きナッツ（ひと握り）', 150, 5, 13, 5),
    m('カフェラテ', 130, 6.5, 7, 10),
  ],
}

export function guessMealCategory(hour = new Date().getHours()): MealCategory {
  if (hour >= 4 && hour < 11) return 'breakfast'
  if (hour >= 11 && hour < 15) return 'lunch'
  if (hour >= 17 && hour < 23) return 'dinner'
  return 'snack'
}

export const PORTIONS = [
  { label: '半分', factor: 0.5, suffix: '（半分）' },
  { label: '普通', factor: 1, suffix: '' },
  { label: '大盛り', factor: 1.3, suffix: '（大盛り）' },
] as const

export function scaleMeal(meal: StapleMeal, factor: number, suffix: string): StapleMeal {
  const r = (n: number) => Math.round(n * factor * 10) / 10
  return {
    name: meal.name + suffix,
    kcal: Math.round(meal.kcal * factor),
    protein: r(meal.protein),
    fat: r(meal.fat),
    carbs: r(meal.carbs),
  }
}
