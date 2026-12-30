import { useState } from 'react'
import { X } from 'lucide-react'
import type { MealCategory, MealEntry } from '../types'
import { guessMealCategory, STAPLE_MEALS } from '../lib/stapleMeals'

const TABS: readonly { id: MealCategory; label: string }[] = [
  { id: 'breakfast', label: '朝ごはん' },
  { id: 'lunch', label: '昼ごはん' },
  { id: 'dinner', label: '夕ごはん' },
  { id: 'snack', label: 'おやつ' },
]

interface StapleMealPickerProps {
  meals: MealEntry[]
  onAddMeal: (meal: Omit<MealEntry, 'id' | 'createdAt'>) => void
  onDeleteMeal: (mealId: string) => void
}

export function StapleMealPicker({ meals, onAddMeal, onDeleteMeal }: StapleMealPickerProps) {
  const [category, setCategory] = useState<MealCategory>(() => guessMealCategory())
  const recorded = meals.filter((meal) => meal.category === category)

  return (
    <section className="app-card p-4" aria-label="定番の食事">
      <h2 className="text-sm font-bold text-slate-900">定番をタップで記録</h2>
      <div className="mt-2.5 grid grid-cols-4 gap-1 rounded-2xl bg-[#eaf2ee] p-1" role="group" aria-label="食事の時間帯">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={category === tab.id}
            onClick={() => setCategory(tab.id)}
            className={`rounded-xl py-2 text-[11px] font-semibold ${
              category === tab.id ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-500'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
        {STAPLE_MEALS[category].map((staple) => (
          <button
            key={staple.name}
            type="button"
            onClick={() => onAddMeal({ ...staple, category, source: 'manual' })}
            className="rounded-xl border border-[#dfe9e3] bg-[#f7fbf9] px-2.5 py-2 text-left transition active:scale-95 active:bg-emerald-100"
          >
            <span className="block text-[11px] font-semibold text-slate-800">{staple.name}</span>
            <span className="text-[10px] font-medium text-emerald-700 tabular-nums">＋ {staple.kcal} kcal</span>
          </button>
        ))}
      </div>

      {recorded.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="記録済み">
          {recorded.map((meal) => (
            <li key={meal.id} className="flex items-center gap-1 rounded-full bg-emerald-50 py-1 pl-2.5 pr-1 text-[11px] text-emerald-900">
              <span>{meal.name}</span>
              <button
                type="button"
                onClick={() => onDeleteMeal(meal.id)}
                aria-label={`${meal.name}を取り消す`}
                className="rounded-full p-1 text-emerald-700"
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[11px] text-slate-400">カロリーは一般的な1人前の目安です。</p>
    </section>
  )
}
