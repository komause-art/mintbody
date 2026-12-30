import { useRef, useState } from 'react'
import { Copy, Star, X } from 'lucide-react'
import { MEAL_CATEGORIES } from '../types'
import type { FavoriteMeal, MealCategory, MealEntry, UserPrefs } from '../types'
import { guessMealCategory, PORTIONS, scaleMeal, STAPLE_MEALS } from '../lib/stapleMeals'
import type { StapleMeal } from '../lib/stapleMeals'

interface StapleMealPickerProps {
  initialCategory?: MealCategory
  meals: MealEntry[]
  favorites: FavoriteMeal[]
  prefs: UserPrefs
  yesterdayCount: number
  onChangePrefs: (patch: Partial<UserPrefs>) => void
  onQuickMeal: (meal: Omit<MealEntry, 'id' | 'createdAt'>) => void
  onDeleteMeal: (mealId: string) => void
  onRemoveFavorite: (favId: string) => void
  onCopyYesterday: () => void
}

const chip = 'rounded-xl border border-line bg-white px-2.5 py-2 text-left transition active:scale-95'
const field = 'min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm'

export function StapleMealPicker({
  initialCategory,
  meals,
  favorites,
  prefs,
  yesterdayCount,
  onChangePrefs,
  onQuickMeal,
  onDeleteMeal,
  onRemoveFavorite,
  onCopyYesterday,
}: StapleMealPickerProps) {
  const [category, setCategory] = useState<MealCategory>(() => initialCategory ?? guessMealCategory())
  const [factor, setFactor] = useState<number>(1)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [kcal, setKcal] = useState('')
  const lastTap = useRef({ name: '', at: 0 })

  const recorded = meals.filter((meal) => meal.category === category)
  const favs = favorites.filter((f) => f.category === category)
  const keyOf = (staple: StapleMeal) => `${category}:${staple.name}`
  const staples: StapleMeal[] = [
    ...prefs.customStaples.filter((c) => c.category === category),
    ...STAPLE_MEALS[category].filter((s) => !prefs.hiddenStaples.includes(keyOf(s))),
  ]
  const isCustom = (staple: StapleMeal) =>
    prefs.customStaples.some((c) => c.category === category && c.name === staple.name)

  const record = (meal: StapleMeal, source: MealEntry['source']) => {
    const portion = PORTIONS.find((p) => p.factor === factor) ?? PORTIONS[1]
    const { name: mealName, kcal: k, protein, fat, carbs } = scaleMeal(meal, portion.factor, portion.suffix)
    // 連打による二重登録を防ぐ
    const now = Date.now()
    if (lastTap.current.name === meal.name && now - lastTap.current.at < 700) return
    lastTap.current = { name: meal.name, at: now }
    onQuickMeal({ name: mealName, kcal: k, protein, fat, carbs, category, source })
    setFactor(1)
  }

  const removeStaple = (staple: StapleMeal) => {
    if (isCustom(staple)) {
      onChangePrefs({
        customStaples: prefs.customStaples.filter((c) => !(c.category === category && c.name === staple.name)),
      })
    } else {
      onChangePrefs({ hiddenStaples: [...prefs.hiddenStaples, keyOf(staple)] })
    }
  }

  const addStaple = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    const value = Math.round(Number(kcal))
    if (!trimmed || !(value > 0) || staples.some((s) => s.name === trimmed)) return
    onChangePrefs({
      customStaples: [
        ...prefs.customStaples,
        { category, name: trimmed, kcal: value, protein: 0, fat: 0, carbs: 0 },
      ],
    })
    setName('')
    setKcal('')
  }

  const hiddenHere = prefs.hiddenStaples.filter((h) => h.startsWith(`${category}:`))

  return (
    <section className="app-card p-4" aria-label="定番の食事">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900">定番をタップで記録</h2>
        <button type="button" onClick={() => setEditing(!editing)} className="-my-2 text-xs font-semibold text-emerald-700">
          {editing ? '編集を終わる' : '定番を編集'}
        </button>
      </div>
      <div className="mt-2.5 grid grid-cols-4 gap-1 rounded-2xl bg-[#e2eae5] p-1" role="group" aria-label="食事の時間帯">
        {MEAL_CATEGORIES.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={category === tab.id}
            onClick={() => setCategory(tab.id)}
            className={`rounded-xl py-2 text-xs font-semibold ${
              category === tab.id ? 'bg-white text-emerald-800 ' : 'text-slate-500'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {!editing && (
        <div className="mt-2.5 flex items-center gap-1.5" role="group" aria-label="量">
          <span className="text-xs text-slate-500">量</span>
          {PORTIONS.map((p) => (
            <button
              key={p.label}
              type="button"
              aria-pressed={factor === p.factor}
              onClick={() => setFactor(p.factor)}
              className={`flex-1 rounded-full border py-1.5 text-xs font-semibold ${
                factor === p.factor ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-500'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      {!editing && favs.length > 0 && (
        <div className="mt-2.5">
          <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-slate-500">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
            よく食べる
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {favs.map((fav) => (
              <button key={fav.id} type="button" onClick={() => record(fav, 'favorite')} className={chip}>
                <span className="block truncate text-xs font-semibold text-slate-800">{fav.name}</span>
                <span className="text-xs font-medium text-emerald-700 tabular-nums">
                  ＋ {Math.round(fav.kcal * factor)} kcal
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
        {staples.map((staple) => (
          <button
            key={staple.name}
            type="button"
            onClick={() => (editing ? removeStaple(staple) : record(staple, 'manual'))}
            aria-label={editing ? `${staple.name}を定番から外す` : undefined}
            className={chip}
          >
            <span className="block text-xs font-semibold text-slate-800">{staple.name}</span>
            <span className={`text-xs font-medium tabular-nums ${editing ? 'text-rose-600' : 'text-emerald-700'}`}>
              {editing ? '× 外す' : `＋ ${Math.round(staple.kcal * factor)} kcal`}
            </span>
          </button>
        ))}
      </div>

      {editing && (
        <div className="mt-2.5 space-y-2">
          <form onSubmit={addStaple} className="flex gap-1.5">
            <input aria-label="定番の名前" placeholder="名前" value={name} onChange={(e) => setName(e.target.value)} className={`${field} flex-1`} />
            <input aria-label="定番のカロリー" placeholder="kcal" type="number" min="1" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} className={`${field} w-20`} />
            <button type="submit" className="rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white">追加</button>
          </form>
          {hiddenHere.length > 0 && (
            <button
              type="button"
              onClick={() => onChangePrefs({ hiddenStaples: prefs.hiddenStaples.filter((h) => !hiddenHere.includes(h)) })}
              className="text-xs font-semibold text-emerald-700"
            >
              外した定番を戻す（{hiddenHere.length}件）
            </button>
          )}
          {favs.map((fav) => (
            <button key={fav.id} type="button" onClick={() => onRemoveFavorite(fav.id)} className="mr-2 text-xs text-rose-600">
              × よく食べる「{fav.name}」を外す
            </button>
          ))}
        </div>
      )}

      {yesterdayCount > 0 && !editing && (
        <button
          id="copy-yesterday-meals-btn"
          type="button"
          onClick={onCopyYesterday}
          className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 py-2 text-xs font-semibold text-emerald-800"
        >
          <Copy className="h-3.5 w-3.5" />
          昨日の食事をコピー（{yesterdayCount}件）
        </button>
      )}

      {recorded.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="記録済み">
          {recorded.map((meal) => (
            <li key={meal.id} className="flex items-center gap-1 rounded-full bg-emerald-50 pl-3 text-xs text-emerald-900">
              <span>{meal.name}</span>
              <button type="button" onClick={() => onDeleteMeal(meal.id)} aria-label={`${meal.name}を取り消す`} className="flex w-9 items-center justify-center text-emerald-700">
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-slate-500">料理のカロリーは一般的な1人前の目安です。</p>
    </section>
  )
}
