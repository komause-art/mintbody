import { useState } from 'react'
import { AlertTriangle, Check, ChevronDown, Plus } from 'lucide-react'
import { CONDITION_LEVELS, CONDITION_TAGS, MEAL_CATEGORIES } from '../types'
import type { ConditionTag, DailyRecord, MealCategory, UserPrefs, UserProfile } from '../types'
import { addDays, formatFullDateJP, formatShortDate, getTodayKey } from '../lib/dates'
import { buildExerciseRecommendation, calculateExerciseKcal, calculateMetabolicSummary } from '../lib/metabolism'
import {
  findExerciseMenu,
  getExerciseMenus,
  achievedBy,
} from '../lib/exerciseMenus'
import { isNativeApp } from '../lib/native'
import { StepsCard } from './StepsCard'
import type { HealthLink } from './StepsCard'

interface HomeTabProps {
  selectedDate: string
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
  onDeleteExercise: (exId: string) => void
  onAutoAdjustTargetDate: (newTargetDate: string, newTargetIntake: number) => void
  /** 食事・運動の記録欄。同じ画面に続けて表示する。 */
  recordSection: React.ReactNode
  prefs: UserPrefs
  onChangePrefs: (patch: Partial<UserPrefs>) => void
  /** 歩数の連携状況（Androidアプリ版だけで使う） */
  healthLink: HealthLink
  onSyncHealth: () => void
  onPickSlot: (category: MealCategory) => void
  needsBackup: boolean
  onBackup: () => void
  onSnoozeBackup: () => void
  isSampleData?: boolean
  onOpenSettings: () => void
}

