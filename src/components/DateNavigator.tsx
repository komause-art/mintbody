import { ChevronLeft, ChevronRight } from 'lucide-react'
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
    <div className="flex items-center" role="group" aria-label="記録する日">
      <button
        id="date-prev-btn"
        type="button"
        onClick={() => onChange(addDays(selectedDate, -1))}
        aria-label="前の日へ"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-700 active:bg-slate-200"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      <div className="min-w-20 text-center leading-tight">
        <div className="flex items-center justify-center gap-1.5 text-sm font-bold text-slate-900 tabular-nums">
          {label}
          {hasRecord && (
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" role="img" title="記録あり" aria-label="記録あり" />
          )}
        </div>
        {label !== subLabel && (
          <div className="text-xs leading-4 whitespace-nowrap text-slate-500 tabular-nums">{subLabel}</div>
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
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-700 active:bg-slate-200 disabled:text-slate-300"
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  )
}
