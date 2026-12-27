import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { addDays, formatDateJP, formatNavDateLabel, getTodayKey } from '../lib/dates'

interface DateNavigatorProps {
  selectedDate: string
  onChange: (nextDate: string) => void
  hasRecord?: boolean
}

export function DateNavigator({ selectedDate, onChange, hasRecord }: DateNavigatorProps) {
  const todayKey = getTodayKey()
  const isToday = selectedDate === todayKey
  const label = formatNavDateLabel(selectedDate, todayKey)
  const subLabel = formatDateJP(selectedDate)

  return (
    <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#e3ede7] bg-white px-2.5 py-2 shadow-[0_1px_2px_rgba(15,41,31,0.03)]">
      <button
        id="date-prev-btn"
        type="button"
        onClick={() => onChange(addDays(selectedDate, -1))}
        aria-label="前の日へ"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-emerald-50 hover:text-emerald-700 active:scale-95"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
        <div className="text-center">
          <div className="flex items-center justify-center gap-1.5">
            <span className="text-sm font-semibold tracking-tight text-slate-900 tabular-nums">
              {label}
            </span>
            {hasRecord && (
              <span
                className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                title="記録あり"
                aria-label="記録あり"
              />
            )}
          </div>
          {(label === '今日' || label === '昨日' || label === '一昨日') && (
            <div className="text-[11px] font-medium text-slate-400 tabular-nums">{subLabel}</div>
          )}
        </div>

        {!isToday && (
          <button
            id="date-jump-today-btn"
            type="button"
            onClick={() => onChange(todayKey)}
            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 active:scale-95"
          >
            <RotateCcw className="h-3 w-3" />
            今日へ
          </button>
        )}
      </div>

      <button
        id="date-next-btn"
        type="button"
        onClick={() => {
          if (!isToday) onChange(addDays(selectedDate, 1))
        }}
        disabled={isToday}
        aria-label="次の日へ"
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition active:scale-95 ${
          isToday
            ? 'cursor-not-allowed text-slate-300'
            : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
        }`}
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  )
}
