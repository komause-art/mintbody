import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Leaf, Settings } from 'lucide-react'
import type {
  AppState,
  ConditionTag,
  DailyRecord,
  ExerciseEntry,
  FavoriteMeal,
  UserPrefs,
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
  downloadJsonBackup,
} from './lib/storage'
import { shouldRemindBackup, snoozeBackupReminder } from './lib/backup'
import { DateNavigator } from './components/DateNavigator'
import type { HealthLink } from './components/StepsCard'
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
import { isNativeApp, onBackButton, readHealth, scheduleReminders, writeBackupFile } from './lib/native'
import { mergeHealth } from './lib/healthMerge'
import { markBackupDone } from './lib/backup'
import { buildExportPayload } from './lib/storage'

const EMPTY_PREFS: UserPrefs = { customStaples: [], hiddenStaples: [] }

export function App() {
  const [state, setState] = useState<AppState>(() => loadState())
  const [activeTab, setActiveTab] = useState<TabId>('home')
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayKey())
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const [healthLink, setHealthLink] = useState<HealthLink>('checking')
  // ホーム上部の「朝・昼・夕・おやつ」から、記録欄の同じ時間帯を開く
  const [slotRequest, setSlotRequest] = useState<{ category: MealCategory; date: string; id: number }>()
  const toastTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info', action?: ToastMessage['action']) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    setToast({ id: Date.now(), text, tone, action })
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
    }, action ? 6000 : 2800)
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

  // ---- ここからAndroidアプリ版だけの処理 ----
  const syncHealth = useCallback(
    async (ask: boolean) => {
      if (ask) setHealthLink('syncing')
      try {
        const { days, allowed, stepsAllowed } = await readHealth(ask)
        // 許可画面を出している間の自動取り込みで、表示を上書きしない
        setHealthLink((prev) => {
          if (stepsAllowed) return !ask && prev === 'syncing' ? prev : 'linked'
          if (ask) return 'denied'
          return prev === 'denied' || prev === 'syncing' ? prev : 'unlinked'
        })
        setState((prev) => {
          if (prev.isSampleData) return prev
          const records = mergeHealth(prev.records, days)
          return records === prev.records ? prev : { ...prev, records }
        })
        if (ask) {
          notify(allowed ? '健康データを取り込みました' : '健康データの利用が許可されていません', allowed ? 'success' : 'error')
        }
      } catch (err) {
        setHealthLink((prev) => (ask ? 'error' : prev === 'checking' ? 'unlinked' : prev))
        if (ask) notify(err instanceof Error ? err.message : '健康データを読み取れませんでした', 'error')
      }
    },
    [notify],
  )

  const dinnerLoggedToday = Boolean(state.records[getTodayKey()]?.meals.some((m) => m.category === 'dinner'))

  // 起動時と、アプリに戻ったときに取り込む
  useEffect(() => {
    if (!isNativeApp || state.isSampleData) return
    const refresh = () => {
      if (document.visibilityState === 'visible') void syncHealth(false)
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [state.isSampleData, syncHealth])

  useEffect(() => {
    if (!isNativeApp) return
    const reschedule = () => void scheduleReminders(dinnerLoggedToday).catch(() => undefined)
    reschedule()
    document.addEventListener('visibilitychange', reschedule)
    return () => document.removeEventListener('visibilitychange', reschedule)
  }, [dinnerLoggedToday])

  const backupErrorShown = useRef(false)

  // 自動バックアップ（曜日ごとに1ファイル、直近7日分）。APIキーは含めない
  useEffect(() => {
    if (!isNativeApp || state.isSampleData || Object.keys(state.records).length === 0) return
    const timer = window.setTimeout(() => {
      writeBackupFile(`mintbody-auto-${new Date().getDay()}.json`, buildExportPayload(state)).then(
        markBackupDone,
        () => {
          // 記録のたびに出ると邪魔なので、起動中は1回だけ知らせる
          if (backupErrorShown.current) return
          backupErrorShown.current = true
          notify('自動バックアップに失敗しました。設定から保存してください', 'error')
        },
      )
    }, 2000)
    return () => window.clearTimeout(timer)
  }, [state, notify])

  useEffect(() => {
    if (!isNativeApp) return
    return onBackButton(() => {
      if (settingsOpen) setSettingsOpen(false)
      else if (activeTab !== 'home') setActiveTab('home')
      else return false
      return true
    })
  }, [settingsOpen, activeTab])

  const currentRecord: DailyRecord = state.records[selectedDate] ?? createEmptyRecord(selectedDate)
  const hasAnyRecord =
    currentRecord.weight !== undefined ||
    currentRecord.meals.length > 0 ||
    currentRecord.exercises.length > 0 ||
    currentRecord.conditionTags.length > 0 ||
    currentRecord.conditionScore !== undefined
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
      return entry.id
    },
    [selectedDate],
  )

  const handleQuickMeal = useCallback(
    (meal: Omit<MealEntry, 'id' | 'createdAt'>) => {
      const date = selectedDate
      const id = handleAddMeal(meal)
      notify(`${meal.name} を記録しました`, 'success', {
        label: '取り消す',
        run: () =>
          updateDayRecord(date, (prev) => ({ ...prev, meals: prev.meals.filter((m) => m.id !== id) })),
      })
    },
    [selectedDate, handleAddMeal, updateDayRecord, notify],
  )

  const prefs = state.prefs ?? EMPTY_PREFS
  const handleChangePrefs = useCallback((patch: Partial<UserPrefs>) => {
    setState((prev) => ({ ...prev, prefs: { ...EMPTY_PREFS, ...prev.prefs, ...patch } }))
  }, [])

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
      // 古いバックアップには表示の好みがないので、今の設定を残す
      setState((prev) => ({ ...nextState, prefs: nextState.prefs ?? prev.prefs }))
      notify(summaryText, 'success')
    },
    [notify],
  )

  const handleResetBlank = useCallback(() => {
    setState((prev) => ({ ...createBlankState(prev.profile, prev.settings), prefs: prev.prefs }))
    notify('記録を空にしてスタートしました', 'info')
  }, [notify])

  const handleLoadSample = useCallback(() => {
    setState((prev) => {
      const sample = createSampleState()
      return {
        ...sample,
        settings: prev.settings,
        prefs: prev.prefs,
      }
    })
    setSelectedDate(getTodayKey())
    notify('サンプルデータを読み込みました', 'success')
  }, [notify])

  return (
    <div className="min-h-dvh bg-canvas text-slate-800">
      {/* 日付と設定を1段にまとめる。左右の枠を同じ幅にして日付を中央に置く */}
      <header style={{ paddingTop: 'var(--safe-area-inset-top, env(safe-area-inset-top, 0px))' }} className="sticky top-0 z-20 border-b border-line bg-canvas">
        <div className="mx-auto flex h-13 max-w-lg items-center justify-between px-4">
          {activeTab === 'home' ? (
            <>
              <div className="w-16">
                {selectedDate === getTodayKey() ? (
                  <Leaf className="h-5 w-5 text-emerald-600" strokeWidth={2.4} role="img" aria-label="MintBody" />
                ) : (
                  <button
                    id="date-jump-today-btn"
                    type="button"
                    onClick={() => setSelectedDate(getTodayKey())}
                    className="text-xs font-bold whitespace-nowrap text-emerald-700"
                  >
                    今日へ
                  </button>
                )}
              </div>
              <DateNavigator selectedDate={selectedDate} onChange={setSelectedDate} hasRecord={hasAnyRecord} />
            </>
          ) : (
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Leaf className="h-5 w-5 text-emerald-600" strokeWidth={2.4} />
              MintBody
              {state.isSampleData && <span className="text-xs font-medium text-slate-500">デモデータ表示中</span>}
            </div>
          )}

          <div className="flex w-16 justify-end">
            <button
              id="open-settings-btn"
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="設定とバックアップを開く"
              className="-mr-3 flex h-11 w-11 items-center justify-center rounded-xl text-slate-700 active:bg-slate-200"
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-lg px-4 pb-24 pt-3">
        {activeTab === 'home' && (
          <HomeTab
            key={`${selectedDate}-${state.isSampleData}`}
            selectedDate={selectedDate}
            record={currentRecord}
            allRecords={state.records}
            profile={state.profile}
            onUpdateWeight={handleUpdateWeight}
            onUpdateCondition={handleUpdateCondition}
            onQuickAddExercise={handleQuickAddExercise}
            onDeleteExercise={handleDeleteExercise}
            onAutoAdjustTargetDate={handleAutoAdjustTargetDate}
            prefs={prefs}
            onChangePrefs={handleChangePrefs}
            healthLink={healthLink}
            onSyncHealth={() => void syncHealth(true)}
            onPickSlot={(category) =>
              setSlotRequest((prev) => ({ category, date: selectedDate, id: (prev?.id ?? 0) + 1 }))
            }
            needsBackup={shouldRemindBackup(state)}
            onBackup={() => {
              downloadJsonBackup(state).then(
                () => notify('バックアップを保存しました', 'success'),
                () => notify('バックアップを保存できませんでした', 'error'),
              )
            }}
            onSnoozeBackup={() => {
              snoozeBackupReminder()
              notify('3日後にもう一度お知らせします', 'info')
            }}
            recordSection={
            <LogTab
              key={selectedDate}
              selectedDate={selectedDate}
              slotRequest={slotRequest?.date === selectedDate ? slotRequest : undefined}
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
              prefs={prefs}
                onChangePrefs={handleChangePrefs}
                onQuickMeal={handleQuickMeal}
              onRemoveFavorite={handleRemoveFavorite}
              onAddExercise={handleAddExercise}
              onDeleteExercise={handleDeleteExercise}
              onOpenSettings={() => setSettingsOpen(true)}
              notify={notify}
            />
            }
            isSampleData={state.isSampleData}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {activeTab === 'roadmap' && (
          <Suspense fallback={<p className="py-10 text-center text-xs text-slate-500">読み込み中...</p>}>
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
          onSyncHealth={() => void syncHealth(true)}
          dinnerLoggedToday={dinnerLoggedToday}
        />
      )}

      <Toast toast={toast} onDone={() => setToast(null)} />
    </div>
  )
}

export default App
