import { useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarCheck2,
  Check,
  Footprints,
  Plus,
  Scale,
} from 'lucide-react'
import { CONDITION_LEVELS, CONDITION_TAGS } from '../types'
import type { ConditionTag, DailyRecord, UserPrefs, UserProfile } from '../types'
import { formatFullDateJP, formatShortDate, getTodayKey } from '../lib/dates'
import { buildExerciseRecommendation, calculateExerciseKcal, calculateMetabolicSummary } from '../lib/metabolism'
import {
  findExerciseMenu,
  getExerciseMenus,
  achievedBy,
} from '../lib/exerciseMenus'
import { DateNavigator } from './DateNavigator'

interface HomeTabProps {
  selectedDate: string
  onDateChange: (date: string) => void
  record: DailyRecord
  allRecords: Record<string, DailyRecord>
  profile: UserProfile
  onUpdateWeight: (weight: number | undefined) => void
  onUpdateCondition: (patch: {
    conditionScore?: 1 | 2 | 3 | 4 | 5
    conditionTags?: ConditionTag[]
    conditionNote?: string
  }) => void
  onQuickAddExercise: (name: string, minutes: number, kcal: number) => void
  onAutoAdjustTargetDate: (newTargetDate: string, newTargetIntake: number) => void
  /** 食事・運動の記録欄。同じ画面に続けて表示する。 */
  recordSection: React.ReactNode
  prefs: UserPrefs
  onChangePrefs: (patch: Partial<UserPrefs>) => void
  needsBackup: boolean
  onBackup: () => void
  onSnoozeBackup: () => void
  isSampleData?: boolean
  onOpenSettings: () => void
}