export function HomeTab({
  selectedDate,
  record,
  allRecords,
  profile,
  onUpdateWeight,
  onUpdateCondition,
  onQuickAddExercise,
  onDeleteExercise,
  onAutoAdjustTargetDate,
  recordSection,
  prefs,
  onChangePrefs,
  healthLink,
  onSyncHealth,
  onPickSlot,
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
  const logged = record.exercises.filter((e) => e.name === menu.name)
  const stepGoal = profile.age >= 65 ? 6000 : 8000

  const protein = Math.round(record.meals.reduce((s, m) => s + m.protein, 0) * 10) / 10
  const fat = Math.round(record.meals.reduce((s, m) => s + m.fat, 0) * 10) / 10
  const carbs = Math.round(record.meals.reduce((s, m) => s + m.carbs, 0) * 10) / 10

  // Rough macro guidance proportional to target intake
  const proteinGoal = Math.round(summary.effectiveWeight.weight * 1.3)
  const fatGoal = Math.round((goalIntake * 0.25) / 9)
  const carbsGoal = Math.max(80, Math.round((goalIntake - proteinGoal * 4 - fatGoal * 9) / 4))

  const progressPct = goalIntake > 0 ? Math.min(100, Math.max(0, (netKcal / goalIntake) * 100)) : 0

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

  const pickSlot = (category: MealCategory) => {
    onPickSlot(category)
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.setTimeout(() => {
      document.getElementById('record-section')?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' })
    }, 0)
  }

  const projectedSafeDeficit = Math.max(
    1,
    Math.round((summary.remainingWeightKg * 7200) / Math.max(1, summary.recommendedSafeDays)),
  )
  const projectedSafeIntake = Math.max(summary.bmr, summary.tdee - projectedSafeDeficit)

  // 差がわずか（50kcal未満）なら知らせない。目安は基礎代謝より下がらないので影響はない
  const showTargetNotice =
    !isSampleData &&
    selectedDate === getTodayKey() &&
    summary.isBelowBmr &&
    (summary.isPastTargetDate || summary.bmr - summary.targetIntakeKcal >= 50)

  return (
    <div className="space-y-3 animate-fade-up">
      {isSampleData && (
        <section id="setup-card" className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
          <h2 className="text-sm font-bold text-emerald-950">いまの数値はデモ用です</h2>
          <p className="mt-1 text-xs text-emerald-900">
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

      {/* 主役：あと何kcalか。下の4マスは、お薬カレンダーのように「入った／まだ」を見せる */}
      <section className="rounded-2xl bg-emerald-900 p-4 text-white" aria-label="今日のエネルギーバランス">
        <h1>
          <span className="block text-xs text-emerald-100">
            {remainingBudget >= 0 ? 'あと食べられる量' : '目安を超えた量'}
          </span>
          <span className={`text-[2.75rem] leading-[3.25rem] font-bold tracking-tight tabular-nums ${remainingBudget >= 0 ? '' : 'text-amber-300'}`}>
            {remainingBudget >= 0 ? remainingBudget.toLocaleString() : `+${overageKcal.toLocaleString()}`}
            <span className="ml-1 text-sm font-medium tracking-normal">kcal</span>
          </span>
        </h1>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-emerald-700" aria-hidden="true">
          <div
            className={`h-full rounded-full ${remainingBudget >= 0 ? 'bg-white' : 'bg-amber-300'}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-x-3 text-xs text-emerald-100 tabular-nums">
          <span>
            食事 {intakeKcal.toLocaleString()} − 運動 {exerciseKcal.toLocaleString()}
          </span>
          <span id="goal-intake">1日の目安 {goalIntake.toLocaleString()} kcal</span>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2" role="group" aria-label="食事を記録する時間帯">
          {MEAL_CATEGORIES.map((c) => {
            const meals = record.meals.filter((m) => m.category === c.id)
            const kcal = Math.round(meals.reduce((sum, m) => sum + m.kcal, 0))
            return (
              <button
                key={c.id}
                id={`slot-${c.id}`}
                type="button"
                onClick={() => pickSlot(c.id)}
                aria-label={`${c.label} ${meals.length > 0 ? `${kcal}kcal 記録済み` : '未記録'}。記録欄を開く`}
                className={`flex h-14 flex-col items-center justify-center rounded-xl border text-xs active:opacity-80 ${
                  meals.length > 0
                    ? 'border-emerald-50 bg-emerald-50 text-emerald-900'
                    : 'border-dashed border-emerald-300 text-white'
                }`}
              >
                <span className="font-medium">{c.label.replace('ごはん', '')}</span>
                {meals.length > 0 ? (
                  <span className="text-sm font-bold tabular-nums">{kcal.toLocaleString()}</span>
                ) : (
                  <Plus className="my-0.5 h-5 w-5" />
                )}
              </button>
            )
          })}
        </div>
      </section>

      {isNativeApp && (
        <StepsCard
          record={record}
          stepGoal={stepGoal}
          link={healthLink}
          canImport={selectedDate >= addDays(getTodayKey(), -6)}
          isSampleData={Boolean(isSampleData)}
          onSync={onSyncHealth}
          onOpenSettings={onOpenSettings}
        />
      )}

      {needsBackup && (
        <section id="backup-reminder" className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-700">記録はこの端末だけに保存されています。バックアップを保存しましょう。</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={onBackup} className="flex-1 rounded-xl border border-emerald-600 text-xs font-semibold text-emerald-700">今すぐ保存</button>
            <button type="button" onClick={onSnoozeBackup} className="rounded-xl px-3 text-xs font-semibold text-slate-600">あとで</button>
          </div>
        </section>
      )}

      {/* 体重と体調 */}
      <section className="app-card px-4 py-3" aria-label="体重と体調の記録">
        <form onSubmit={handleSaveWeight} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <label htmlFor="home-weight-input" className="block text-sm font-bold text-slate-900">
              体重
            </label>
            <span className="block text-xs text-slate-500 tabular-nums">
              目標まで{Math.max(0, summary.remainingWeightKg).toFixed(1)}kg
            </span>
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
                className="no-spin w-28 rounded-xl border border-slate-300 bg-white pr-9 pl-3 text-right text-xl font-bold text-slate-900 tabular-nums placeholder:font-normal placeholder:text-slate-500 focus:border-emerald-600"
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-slate-500">
                kg
              </span>
            </div>
            <button
              id="save-weight-btn"
              type="submit"
              aria-label="体重を保存"
              className="flex w-16 items-center justify-center rounded-xl border border-emerald-600 text-xs font-bold text-emerald-700 active:bg-emerald-50"
            >
              {weightSavedPulse ? <Check className="h-5 w-5" /> : '保存'}
            </button>
          </div>
        </form>

        <button
          id="toggle-condition"
          type="button"
          aria-expanded={conditionOpen}
          onClick={() => setConditionOpen(!conditionOpen)}
          className="mt-3 -mb-1 flex w-full items-center justify-between border-t border-line pt-1"
        >
          <span className="text-sm font-bold text-slate-900">体調</span>
          <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
            {conditionOpen
              ? '閉じる'
              : (CONDITION_LEVELS.find((l) => l.score === record.conditionScore)?.label ?? '記録する')}
            <ChevronDown className={`h-4 w-4 ${conditionOpen ? 'rotate-180' : ''}`} />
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
                <span className="text-xs font-medium whitespace-nowrap">{lv.label}</span>
              </button>
            )
          })}
        </div>

        {/* Context Tag Chips */}
        <div className="mt-3.5">
          <p className="mb-2 text-xs font-medium text-slate-500">あてはまるもの</p>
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
                      ? 'border-emerald-500 bg-emerald-600 text-white '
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
            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-500 outline-none transition focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100"
          />
        </div>
          </>
        )}
      </section>

      {/* 今日の運動。選んでいる間は説明を隠し、カードが縦に伸びないようにする */}
      <section className="app-card p-4" aria-label="今日の運動">
        <div id="goal-exercise" className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xs text-slate-500">{selectedDate === getTodayKey() ? '今日の運動' : 'この日の運動'}</h2>
            <p className="text-xl font-bold text-slate-900 tabular-nums">
              {menu.name} {menu.minutes}分
            </p>
          </div>
          <button
            id="toggle-menus"
            type="button"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
            className="flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700"
          >
            {menuOpen ? '閉じる' : 'ほかの運動'}
            <ChevronDown className={`h-4 w-4 ${menuOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {menuOpen ? (
          <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="運動メニュー">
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
                  className={`rounded-xl border px-3 py-1.5 text-left text-xs whitespace-nowrap ${
                    active
                      ? 'border-emerald-600 bg-emerald-50 font-bold text-emerald-800'
                      : 'border-line bg-white font-medium text-slate-800'
                  }`}
                >
                  <span className="block">{m.name}</span>
                  <span className="block font-medium text-emerald-700 tabular-nums">{m.minutes}分</span>
                </button>
              )
            })}
          </div>
        ) : (
          <>
            <p className="mt-1 text-xs text-slate-600">{menu.howTo}</p>
            {/* 誤タップと二重記録を防ぐ：小さめのボタンにして、記録後は押せない表示に変える。
                取り消しは反対の端に置き、続けて2回押しても消えないようにする */}
            {logged.length === 0 ? (
              <div className="mt-3 flex justify-end">
                <button
                  id="log-goal-exercise-btn"
                  type="button"
                  onClick={() => onQuickAddExercise(menu.name, menu.minutes, menuKcal)}
                  className="flex min-h-11 items-center gap-1.5 rounded-xl border border-emerald-600 px-4 text-sm font-bold text-emerald-700 tabular-nums active:bg-emerald-50"
                >
                  <Check className="h-4 w-4" />
                  やった（約{menuKcal}kcal）
                </button>
              </div>
            ) : (
              <div className="mt-3 flex min-h-11 items-center justify-between gap-3">
                <button
                  id="undo-goal-exercise-btn"
                  type="button"
                  onClick={() => onDeleteExercise(logged[logged.length - 1].id)}
                  className="min-h-11 pr-4 text-xs font-semibold text-slate-600 underline"
                >
                  取り消す
                </button>
                <p className="flex items-center gap-1.5 text-sm font-bold text-emerald-700 tabular-nums">
                  <Check className="h-4 w-4" />
                  記録済み{logged.length > 1 ? `（${logged.length}回）` : ''}
                </p>
              </div>
            )}
            <p className="mt-2 text-xs text-slate-600 tabular-nums">
              {achieved ? `達成：${achieved}` : `記録 ${exerciseMinutes}分。どれか1つか、合計30分で達成`}
            </p>
            <p className="text-xs text-slate-600">痛みや体調不良の日は休みましょう。</p>
          </>
        )}
      </section>

      <div id="record-section" className="scroll-mt-16">
        {recordSection}
      </div>

      {/* 目安を超えたときだけ出す調整案 */}
      {exerciseRec.mode !== 'achieved' && (
      <section
        id="exercise-recommendation-card"
        aria-label="おすすめの調整アクション"
        className="app-card p-4"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">
                  {exerciseRec.mode === 'split' ? '食べすぎた分：運動＋食事で調整' : '食べすぎた分の調整'}
                </span>
              </div>
              <h2 className="mt-0.5 text-sm font-bold text-slate-900">{exerciseRec.headline}</h2>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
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
                className="inline-flex items-center gap-1.5 rounded-xl w-full justify-center border border-emerald-600 px-3 text-xs font-semibold text-emerald-700 tabular-nums"
              >
                <Plus className="h-4 w-4" />
                {exerciseRec.suggestedName} {exerciseRec.suggestedMinutes}分（約
                {exerciseRec.suggestedKcal} kcal）を記録
              </button>
          </div>
        </div>
      </section>
      )}

      {/* 栄養と代謝 */}
      <section className="app-card p-4" aria-label="栄養バランスと代謝">
        <h2 className="text-sm font-bold text-slate-900">栄養バランス</h2>
        <div className="mt-2 grid grid-cols-3 gap-4">
          <MacroBar label="たんぱく質" value={protein} goal={proteinGoal} />
          <MacroBar label="脂質" value={fat} goal={fatGoal} />
          <MacroBar label="炭水化物" value={carbs} goal={carbsGoal} />
        </div>
        <div className="mt-4 border-t border-line pt-3 text-xs text-slate-600 tabular-nums">
          <p>
            基礎代謝 {summary.bmr.toLocaleString()}kcal・1日の消費 約{summary.tdee.toLocaleString()}kcal
          </p>
          <p id="metabolism-weight-source">
            {summary.effectiveWeight.source === 'record' && summary.effectiveWeight.date
              ? `${formatShortDate(summary.effectiveWeight.date)}の体重 ${summary.effectiveWeight.weight}kg で計算`
              : `開始時の体重 ${summary.effectiveWeight.weight}kg で計算`}
          </p>
          <p className="mt-1">
            食べる量の目安は、体格と目標日から計算し、基礎代謝より下げません。1日約{stepGoal.toLocaleString()}歩も目安です。
          </p>
        </div>
      </section>
      {/* 目標日の見直し。毎朝目に入らないよう一番下に置き、開くまで1行にする */}
      {showTargetNotice && (
        <details id="safety-guard-banner" className="rounded-2xl border border-line bg-white px-4">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-semibold text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {summary.isPastTargetDate ? '目標日を過ぎています（見直す）' : '目標日の設定を見直せます'}
          </summary>
          <p className="text-xs text-slate-700 tabular-nums">
            {summary.isPastTargetDate ? (
              <>新しい目標日を設定しましょう。それまでは基礎代謝を目安に表示します。</>
            ) : (
              <>
                {formatFullDateJP(profile.targetDate)}に間に合わせると1日{summary.targetIntakeKcal.toLocaleString()}
                kcalで、基礎代謝の{summary.bmr.toLocaleString()}kcalを下回ります。いまの目安は基礎代謝に合わせています。
              </>
            )}
          </p>
          <button
            id="auto-adjust-target-date-btn"
            type="button"
            onClick={() => onAutoAdjustTargetDate(summary.recommendedSafeTargetDate, projectedSafeIntake)}
            className="my-3 w-full rounded-xl border border-amber-800 bg-white px-3 text-xs font-bold text-amber-950 tabular-nums"
          >
            目標日を{formatShortDate(summary.recommendedSafeTargetDate)}に延ばす（{projectedSafeIntake.toLocaleString()}kcal）
          </button>
        </details>
      )}
    </div>
  )
}

function MacroBar({ label, value, goal }: { label: string; value: number; goal: number }) {
  const pct = goal > 0 ? Math.min(100, Math.round((value / goal) * 100)) : 0
  return (
    <div>
      <div className="text-xs whitespace-nowrap text-slate-600">{label}</div>
      <div className="text-xs whitespace-nowrap text-slate-600 tabular-nums">
        <span className="text-sm font-bold text-slate-900">{value}</span> / {goal}g
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
