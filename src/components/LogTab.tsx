import { useRef, useState } from 'react'
import {
  AlertCircle,
  Camera,
  Copy,
  Dumbbell,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Utensils,
  X,
} from 'lucide-react'
import { MEAL_CATEGORIES } from '../types'
import type {
  DailyRecord,
  ExerciseEntry,
  FavoriteMeal,
  MealCategory,
  MealEntry,
  ParsedMealSuggestion,
  UserProfile,
} from '../types'
import { addDays, formatShortDate } from '../lib/dates'
import { analyzeMealWithGemini, resizeImageToJpeg } from '../lib/gemini'
import type { ResizedImageResult } from '../lib/gemini'
import {
  calculateExerciseKcal,
  calculateMetabolicSummary,
  getExercisePresets,
} from '../lib/metabolism'
import { DateNavigator } from './DateNavigator'

interface LogTabProps {
  selectedDate: string
  onDateChange: (date: string) => void
  record: DailyRecord
  yesterdayRecord?: DailyRecord
  allRecords: Record<string, DailyRecord>
  profile: UserProfile
  geminiApiKey: string
  geminiModel: string
  favorites: FavoriteMeal[]
  onAddMeal: (meal: Omit<MealEntry, 'id' | 'createdAt'>, alsoFavorite?: boolean) => void
  onUpdateMeal: (mealId: string, patch: Partial<Omit<MealEntry, 'id' | 'createdAt'>>) => void
  onDeleteMeal: (mealId: string) => void
  onCopyYesterdayMeals: () => void
  onToggleFavoriteMeal: (meal: {
    name: string
    kcal: number
    protein: number
    fat: number
    carbs: number
    category: MealCategory
  }) => void
  onAddFavoriteToDay: (fav: FavoriteMeal) => void
  onRemoveFavorite: (favId: string) => void
  onAddExercise: (ex: Omit<ExerciseEntry, 'id' | 'createdAt'>) => void
  onDeleteExercise: (exId: string) => void
  onOpenSettings: () => void
  notify: (text: string, tone?: 'success' | 'error' | 'info') => void
}

function isSameMealAsFav(meal: { name: string; kcal: number }, fav: FavoriteMeal): boolean {
  return meal.name.trim().toLowerCase() === fav.name.trim().toLowerCase() && meal.kcal === fav.kcal
}

function guessMealCategory(): MealCategory {
  const hour = new Date().getHours()
  if (hour >= 4 && hour < 11) return 'breakfast'
  if (hour >= 11 && hour < 15) return 'lunch'
  if (hour >= 17 && hour < 23) return 'dinner'
  return 'snack'
}