export function HomeTab({
  selectedDate,
  onDateChange,
  record,
  allRecords,
  profile,
  onUpdateWeight,
  onUpdateCondition,
  onQuickAddExercise,
  onAutoAdjustTargetDate,
  recordSection,
  prefs,
  onChangePrefs,
  needsBackup,
  onBackup,
  onSnoozeBackup,
  isSampleData,
  onOpenSettings,
}: HomeTabProps) {
  const [weightInput, setWeightInput] = useState(record.weight !== undefined ? String(record.weight) : '')
  const [noteInput, setNoteInput] = useState(record.conditionNote ?? '')
  // アプリ版の取り込みで体重が入ったら、入力欄にも反映する
  const [seenWeight, setSeenWeight] = useState(record.weight)
  if (record.weight !== seenWeight) {
    setSeenWeight(record.weight)
    setWeightInput(record.weight !== undefined ? String(record.weight) : '')
  }
  const [weightSavedPulse, setWeightSavedPulse] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [conditionOpen, setConditionOpen] = useState(false)

  const summary = calculateMetabolicSummary(allRecords, profile, selectedDate)
  const intakeKcal = Math.round(record.meals.reduce((s, m) => s + m.kcal, 0))
  const exerciseKcal = Math.round(record.exercises.reduce((s, e) => s + e.kcal, 0))
  const netKcal = intakeKcal - exerciseKcal
  // The goal shown to the user never goes below BMR.
  const goalIntake = Math.max(summary.bmr, summary.targetIntakeKcal)
  const remainingBudget = goalIntake - netKcal
  const overageKcal = Math.max(0, netKcal - goalIntake)

  // Daily exercise goal; step guide follows the MHLW 2023 physical activity guide.
  const exerciseMinutes = record.exercises.reduce((s, e) => s + e.minutes, 0)
  const menus = getExerciseMenus(profile.age)
  const menu = findExerciseMenu(menus, prefs.exerciseMenu ?? '')
  const menuKcal = calculateExerciseKcal(menu.mets, summary.effectiveWeight.weight, menu.minutes)
  const achieved = achievedBy(record.exercises, menus, menu.name)
  const stepGuide = profile.age >= 65 ? '6,000' : '8,000'

  const protein = Math.round(record.meals.reduce((s, m) => s + m.protein, 0) * 10) / 10
  const fat = Math.round(record.meals.reduce((s, m) => s + m.fat, 0) * 10) / 10
  const carbs = Math.round(record.meals.reduce((s, m) => s + m.carbs, 0) * 10) / 10

  // Rough macro guidance proportional to target intake
  const proteinGoal = Math.round(summary.effectiveWeight.weight * 1.3)
  const fatGoal = Math.round((goalIntake * 0.25) / 9)
  const carbsGoal = Math.max(80, Math.round((goalIntake - proteinGoal * 4 - fatGoal * 9) / 4))

  const progressRatio = goalIntake > 0 ? Math.min(1.25, Math.max(0, netKcal / goalIntake)) : 0
  const ringRadius = 56
  const ringCircumference = 2 * Math.PI * ringRadius
  const ringOffset = ringCircumference * (1 - Math.min(1, progressRatio))

  const exerciseRec = buildExerciseRecommendation(overageKcal, summary.effectiveWeight.weight, profile.age)

  const handleSaveWeight = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = weightInput.trim()
    if (!trimmed) {
      onUpdateWeight(undefined)
      return
    }
    const val = Number.parseFloat(trimmed)
    if (!Number.isFinite(val) || val < 20 || val > 300) return
    onUpdateWeight(Math.round(val * 10) / 10)
    setWeightSavedPulse(true)
    window.setTimeout(() => setWeightSavedPulse(false), 1200)
  }

  const toggleTag = (tag: ConditionTag) => {
    const exists = record.conditionTags.includes(tag)
    const next = exists
      ? record.conditionTags.filter((t) => t !== tag)
      : [...record.conditionTags, tag]
    onUpdateCondition({ conditionTags: next })
  }

  const hasAnyRecord =
    record.weight !== undefined ||
    record.meals.length > 0 ||
    record.exercises.length > 0 ||
    record.conditionTags.length > 0 ||
    record.conditionScore !== undefined

  const projectedSafeDeficit = Math.max(
    1,
    Math.round((summary.remainingWeightKg * 7200) / Math.max(1, summary.recommendedSafeDays)),
  )
  const projectedSafeIntake = Math.max(summary.bmr, summary.tdee - projectedSafeDeficit)

  return (
    <div className="space-y-4 animate-fade-up">
      <DateNavigator
        selectedDate={selectedDate}
        onChange={onDateChange}
        hasRecord={hasAnyRecord}
      />

      {/* Requirement #7: Safety Guard Banner with 1-tap auto-adjust (shown for current plan/today) */}
      {!isSampleData && selectedDate === getTodayKey() && summary.isBelowBmr && (
        <section
          id="safety-guard-banner"
          aria-label="安全ガイド警告"
          className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 shadow-[0_2px_10px_-6px_rgba(180,83,9,0.2)]"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1 space-y-2.5">
              <div>
                <h2 className="text-sm font-bold text-amber-950">
                  {summary.isPastTargetDate
                    ? '目標日を過ぎています'
                    : '目標摂取が基礎代謝を下回っています'}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-amber-900/90 tabular-nums">
                  {summary.isPastTargetDate ? (
                    <>新しい目標日を設定しましょう。それまでは基礎代謝を目安に表示します。</>
                  ) : (
                    <>
                      現在の目標日（{formatFullDateJP(profile.targetDate)}）では、目標摂取{' '}
                      <strong className="font-bold">{summary.targetIntakeKcal.toLocaleString()} kcal</strong>{' '}
                      が基礎代謝{' '}
                      <strong className="font-bold">{summary.bmr.toLocaleString()} kcal</strong>{' '}
                      より低くなります。下の目標は基礎代謝の値にしています。
                    </>
                  )}
                </p>
              </div>
              <button
                id="auto-adjust-target-date-btn"
                type="button"
                onClick={() =>
                  onAutoAdjustTargetDate(summary.recommendedSafeTargetDate, projectedSafeIntake)
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-amber-700 active:scale-[0.99] sm:w-auto"
              >
                <CalendarCheck2 className="h-4 w-4" />
                <span>
                  安全な目標日に自動調整する（{formatShortDate(summary.recommendedSafeTargetDate)}・
                  {projectedSafeIntake.toLocaleString()} kcal）
                </span>
              </button>
            </div>
          </div>
        </section>
      )}

      {isSampleData && (
        <section id="setup-card" className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
          <h2 className="text-sm font-bold text-emerald-950">いまの数値はデモ用です</h2>
          <p className="mt-1 text-xs leading-relaxed text-emerald-900">
            性別・年齢・身長・体重・目標を入力すると、あなた向けの目標になります。
          </p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="mt-2.5 w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white"
          >
            自分の情報を入力する
          </button>
        </section>
      )}

      {needsBackup && (
        <section id="backup-reminder" className="rounded-2xl border border-sky-200 bg-sky-50 p-3">
          <p className="text-xs leading-relaxed text-sky-950">記録はこの端末だけに保存されています。バックアップを保存しましょう。</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={onBackup} className="flex-1 rounded-xl bg-sky-700 py-2 text-xs font-semibold text-white">今すぐ保存</button>
            <button type="button" onClick={onSnoozeBackup} className="rounded-xl px-3 text-xs font-semibold text-sky-800">あとで</button>
          </div>
        </section>
      )}

      {/* Weight Quick Entry */}
      <section className="app-card p-4" aria-label="体重記録">
        <form onSubmit={handleSaveWeight} className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Scale className="h-4 w-4" />
            </div>
            <div>
              <label htmlFor="home-weight-input" className="block text-xs font-semibold text-slate-700">
                この日の体重
              </label>
              <span className="text-xs text-slate-400 tabular-nums">
                目標 {profile.targetWeight} kg（残り {Math.max(0, summary.remainingWeightKg)} kg）
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="relative">
              <input
                id="home-weight-input"
                type="number"
                step="0.1"
                min="20"
                max="300"
                inputMode="decimal"
                placeholder={String(summary.effectiveWeight.weight)}
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                className="w-20 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 pr-8 text-right text-sm font-semibold text-slate-900 tabular-nums outline-none transition focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                kg
              </span>
            </div>
            <button
              id="save-weight-btn"
              type="submit"
              className={`flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold transition active:scale-95 ${
                weightSavedPulse
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {weightSavedPulse ? <Check className="h-4 w-4" /> : '保存'}
            </button>
          </div>
        </form>
      </section>

      {/* Requirement #9: Condition & Context Tags */}
      <section className="app-card p-4" aria-label="体調とコンテキストタグ">
        <button
          id="toggle-condition"
          type="button"
          aria-expanded={conditionOpen}
          onClick={() => setConditionOpen(!conditionOpen)}
          className="flex w-full items-center justify-between"
        >
          <span className="text-sm font-bold text-slate-900">今日の体調</span>
          <span className="text-xs font-semibold text-emerald-700">
            {conditionOpen
              ? '閉じる'
              : record.conditionScore
                ? `${CONDITION_LEVELS.find((l) => l.score === record.conditionScore)?.label}・変更`
                : '記録する'}
          </span>
        </button>
        {conditionOpen && (
          <>

        {/* 5-level Condition Rating */}
        <div className="mt-3 grid grid-cols-5 gap-1.5" role="group" aria-label="体調スコア">
          {CONDITION_LEVELS.map((lv) => {
            const active = record.conditionScore === lv.score
            return (
              <button
                key={lv.score}
                type="button"
                onClick={() =>
                  onUpdateCondition({ conditionScore: active ? undefined : lv.score })
                }
                className={`flex flex-col items-center gap-0.5 rounded-xl border py-2 text-center transition active:scale-95 ${
                  active
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800 shadow-[0_1px_0_rgba(5,150,105,0.15)]'
                    : 'border-slate-200/80 bg-slate-50/70 text-slate-500 hover:bg-slate-100/80'
                }`}
              >
                <span className="text-sm font-bold tabular-nums">{lv.score}</span>
                <span className="text-xs font-medium">{lv.label}</span>
              </button>
            )
          })}
        </div>

        {/* Context Tag Chips */}
        <div className="mt-3.5">
          <p className="mb-2 text-xs font-medium text-slate-500">コンテキストタグ</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="体調タグ選択">
            {CONDITION_TAGS.map((tag) => {
              const selected = record.conditionTags.includes(tag)
              return (
                <button
                  key={tag}
                  id={`tag-${tag}`}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  aria-pressed={selected}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition active:scale-95 ${
                    selected
                      ? 'border-emerald-500 bg-emerald-600 text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:bg-emerald-50/50'
                  }`}
                >
                  {selected && <Check className="h-3 w-3" />}
                  {tag}
                </button>
              )
            })}
          </div>
        </div>

        {/* Optional 1-line memo */}
        <div className="mt-3.5 flex gap-2">
          <input
            id="condition-note-input"
            type="text"
            placeholder="ひとことメモ（例：よく眠れた、塩分多めなど）"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            onBlur={() => {
              if ((record.conditionNote ?? '') !== noteInput.trim()) {
                onUpdateCondition({ conditionNote: noteInput.trim() || undefined })
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur()
              }
            }}
            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100"
          />
        </div>
          </>
        )}
      </section>
      <section className="app-card p-4" aria-label="1日の目標">
        <h2 className="text-sm font-bold text-slate-900">1日の目標</h2>
        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          <div id="goal-intake" className="rounded-xl bg-[#f5faf7] p-3">
            <p className="text-xs font-medium text-slate-500">食べる量</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums">
              {goalIntake.toLocaleString()}
              <span className="ml-0.5 text-xs font-medium text-slate-500">kcal</span>
            </p>
            <p className="text-xs text-slate-500 tabular-nums">食べた分 {intakeKcal.toLocaleString()} kcal</p>
          </div>
          <div id="goal-exercise" className="rounded-xl bg-[#f5faf7] p-3">
            <p className="text-xs font-medium text-slate-500">運動</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums">
              {menu.minutes}
              <span className="ml-0.5 text-xs font-medium text-slate-500">分</span>
            </p>
            <p className="text-xs font-medium text-slate-700">{menu.name}</p>
            <p className="text-xs text-slate-500 tabular-nums">
              {achieved ? `達成：${achieved}` : `記録 ${exerciseMinutes}分`}・約{menuKcal}kcal
            </p>
          </div>
        </div>

        {(record.steps || record.sleepMinutes || record.healthExerciseMinutes) && (
          <p id="health-summary" className="mt-2.5 rounded-xl bg-[#f5faf7] p-3 text-xs font-medium text-slate-700 tabular-nums">
            {[
              record.steps && `歩数 ${record.steps.toLocaleString()} / ${stepGuide}歩`,
              record.sleepMinutes && `睡眠 ${Math.floor(record.sleepMinutes / 60)}時間${record.sleepMinutes % 60}分`,
              record.healthExerciseMinutes && `時計などの運動 ${record.healthExerciseMinutes}分`,
            ]
              .filter(Boolean)
              .join('・')}
          </p>
        )}

        <button
          id="toggle-menus"
          type="button"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
          className="mt-2.5 w-full rounded-xl bg-slate-50 py-2 text-xs font-semibold text-slate-600"
        >
          {menuOpen ? '閉じる' : `運動を変える（${menus.length}種類・短い順）`}
        </button>
        {menuOpen && (
        <div className="mt-1.5 grid grid-cols-2 gap-1.5" role="group" aria-label="運動メニュー">
          {menus.map((m) => {
            const active = m.name === menu.name
            return (
              <button
                key={m.name}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onChangePrefs({ exerciseMenu: m.name })
                  setMenuOpen(false)
                }}
                className={`flex items-center justify-between gap-1 rounded-xl border px-2.5 py-2 text-left text-xs font-medium transition active:scale-95 ${
                  active
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <span>{m.name}</span>
                <span className="shrink-0 tabular-nums">{m.minutes}分</span>
              </button>
            )
          })}
        </div>
        )}
        <p className="mt-2 text-xs leading-relaxed text-slate-600">{menu.howTo}</p>
        <button
          id="log-goal-exercise-btn"
          type="button"
          onClick={() => onQuickAddExercise(menu.name, menu.minutes, menuKcal)}
          className="mt-2 w-full rounded-xl border border-emerald-300 py-2 text-xs font-semibold text-emerald-800"
        >
          {menu.name} {menu.minutes}分をやったら記録する
        </button>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          どれか1つ、または合計30分で達成です。痛みや体調不良があるときは無理をしないでください。
        </p>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          食べる量は体格と目標日から計算（基礎代謝より下げません）。ふだんの生活を含め1日約{stepGuide}歩も目安です。
        </p>
      </section>

      <div id="record-section" className="scroll-mt-20">
        {recordSection}
      </div>

      {/* Daily Energy Balance Hero Card */}
      <section className="app-card p-5" aria-label="今日のエネルギーバランス">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500">実質摂取バランス</p>
            <h1 className="mt-0.5 text-lg font-bold tracking-tight text-slate-900 tabular-nums">
              {remainingBudget >= 0 ? (
                <>
                  あと <span className="text-emerald-600">{remainingBudget.toLocaleString()}</span> kcal
                </>
              ) : (
                <>
                  目安より <span className="text-amber-600">+{overageKcal.toLocaleString()}</span> kcal
                </>
              )}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => document.getElementById('record-section')?.scrollIntoView({ behavior: 'smooth' })}
            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 active:scale-95"
          >
            記録する
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-4 flex items-center gap-5">
          {/* Progress Ring */}
          <div className="relative flex h-[132px] w-[132px] shrink-0 items-center justify-center">
            <svg className="h-full w-full -rotate-90" viewBox="0 0 132 132" aria-hidden="true">
              <circle
                cx="66"
                cy="66"
                r={ringRadius}
                fill="none"
                stroke="#ebf3ee"
                strokeWidth="11"
              />
              <circle
                cx="66"
                cy="66"
                r={ringRadius}
                fill="none"
                stroke={remainingBudget >= 0 ? '#059669' : '#d97706'}
                strokeWidth="11"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-500 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-xs font-medium text-slate-400">実質</span>
              <span className="text-xl font-bold tracking-tight text-slate-900 tabular-nums">
                {netKcal.toLocaleString()}
              </span>
              <span className="text-xs font-medium text-slate-400 tabular-nums">
                / {goalIntake.toLocaleString()} kcal
              </span>
            </div>
          </div>

          {/* Breakdown Metrics */}
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-2.5 text-sm">
            <div className="flex items-center justify-between rounded-xl bg-[#f5faf7] px-3 py-2">
              <span className="text-xs font-medium text-slate-500">食事摂取</span>
              <span className="font-semibold text-slate-800 tabular-nums">
                {intakeKcal.toLocaleString()} <span className="text-xs font-normal text-slate-400">kcal</span>
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-[#f5faf7] px-3 py-2">
              <span className="text-xs font-medium text-slate-500">運動消費</span>
              <span className="font-semibold text-emerald-700 tabular-nums">
                -{exerciseKcal.toLocaleString()} <span className="text-xs font-normal text-slate-400">kcal</span>
              </span>
            </div>
          </div>
        </div>

        {/* Compact PFC Bars */}
        <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-3.5">
          <MacroBar label="たんぱく質" value={protein} goal={proteinGoal} color="bg-emerald-500" />
          <MacroBar label="脂質" value={fat} goal={fatGoal} color="bg-amber-400" />
          <MacroBar label="炭水化物" value={carbs} goal={carbsGoal} color="bg-teal-400" />
        </div>

        {/* Requirement #10: Weight-linked BMR / TDEE strip */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-100 bg-emerald-50/55 px-3 py-2.5 text-xs">
          <div className="flex items-center gap-1.5 text-emerald-900">
            <Activity className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span className="tabular-nums">
              基礎代謝 <strong>{summary.bmr.toLocaleString()}</strong>・TDEE{' '}
              <strong>{summary.tdee.toLocaleString()}</strong> kcal
            </span>
          </div>
          <span
            id="metabolism-weight-source"
            className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-100 tabular-nums"
          >
            {summary.effectiveWeight.source === 'record' && summary.effectiveWeight.date
              ? `最新記録 ${summary.effectiveWeight.weight}kg（${formatShortDate(summary.effectiveWeight.date)}）基準`
              : `初期体重 ${summary.effectiveWeight.weight}kg 基準`}
          </span>
        </div>
      </section>

      {/* Requirement #8: Realistic Exercise Suggestion (only when over the goal) */}
      {exerciseRec.mode !== 'achieved' && (
      <section
        id="exercise-recommendation-card"
        aria-label="おすすめの調整アクション"
        className={`rounded-2xl border p-4 ${
          exerciseRec.mode === 'split'
              ? 'border-teal-200 bg-teal-50/55'
              : 'border-[#e3ede7] bg-white'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white"
          >
            <Footprints className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-emerald-700">
                  {exerciseRec.mode === 'split' ? '食べすぎた分：運動＋食事で調整' : '食べすぎた分の調整'}
                </span>
                {exerciseRec.mode === 'split' && (
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-teal-700 ring-1 ring-teal-200 tabular-nums">
                    残り {exerciseRec.remainingBurnKcal.toLocaleString()} kcal
                  </span>
                )}
              </div>
              <h2 className="mt-0.5 text-sm font-bold text-slate-900">{exerciseRec.headline}</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 tabular-nums">
                {exerciseRec.message}
              </p>
            </div>

              <button
                id="log-recommended-exercise-btn"
                type="button"
                onClick={() =>
                  onQuickAddExercise(
                    exerciseRec.suggestedName,
                    exerciseRec.suggestedMinutes,
                    exerciseRec.suggestedKcal,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] tabular-nums"
              >
                <Plus className="h-3.5 w-3.5" />
                {exerciseRec.suggestedName} {exerciseRec.suggestedMinutes}分（約
                {exerciseRec.suggestedKcal} kcal）を記録
              </button>
          </div>
        </div>
      </section>
      )}

    </div>
  )
}

function MacroBar({
  label,
  value,
  goal,
  color,
}: {
  label: string
  value: number
  goal: number
  color: string
}) {
  const pct = goal > 0 ? Math.min(100, Math.round((value / goal) * 100)) : 0
  return (
    <div>
      <div className="flex items-baseline justify-between gap-1 text-xs">
        <span className="font-medium text-slate-500">{label}</span>
        <span className="font-semibold text-slate-800 tabular-nums">
          {value}
          <span className="font-normal text-slate-400">/{goal}g</span>
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all duration-300 ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
