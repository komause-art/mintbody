import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Leaf, Settings } from 'lucide-react'
import type {
  AppState,
  ConditionTag,
  DailyRecord,
  ExerciseEntry,
  FavoriteMeal,
  MealCategory,
  MealEntry,
  TabId,
  UserProfile,
} from './types'
import { addDays, formatFullDateJP, getTodayKey } from './lib/dates'
import {
  createBlankState,
  createEmptyRecord,
  createId,
  createSampleState,
  loadState,
  saveState,
  stripSampleData,
} from './lib/storage'
import { BottomNav } from './components/BottomNav'
import { HomeTab } from './components/HomeTab'
import { LogTab } from './components/LogTab'
import { SettingsModal } from './components/SettingsModal'
import { Toast } from './components/Toast'
import type { ToastMessage } from './components/Toast'

// The chart library is large, so load it only when the roadmap is opened.
// A failed load (offline, or an old tab after a redeploy) must not blank the whole app.
const RoadmapTab = lazy(() =>
  import('./components/RoadmapTab')
    .then((m) => ({ default: m.RoadmapTab }))
    .catch(() => ({ default: RoadmapLoadError })),
)

function RoadmapLoadError() {
  return (
    <div className="py-10 text-center text-xs text-slate-500">
      <p>グラフ画面を読み込めませんでした。</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-3 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white"
      >
        再読み込み
      </button>
    </div>
  )
}

