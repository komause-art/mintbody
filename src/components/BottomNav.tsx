import { ClipboardPenLine, Home, TrendingDown } from 'lucide-react'
import type { TabId } from '../types'

interface BottomNavProps {
  activeTab: TabId
  onSelect: (tab: TabId) => void
}

const ITEMS: readonly { id: TabId; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'ホーム', icon: Home },
  { id: 'log', label: '記録', icon: ClipboardPenLine },
  { id: 'roadmap', label: 'ロードマップ', icon: TrendingDown },
]

export function BottomNav({ activeTab, onSelect }: BottomNavProps) {
  return (
    <nav
      aria-label="メインナビゲーション"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#e3ede7] bg-white/92 backdrop-blur-md safe-pb"
    >
      <div className="mx-auto grid max-w-lg grid-cols-3 px-2 pt-1.5">
        {ITEMS.map((item) => {
          const Icon = item.icon
          const active = activeTab === item.id
          return (
            <button
              key={item.id}
              id={`nav-tab-${item.id}`}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`group flex flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] font-medium transition active:scale-95 ${
                active ? 'text-emerald-700' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <span
                className={`flex h-8 w-12 items-center justify-center rounded-full transition-colors ${
                  active ? 'bg-emerald-50 text-emerald-600' : 'bg-transparent group-hover:bg-slate-50'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.3 : 1.9} />
              </span>
              <span className={active ? 'font-semibold' : ''}>{item.label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