export function LogTab({
  selectedDate,
  onDateChange,
  record,
  yesterdayRecord,
  allRecords,
  profile,
  geminiApiKey,
  geminiModel,
  favorites,
  onAddMeal,
  onUpdateMeal,
  onDeleteMeal,
  onCopyYesterdayMeals,
  onToggleFavoriteMeal,
  onAddFavoriteToDay,
  onRemoveFavorite,
  onAddExercise,
  onDeleteExercise,
  onOpenSettings,
  notify,
}: LogTabProps) {
  const summary = calculateMetabolicSummary(allRecords, profile, selectedDate)
  const latestWeight = summary.effectiveWeight.weight
  const yesterdayKey = addDays(selectedDate, -1)
  const yesterdayMealsCount = yesterdayRecord?.meals.length ?? 0

  // Sub-section tab inside Log view for uncluttered mobile rhythm
  const [logMode, setLogMode] = useState<'meal' | 'exercise'>('meal')

  // AI meal analyzer state
  const [aiText, setAiText] = useState('')
  const [aiImage, setAiImage] = useState<ResizedImageResult | null>(null)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const analyzingLockRef = useRef(false)
  const [aiError, setAiError] = useState<{ message: string; rawSnippet?: string } | null>(null)
  const [aiResults, setAiResults] = useState<(ParsedMealSuggestion & { category: MealCategory })[]>([])
  const [aiSkipped, setAiSkipped] = useState<string[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Manual meal form state
  const [editingMealId, setEditingMealId] = useState<string | null>(null)
  const [mealName, setMealName] = useState('')
  const [mealKcal, setMealKcal] = useState('')
  const [mealP, setMealP] = useState('')
  const [mealF, setMealF] = useState('')
  const [mealC, setMealC] = useState('')
  const [mealCategory, setMealCategory] = useState<MealCategory>(guessMealCategory)
  const [mealSource, setMealSource] = useState<MealEntry['source']>('manual')
  const [alsoFavorite, setAlsoFavorite] = useState(false)

  // Exercise form state
  const presets = getExercisePresets()
  const [exName, setExName] = useState('ウォーキング')
  const [exMinutes, setExMinutes] = useState('30')
  const [exKcal, setExKcal] = useState(String(calculateExerciseKcal(3.5, latestWeight, 30)))

  const resetMealForm = () => {
    setEditingMealId(null)
    setMealName('')
    setMealKcal('')
    setMealP('')
    setMealF('')
    setMealC('')
    setMealSource('manual')
    setAlsoFavorite(false)
  }

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setAiError(null)
    try {
      const resized = await resizeImageToJpeg(file, 800, 0.78)
      setAiImage(resized)
    } catch (err) {
      setAiError({
        message: err instanceof Error ? err.message : '画像の圧縮に失敗しました。',
      })
    }
  }

  const handleAnalyzeMeal = async () => {
    // Hard double-submit lock
    if (analyzingLockRef.current || isAnalyzing) return
    analyzingLockRef.current = true
    setIsAnalyzing(true)
    setAiError(null)
    setAiResults([])
    setAiSkipped([])

    try {
      const result = await analyzeMealWithGemini({
        apiKey: geminiApiKey,
        model: geminiModel,
        description: aiText,
        image: aiImage,
      })

      if (!result.ok) {
        setAiError({ message: result.error, rawSnippet: result.rawSnippet })
        return
      }

      const fallback = guessMealCategory()
      setAiResults(result.meals.map((m) => ({ ...m, category: m.category ?? fallback })))
      setAiSkipped(result.skipped)
      notify(`${result.meals.length}品を読み取りました。確認して追加してください`, 'success')
    } finally {
      analyzingLockRef.current = false
      setIsAnalyzing(false)
    }
  }

  const handleAddAiResults = () => {
    for (const m of aiResults) {
      onAddMeal({
        name: m.name,
        kcal: m.kcal,
        protein: m.protein,
        fat: m.fat,
        carbs: m.carbs,
        category: m.category,
        source: 'ai',
      })
    }
    notify(`${aiResults.length}品を記録しました`, 'success')
    setAiResults([])
    setAiSkipped([])
    setAiText('')
    setAiImage(null)
  }

  const handleMealSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const name = mealName.trim()
    const kcal = Math.round(Number.parseFloat(mealKcal))
    if (!name || !Number.isFinite(kcal) || kcal <= 0) {
      notify('料理名とカロリー（1以上）を入力してください', 'error')
      return
    }
    const protein = Math.max(0, Math.round((Number.parseFloat(mealP) || 0) * 10) / 10)
    const fat = Math.max(0, Math.round((Number.parseFloat(mealF) || 0) * 10) / 10)
    const carbs = Math.max(0, Math.round((Number.parseFloat(mealC) || 0) * 10) / 10)

    if (editingMealId) {
      onUpdateMeal(editingMealId, { name, kcal, protein, fat, carbs, category: mealCategory })
      if (alsoFavorite) {
        const exists = favorites.some((f) => isSameMealAsFav({ name, kcal }, f))
        if (!exists) {
          onToggleFavoriteMeal({ name, kcal, protein, fat, carbs, category: mealCategory })
        }
      }
      notify('食事を更新しました', 'success')
    } else {
      onAddMeal(
        { name, kcal, protein, fat, carbs, category: mealCategory, source: mealSource },
        alsoFavorite,
      )
      notify(alsoFavorite ? '食事とお気に入りに登録しました' : '食事を記録しました', 'success')
    }
    resetMealForm()
  }

  const startEditMeal = (meal: MealEntry) => {
    setLogMode('meal')
    setEditingMealId(meal.id)
    setMealName(meal.name)
    setMealKcal(String(meal.kcal))
    setMealP(String(meal.protein))
    setMealF(String(meal.fat))
    setMealC(String(meal.carbs))
    setMealCategory(meal.category)
    setMealSource(meal.source)
    setAlsoFavorite(false)
    document.getElementById('manual-meal-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const handleSelectExercisePreset = (name: string, mets: number, defaultMinutes: number) => {
    setExName(name)
    setExMinutes(String(defaultMinutes))
    setExKcal(String(calculateExerciseKcal(mets, latestWeight, defaultMinutes)))
  }

  const handleExMinutesChange = (val: string) => {
    setExMinutes(val)
    const mins = Number.parseInt(val, 10)
    const matched = presets.find((p) => p.name === exName)
    if (matched && Number.isFinite(mins) && mins > 0) {
      setExKcal(String(calculateExerciseKcal(matched.mets, latestWeight, mins)))
    }
  }

  const handleExerciseSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const name = exName.trim()
    const minutes = Math.round(Number.parseFloat(exMinutes))
    const kcal = Math.round(Number.parseFloat(exKcal))
    if (!name || !Number.isFinite(minutes) || minutes <= 0 || !Number.isFinite(kcal) || kcal <= 0) {
      notify('運動名・時間・消費kcalを入力してください', 'error')
      return
    }
    onAddExercise({ name, minutes, kcal })
    notify(`${name} ${minutes}分を記録しました`, 'success')
  }

  const totalMealKcal = Math.round(record.meals.reduce((s, m) => s + m.kcal, 0))
  const totalExKcal = Math.round(record.exercises.reduce((s, e) => s + e.kcal, 0))

  const hasAnyRecord =
    record.weight !== undefined ||
    record.meals.length > 0 ||
    record.exercises.length > 0 ||
    record.conditionTags.length > 0 ||
    record.conditionScore !== undefined

  return (
    <div className="space-y-4 animate-fade-up">
      <DateNavigator
        selectedDate={selectedDate}
        onChange={onDateChange}
        hasRecord={hasAnyRecord}
      />

      {/* Compact Segmented Switcher */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#eaf2ee] p-1">
        <button
          id="log-mode-meal"
          type="button"
          onClick={() => setLogMode('meal')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
            logMode === 'meal'
              ? 'bg-white text-emerald-800 shadow-xs'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          <Utensils className="h-3.5 w-3.5" />
          食事（<span className="tabular-nums">{totalMealKcal.toLocaleString()}</span> kcal）
        </button>
        <button
          id="log-mode-exercise"
          type="button"
          onClick={() => setLogMode('exercise')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
            logMode === 'exercise'
              ? 'bg-white text-emerald-800 shadow-xs'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          <Dumbbell className="h-3.5 w-3.5" />
          運動（<span className="tabular-nums">{totalExKcal.toLocaleString()}</span> kcal）
        </button>
      </div>

      {logMode === 'meal' ? (
        <>
          {/* Requirement #5: Zero-friction Actions (Copy Yesterday + Favorites 1-tap) */}
          <section className="app-card p-4 space-y-3.5" aria-label="クイック入力">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">かんたん再利用</h2>
              <button
                id="copy-yesterday-meals-btn"
                type="button"
                disabled={yesterdayMealsCount === 0}
                onClick={onCopyYesterdayMeals}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                  yesterdayMealsCount > 0
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
                }`}
              >
                <Copy className="h-3.5 w-3.5" />
                {yesterdayMealsCount > 0
                  ? `昨日の食事をコピー（${yesterdayMealsCount}件）`
                  : `前日（${formatShortDate(yesterdayKey)}）の記録なし`}
              </button>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                  よく食べる（1タップで追加）
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums">{favorites.length}件</span>
              </div>

              {favorites.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-400">
                  登録済みの食事の「☆」をタップすると、ここに並んで次回から1タップで追加できます。
                </p>
              ) : (
                <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {favorites.map((fav) => (
                    <div
                      key={fav.id}
                      className="group relative flex shrink-0 items-center rounded-xl border border-[#dfe9e3] bg-[#f7fbf9] pr-1 transition hover:border-emerald-300 hover:bg-emerald-50/70"
                    >
                      <button
                        type="button"
                        onClick={() => onAddFavoriteToDay(fav)}
                        className="flex flex-col items-start px-3 py-2 text-left active:scale-[0.98]"
                      >
                        <span className="max-w-[160px] truncate text-xs font-semibold text-slate-800">
                          {fav.name}
                        </span>
                        <span className="mt-0.5 text-[10px] font-medium text-emerald-700 tabular-nums">
                          ＋ {fav.kcal} kcal
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveFavorite(fav.id)}
                        aria-label={`${fav.name}をお気に入りから削除`}
                        className="rounded-lg p-1 text-slate-300 transition hover:bg-white hover:text-rose-500"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Requirement #2: Robust AI Meal Analyzer */}
          <section className="app-card p-4 space-y-3" aria-label="AI食事解析">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">AIでカロリー推定</h2>
                  <p className="text-[11px] text-slate-400">
                    写真自動リサイズ（長辺800px JPEG）対応
                  </p>
                </div>
              </div>
              {!geminiApiKey && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-emerald-50 hover:text-emerald-700"
                >
                  APIキー設定
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              <textarea
                id="ai-meal-input"
                rows={4}
                placeholder="例：朝はトーストと牛乳、昼はラーメン、夜はご飯1杯と焼き魚と味噌汁"
                value={aiText}
                onChange={(e) => setAiText(e.target.value)}
                disabled={isAnalyzing}
                className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100 disabled:opacity-60"
              />

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImagePick}
                disabled={isAnalyzing}
                className="hidden"
              />

              {aiImage && (
                <div className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-2">
                  <img
                    src={aiImage.dataUrl}
                    alt="解析する食事写真"
                    className="h-14 w-14 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1 text-[11px] text-slate-600 tabular-nums">
                    <div className="font-semibold text-emerald-800">リサイズ済み JPEG</div>
                    <div>
                      {aiImage.width}×{aiImage.height}px ・ {aiImage.sizeKb}KB
                      <span className="text-slate-400">（元 {aiImage.originalSizeKb}KB）</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => setAiImage(null)}
                    aria-label="画像を削除"
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-rose-500 disabled:opacity-50"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Camera className="h-4 w-4 text-emerald-600" />
                  写真を選ぶ
                </button>
                <button
                  id="ai-analyze-btn"
                  type="button"
                  disabled={isAnalyzing || (!aiText.trim() && !aiImage)}
                  onClick={handleAnalyzeMeal}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-emerald-300"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      解析中（二重送信防止中）...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" />
                      AIで解析する
                    </>
                  )}
                </button>
              </div>
            </div>

            {aiError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50/90 p-3 text-xs text-rose-900"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="font-medium leading-relaxed">{aiError.message}</p>
                    {aiError.rawSnippet && (
                      <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-rose-200/80 bg-white/80 p-2 font-mono text-[10px] text-rose-800">
                        {aiError.rawSnippet}
                      </pre>
                    )}
                  </div>
                </div>
              </div>
            )}

            {aiSkipped.length > 0 && (
              <p role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                読み取れなかった項目：{aiSkipped.join('、')}（下の手動登録で追加してください）
              </p>
            )}

            {aiResults.length > 0 && (
              <div id="ai-results" className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                <p className="text-xs font-semibold text-emerald-900">
                  読み取り結果（推定値）。抜けや区分の違いがないか確認してください
                </p>
                <ul className="divide-y divide-emerald-100">
                  {aiResults.map((m, i) => (
                    <li key={i} className="flex items-center gap-2 py-2">
                      <select
                        aria-label={`${m.name}の食事区分`}
                        value={m.category}
                        onChange={(e) =>
                          setAiResults((list) =>
                            list.map((x, j) => (j === i ? { ...x, category: e.target.value as MealCategory } : x)),
                          )
                        }
                        className="shrink-0 rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-xs"
                      >
                        {MEAL_CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <span className="min-w-0 flex-1 text-xs text-slate-800">{m.name}</span>
                      <span className="shrink-0 text-xs font-semibold tabular-nums">{m.kcal} kcal</span>
                      <button
                        type="button"
                        onClick={() => setAiResults((list) => list.filter((_, j) => j !== i))}
                        aria-label={`${m.name}を除く`}
                        className="rounded-lg p-1 text-slate-400 hover:text-rose-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  id="ai-add-all-btn"
                  type="button"
                  onClick={handleAddAiResults}
                  className="w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  {formatShortDate(selectedDate)}に{aiResults.length}品（合計{' '}
                  {aiResults.reduce((s, m) => s + m.kcal, 0).toLocaleString()} kcal）を追加
                </button>
              </div>
            )}
          </section>

          {/* Manual Meal Entry / Edit Form */}
          <form
            id="manual-meal-form"
            onSubmit={handleMealSubmit}
            className="app-card p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                {editingMealId ? '食事を編集' : '食事を手動登録'}
              </h2>
              {editingMealId && (
                <button
                  type="button"
                  onClick={resetMealForm}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  キャンセル
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="食事区分">
              {MEAL_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setMealCategory(cat.id)}
                  className={`rounded-xl py-1.5 text-xs font-semibold transition ${
                    mealCategory === cat.id
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <input
                id="meal-name-input"
                type="text"
                placeholder="料理名（例：鶏むね定食）"
                value={mealName}
                onChange={(e) => setMealName(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100 sm:col-span-2"
              />
              <div className="relative">
                <input
                  id="meal-kcal-input"
                  type="number"
                  min="1"
                  max="10000"
                  inputMode="numeric"
                  placeholder="kcal"
                  value={mealKcal}
                  onChange={(e) => setMealKcal(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 pr-10 text-right text-sm font-semibold text-slate-900 tabular-nums placeholder:font-normal placeholder:text-slate-400 outline-none transition focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                  kcal
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <MiniNumberField label="P (g)" value={mealP} onChange={setMealP} />
              <MiniNumberField label="F (g)" value={mealF} onChange={setMealF} />
              <MiniNumberField label="C (g)" value={mealC} onChange={setMealC} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 select-none">
                <input
                  type="checkbox"
                  checked={alsoFavorite}
                  onChange={(e) => setAlsoFavorite(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-400"
                />
                「よく食べる」にも登録する
              </label>

              <button
                id="meal-submit-btn"
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5" />
                {editingMealId ? '更新する' : '食事を追加'}
              </button>
            </div>
          </form>

          {/* Meal List for Selected Date */}
          <section className="app-card p-4 space-y-2.5" aria-label="登録済みの食事一覧">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                {formatShortDate(selectedDate)} の食事ログ
              </h2>
              <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                合計 {totalMealKcal.toLocaleString()} kcal
              </span>
            </div>

            {record.meals.length === 0 ? (
              <p className="rounded-xl bg-slate-50 px-3 py-5 text-center text-xs text-slate-400">
                この日の食事はまだ記録されていません。
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {record.meals.map((meal) => {
                  const isFav = favorites.some((f) => isSameMealAsFav(meal, f))
                  const catLabel =
                    MEAL_CATEGORIES.find((c) => c.id === meal.category)?.label ?? '食事'
                  return (
                    <li key={meal.id} className="flex items-start justify-between gap-2 py-3 first:pt-1 last:pb-1">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            {catLabel}
                          </span>
                          <span className="truncate text-sm font-semibold text-slate-800">
                            {meal.name}
                          </span>
                          {meal.source === 'ai' && (
                            <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              AI
                            </span>
                          )}
                          {meal.source === 'copied' && (
                            <span className="rounded-md bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700">
                              コピー
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-500 tabular-nums">
                          <strong className="font-semibold text-slate-800">
                            {meal.kcal.toLocaleString()} kcal
                          </strong>
                          <span className="ml-2 text-[11px] text-slate-400">
                            P {meal.protein}g・F {meal.fat}g・C {meal.carbs}g
                          </span>
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onToggleFavoriteMeal(meal)}
                          aria-label={isFav ? 'お気に入り解除' : 'お気に入り登録'}
                          title={isFav ? 'お気に入り解除' : 'よく食べるに登録'}
                          className={`rounded-lg p-1.5 transition hover:bg-amber-50 ${
                            isFav ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'
                          }`}
                        >
                          <Star className={`h-4 w-4 ${isFav ? 'fill-amber-400' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditMeal(meal)}
                          aria-label="食事を編集"
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingMealId === meal.id) resetMealForm()
                            onDeleteMeal(meal.id)
                          }}
                          aria-label="食事を削除"
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </>
      ) : (
        <>
          {/* Exercise Form */}
          <form onSubmit={handleExerciseSubmit} className="app-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">運動を記録</h2>
              <span className="text-[11px] text-slate-400 tabular-nums">
                体重 {latestWeight}kg で自動換算
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => {
                const active = exName === p.name
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => handleSelectExercisePreset(p.name, p.mets, p.defaultMinutes)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      active
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'
                    }`}
                  >
                    {p.name}
                  </button>
                )
              })}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <input
                type="text"
                placeholder="運動名"
                value={exName}
                onChange={(e) => setExName(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100"
              />
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="600"
                  inputMode="numeric"
                  value={exMinutes}
                  onChange={(e) => handleExMinutesChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 pr-8 text-right text-sm font-semibold tabular-nums outline-none focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                  分
                </span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="5000"
                  inputMode="numeric"
                  value={exKcal}
                  onChange={(e) => setExKcal(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 pr-10 text-right text-sm font-semibold tabular-nums outline-none focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                  kcal
                </span>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                id="exercise-submit-btn"
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5" />
                運動を追加
              </button>
            </div>
          </form>

          {/* Exercise List */}
          <section className="app-card p-4 space-y-2.5" aria-label="登録済みの運動一覧">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                {formatShortDate(selectedDate)} の運動ログ
              </h2>
              <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                消費 {totalExKcal.toLocaleString()} kcal
              </span>
            </div>

            {record.exercises.length === 0 ? (
              <p className="rounded-xl bg-slate-50 px-3 py-5 text-center text-xs text-slate-400">
                この日の運動はまだ記録されていません。
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {record.exercises.map((ex) => (
                  <li key={ex.id} className="flex items-center justify-between gap-2 py-3 first:pt-1 last:pb-1">
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{ex.name}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {ex.minutes}分 ・{' '}
                        <strong className="font-semibold text-emerald-700">
                          -{ex.kcal.toLocaleString()} kcal
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteExercise(ex.id)}
                      aria-label="運動を削除"
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function MiniNumberField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (val: string) => void
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-medium text-slate-400">{label}</span>
      <input
        type="number"
        step="0.1"
        min="0"
        max="1000"
        inputMode="decimal"
        placeholder="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-right text-xs font-medium text-slate-800 tabular-nums outline-none transition focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100"
      />
    </label>
  )
}