export function App() {
  const [state, setState] = useState<AppState>(() => loadState())
  const [activeTab, setActiveTab] = useState<TabId>('home')
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayKey())
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    setToast({ id: Date.now(), text, tone })
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
    }, 2800)
  }, [])

  useEffect(() => {
    if (!saveState(state)) {
      notify('保存できませんでした。設定からJSONバックアップを保存してください', 'error')
    }
  }, [state, notify])

  // When the app stays open past midnight, move "today" forward so new entries
  // are not recorded on the previous day.
  const todayRef = useRef(getTodayKey())
  useEffect(() => {
    const syncToday = () => {
      const today = getTodayKey()
      const previous = todayRef.current
      if (today === previous) return
      todayRef.current = today
      setSelectedDate((date) => (date === previous ? today : date))
    }
    document.addEventListener('visibilitychange', syncToday)
    const timer = window.setInterval(syncToday, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', syncToday)
      window.clearInterval(timer)
    }
  }, [])

  const currentRecord: DailyRecord = state.records[selectedDate] ?? createEmptyRecord(selectedDate)
  const yesterdayKey = addDays(selectedDate, -1)
  const yesterdayRecord: DailyRecord | undefined = state.records[yesterdayKey]

  const updateDayRecord = useCallback(
    (date: string, updater: (prev: DailyRecord) => DailyRecord) => {
      setState((prev) => {
        const existing = prev.records[date] ?? createEmptyRecord(date)
        return {
          ...prev,
          records: {
            ...prev.records,
            [date]: updater(existing),
          },
        }
      })
    },
    [],
  )

  const handleUpdateWeight = useCallback(
    (weight: number | undefined) => {
      updateDayRecord(selectedDate, (prev) => ({ ...prev, weight }))
      notify(weight !== undefined ? `体重 ${weight.toFixed(1)}kg を保存しました` : '体重をクリアしました', 'success')
    },
    [selectedDate, updateDayRecord, notify],
  )

  const handleUpdateCondition = useCallback(
    (patch: {
      conditionScore?: 1 | 2 | 3 | 4 | 5
      conditionTags?: ConditionTag[]
      conditionNote?: string
    }) => {
      updateDayRecord(selectedDate, (prev) => ({
        ...prev,
        ...patch,
      }))
    },
    [selectedDate, updateDayRecord],
  )

  const handleToggleFavoriteMeal = useCallback(
    (meal: {
      name: string
      kcal: number
      protein: number
      fat: number
      carbs: number
      category: MealCategory
    }) => {
      setState((prev) => {
        const matchIndex = prev.favorites.findIndex(
          (f) => f.name.trim().toLowerCase() === meal.name.trim().toLowerCase() && f.kcal === meal.kcal,
        )
        if (matchIndex >= 0) {
          const nextFavs = prev.favorites.filter((_, idx) => idx !== matchIndex)
          notify('「よく食べる」から外しました', 'info')
          return { ...prev, favorites: nextFavs }
        }
        const fav: FavoriteMeal = {
          id: createId('fav'),
          name: meal.name.trim(),
          kcal: meal.kcal,
          protein: meal.protein,
          fat: meal.fat,
          carbs: meal.carbs,
          category: meal.category,
          createdAt: new Date().toISOString(),
        }
        notify('「よく食べる」に登録しました', 'success')
        return { ...prev, favorites: [fav, ...prev.favorites] }
      })
    },
    [notify],
  )

  const handleAddMeal = useCallback(
    (meal: Omit<MealEntry, 'id' | 'createdAt'>, alsoFavorite?: boolean) => {
      const entry: MealEntry = {
        ...meal,
        id: createId('m'),
        createdAt: new Date().toISOString(),
      }
      setState((prev) => {
        const existing = prev.records[selectedDate] ?? createEmptyRecord(selectedDate)
        let nextFavs = prev.favorites
        if (alsoFavorite) {
          const already = prev.favorites.some(
            (f) =>
              f.name.trim().toLowerCase() === meal.name.trim().toLowerCase() &&
              f.kcal === meal.kcal,
          )
          if (!already) {
            nextFavs = [
              {
                id: createId('fav'),
                name: meal.name.trim(),
                kcal: meal.kcal,
                protein: meal.protein,
                fat: meal.fat,
                carbs: meal.carbs,
                category: meal.category,
                createdAt: new Date().toISOString(),
              },
              ...prev.favorites,
            ]
          }
        }
        return {
          ...prev,
          favorites: nextFavs,
          records: {
            ...prev.records,
            [selectedDate]: {
              ...existing,
              meals: [...existing.meals, entry],
            },
          },
        }
      })
    },
    [selectedDate],
  )

  const handleUpdateMeal = useCallback(
    (mealId: string, patch: Partial<Omit<MealEntry, 'id' | 'createdAt'>>) => {
      updateDayRecord(selectedDate, (prev) => ({
        ...prev,
        meals: prev.meals.map((m) => (m.id === mealId ? { ...m, ...patch } : m)),
      }))
    },
    [selectedDate, updateDayRecord],
  )

  const handleDeleteMeal = useCallback(
    (mealId: string) => {
      updateDayRecord(selectedDate, (prev) => ({
        ...prev,
        meals: prev.meals.filter((m) => m.id !== mealId),
      }))
      notify('食事を削除しました', 'info')
    },
    [selectedDate, updateDayRecord, notify],
  )

  const handleCopyYesterdayMeals = useCallback(() => {
    const prevMeals = yesterdayRecord?.meals ?? []
    if (prevMeals.length === 0) {
      notify('前日の食事記録がありません', 'info')
      return
    }
    const nowIso = new Date().toISOString()
    const copied: MealEntry[] = prevMeals.map((m) => ({
      ...m,
      id: createId('m'),
      source: 'copied',
      createdAt: nowIso,
    }))
    updateDayRecord(selectedDate, (prev) => ({
      ...prev,
      meals: [...prev.meals, ...copied],
    }))
    notify(`前日の食事 ${copied.length}件をコピーしました`, 'success')
  }, [yesterdayRecord, selectedDate, updateDayRecord, notify])

  const handleAddFavoriteToDay = useCallback(
    (fav: FavoriteMeal) => {
      handleAddMeal({
        name: fav.name,
        kcal: fav.kcal,
        protein: fav.protein,
        fat: fav.fat,
        carbs: fav.carbs,
        category: fav.category,
        source: 'favorite',
      })
      notify(`${fav.name} を追加しました`, 'success')
    },
    [handleAddMeal, notify],
  )

  const handleRemoveFavorite = useCallback(
    (favId: string) => {
      setState((prev) => ({
        ...prev,
        favorites: prev.favorites.filter((f) => f.id !== favId),
      }))
      notify('お気に入りから削除しました', 'info')
    },
    [notify],
  )

  const handleAddExercise = useCallback(
    (ex: Omit<ExerciseEntry, 'id' | 'createdAt'>) => {
      const entry: ExerciseEntry = {
        ...ex,
        id: createId('ex'),
        createdAt: new Date().toISOString(),
      }
      updateDayRecord(selectedDate, (prev) => {
        const nextTags = prev.conditionTags.includes('運動あり')
          ? prev.conditionTags
          : [...prev.conditionTags, '運動あり' as ConditionTag]
        return {
          ...prev,
          exercises: [...prev.exercises, entry],
          conditionTags: nextTags,
        }
      })
    },
    [selectedDate, updateDayRecord],
  )

  const handleQuickAddExercise = useCallback(
    (name: string, minutes: number, kcal: number) => {
      handleAddExercise({ name, minutes, kcal })
      notify(`${name} ${minutes}分（-${kcal} kcal）を記録しました`, 'success')
    },
    [handleAddExercise, notify],
  )

  const handleDeleteExercise = useCallback(
    (exId: string) => {
      updateDayRecord(selectedDate, (prev) => ({
        ...prev,
        exercises: prev.exercises.filter((e) => e.id !== exId),
      }))
      notify('運動を削除しました', 'info')
    },
    [selectedDate, updateDayRecord, notify],
  )

  const handleAutoAdjustTargetDate = useCallback(
    (newTargetDate: string, newTargetIntake: number) => {
      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          targetDate: newTargetDate,
        },
      }))
      notify(
        `目標日を ${formatFullDateJP(newTargetDate)}（目安 ${newTargetIntake.toLocaleString()} kcal）に調整しました`,
        'success',
      )
    },
    [notify],
  )

  const handleSaveProfileAndSettings = useCallback(
    (profile: UserProfile, settings: AppState['settings']) => {
      setState((prev) => ({
        ...prev,
        profile,
        settings,
      }))
      notify('設定を保存しました', 'success')
    },
    [notify],
  )

  const handleStartOwnData = useCallback(
    (profile: UserProfile, settings: AppState['settings']) => {
      setState((prev) => ({ ...stripSampleData(prev), profile, settings }))
      notify('あなたの情報で始めました', 'success')
    },
    [notify],
  )

  const handleImportState = useCallback(
    (nextState: AppState, summaryText: string) => {
      setState(nextState)
      notify(summaryText, 'success')
    },
    [notify],
  )

  const handleResetBlank = useCallback(() => {
    setState((prev) => createBlankState(prev.profile, prev.settings))
    notify('記録を空にしてスタートしました', 'info')
  }, [notify])

  const handleLoadSample = useCallback(() => {
    setState((prev) => {
      const sample = createSampleState()
      return {
        ...sample,
        settings: prev.settings,
      }
    })
    setSelectedDate(getTodayKey())
    notify('サンプルデータを読み込みました', 'success')
  }, [notify])

  return (
    <div className="min-h-dvh bg-[#f5f9f7] text-slate-800">
      {/* Sticky Minimal Header */}
      <header className="sticky top-0 z-20 border-b border-[#e5eee8]/90 bg-[#f5f9f7]/88 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <Leaf className="h-4 w-4" strokeWidth={2.4} />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold tracking-tight text-slate-900">MintBody</span>
                <span className="rounded-full bg-emerald-100/80 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800">
                  v2
                </span>
              </div>
              {state.isSampleData && (
                <p className="text-[10px] font-medium text-emerald-700/80">
                  デモデータ表示中（設定から初期化可）
                </p>
              )}
            </div>
          </div>

          <button
            id="open-settings-btn"
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="設定とバックアップを開く"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#e0eae4] bg-white px-3 text-xs font-semibold text-slate-700 shadow-[0_1px_2px_rgba(15,41,31,0.03)] transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 active:scale-95"
          >
            <Settings className="h-4 w-4 text-emerald-600" />
            <span>設定</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-lg px-4 pb-28 pt-4">
        {activeTab === 'home' && (
          <HomeTab
            key={`${selectedDate}-${state.isSampleData}`}
            selectedDate={selectedDate}
            onDateChange={setSelectedDate}
            record={currentRecord}
            allRecords={state.records}
            profile={state.profile}
            onUpdateWeight={handleUpdateWeight}
            onUpdateCondition={handleUpdateCondition}
            onQuickAddExercise={handleQuickAddExercise}
            onAutoAdjustTargetDate={handleAutoAdjustTargetDate}
            onGoToLog={() => setActiveTab('log')}
            isSampleData={state.isSampleData}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {activeTab === 'log' && (
          <LogTab
            key={`${selectedDate}-${currentRecord.weight ?? ''}`}
            selectedDate={selectedDate}
            onDateChange={setSelectedDate}
            record={currentRecord}
            yesterdayRecord={yesterdayRecord}
            allRecords={state.records}
            profile={state.profile}
            geminiApiKey={state.settings.geminiApiKey}
            geminiModel={state.settings.geminiModel}
            favorites={state.favorites}
            onAddMeal={handleAddMeal}
            onUpdateMeal={handleUpdateMeal}
            onDeleteMeal={handleDeleteMeal}
            onCopyYesterdayMeals={handleCopyYesterdayMeals}
            onToggleFavoriteMeal={handleToggleFavoriteMeal}
            onAddFavoriteToDay={handleAddFavoriteToDay}
            onRemoveFavorite={handleRemoveFavorite}
            onAddExercise={handleAddExercise}
            onDeleteExercise={handleDeleteExercise}
            onOpenSettings={() => setSettingsOpen(true)}
            notify={notify}
          />
        )}

        {activeTab === 'roadmap' && (
          <Suspense fallback={<p className="py-10 text-center text-xs text-slate-400">読み込み中...</p>}>
            <RoadmapTab
              records={state.records}
              profile={state.profile}
              onJumpToDate={(date) => {
                setSelectedDate(date)
                setActiveTab('home')
              }}
            />
          </Suspense>
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        onSelect={(tab) => {
          setActiveTab(tab)
          window.scrollTo({ top: 0, behavior: 'auto' })
        }}
      />

      {settingsOpen && (
        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          state={state}
          onSaveProfileAndSettings={handleSaveProfileAndSettings}
          onStartOwnData={handleStartOwnData}
          onImportState={handleImportState}
          onResetBlank={handleResetBlank}
          onLoadSample={handleLoadSample}
          notify={notify}
        />
      )}

      <Toast toast={toast} />
    </div>
  )
}

export default App
