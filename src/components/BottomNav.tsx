import { Home, TrendingDown } from 'lucide-react'
import type { TabId } from '../types'

interface BottomNavProps {
  activeTab: TabId
  onSelect: (tab: TabId) => void
}

const ITEMS: readonly { id: TabId; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'ホーム', icon: Home },
  { id: 'roadmap', label: 'ロードマップ', icon: TrendingDown },
]

export function BottomNav({ activeTab, onSelect }: BottomNavProps) {
  return (
    <nav
      aria-label="メインナビゲーション"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white safe-pb"
    >
      <div className="mx-auto grid max-w-lg grid-cols-2 px-2 pt-1">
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
              className={`flex flex-col items-center gap-0.5 py-1.5 text-xs ${
                active ? 'font-bold text-emerald-700' : 'font-medium text-slate-500'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.9} />
              {item.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
