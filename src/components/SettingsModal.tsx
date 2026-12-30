import { useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { ACTIVITY_LEVELS } from '../types'
import type { AppState, Gender, UserProfile } from '../types'
import { formatShortDate } from '../lib/dates'
import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_MODEL_OPTIONS,
  normalizeGeminiModel,
  testGeminiConnection,
} from '../lib/gemini'
import { isNativeApp } from '../lib/native'
import { AppFeatures } from './AppFeatures'
import type { ConnectionTestResult } from '../lib/gemini'
import { calculateMetabolicSummary } from '../lib/metabolism'
import { createBlankState, downloadJsonBackup, validateAndNormalizeState } from '../lib/storage'

interface SettingsModalProps {
  onSyncHealth: () => void
  dinnerLoggedToday: boolean
  open: boolean
  onClose: () => void
  state: AppState
  onSaveProfileAndSettings: (profile: UserProfile, settings: AppState['settings']) => void
  onStartOwnData: (profile: UserProfile, settings: AppState['settings']) => void
  onImportState: (nextState: AppState, summaryText: string) => void
  onResetBlank: () => void
  onLoadSample: () => void
  notify: (text: string, tone?: 'success' | 'error' | 'info') => void
}

export function SettingsModal({
  onSyncHealth,
  dinnerLoggedToday,
  open,
  onClose,
  state,
  onSaveProfileAndSettings,
  onStartOwnData,
  onImportState,
  onResetBlank,
  onLoadSample,
  notify,
}: SettingsModalProps) {
  // In demo mode start from a blank profile dated today, not the demo person's plan.
  const [initialProfile] = useState<UserProfile>(() =>
    state.isSampleData ? createBlankState().profile : state.profile,
  )
  const [profile, setProfile] = useState<UserProfile>(initialProfile)
  const [apiKey, setApiKey] = useState(state.settings.geminiApiKey)
  const [model, setModel] = useState(normalizeGeminiModel(state.settings.geminiModel || DEFAULT_GEMINI_MODEL))
  const [showKey, setShowKey] = useState(false)
  const [includeApiKeyInExport, setIncludeApiKeyInExport] = useState(false)

  // API connection test state
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null)

  // Import state
  const [importFeedback, setImportFeedback] = useState<{
    tone: 'success' | 'error'
    text: string
  } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  if (!open) return null

  const previewSummary = calculateMetabolicSummary(state.records, profile)

  const handleTestConnection = async () => {
    if (testing) return
    setTesting(true)
    setTestResult(null)
    try {
      const res = await testGeminiConnection(apiKey, model)
      setTestResult(res)
    } finally {
      setTesting(false)
    }
  }

  const handleExport = async () => {
    const filename = await downloadJsonBackup(
      {
        ...state,
        profile,
        settings: { geminiApiKey: apiKey.trim(), geminiModel: model.trim() || DEFAULT_GEMINI_MODEL },
      },
      includeApiKeyInExport,
    )
    notify(isNativeApp ? `${filename} に保存しました` : `${filename} をダウンロードしました`, 'success')
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setImportFeedback(null)
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const validated = validateAndNormalizeState(parsed, {
        geminiApiKey: apiKey.trim(),
        geminiModel: model.trim() || DEFAULT_GEMINI_MODEL,
      })

      if (!validated.ok) {
        setImportFeedback({ tone: 'error', text: validated.error })
        return
      }

      if (
        !window.confirm(
          `現在の記録をすべて、バックアップの内容（${validated.recordCount}日分）で置き換えます。よろしいですか？`,
        )
      ) {
        return
      }

      const summaryText = `${validated.recordCount}日分の記録・お気に入り${validated.favoriteCount}件を復元しました`
      setImportFeedback({ tone: 'success', text: summaryText })
      onImportState(validated.state, summaryText)
    } catch (err) {
      setImportFeedback({
        tone: 'error',
        text: `JSONの読み込みに失敗しました: ${err instanceof Error ? err.message : 'ファイル形式を確認してください'}`,
      })
    }
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    const settings = {
      geminiApiKey: apiKey.trim(),
      geminiModel: model.trim() || DEFAULT_GEMINI_MODEL,
    }
    const profileChanged = JSON.stringify(profile) !== JSON.stringify(initialProfile)
    if (state.isSampleData && profileChanged) {
      if (!window.confirm('デモの記録を消して、この内容で始めます。自分で追加した食事・運動は残ります。よろしいですか？')) return
      onStartOwnData(profile, settings)
    } else {
      // Saving only the API key in demo mode must not replace the demo profile.
      onSaveProfileAndSettings(state.isSampleData ? state.profile : profile, settings)
    }
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 id="settings-modal-title" className="text-base font-bold text-slate-900">
              設定・バックアップ
            </h2>
            <p className="text-xs text-slate-400">
              プロフィール・Gemini APIキー・JSONバックアップ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="設定を閉じる"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form id="settings-form" onSubmit={handleSave} className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {isNativeApp && (
            <AppFeatures
              isSampleData={Boolean(state.isSampleData)}
              dinnerLoggedToday={dinnerLoggedToday}
              onSyncHealth={onSyncHealth}
              notify={notify}
            />
          )}

          {/* Section 1: Data Backup (Requirement #1) */}
          <section className="space-y-2.5" aria-label="データバックアップ">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              データ消失対策（JSONバックアップ）
            </h3>
            <div className="rounded-2xl border border-[#e3ede7] bg-[#f7fbf9] p-3.5 space-y-3">
              <p className="text-xs leading-relaxed text-slate-600">
                {isNativeApp
                  ? '記録はこのスマホに保存され、「ドキュメント/MintBody」にも自動でバックアップします（直近7日分・APIキーなし）。機種変更のときは、このフォルダのファイルを移して「インポート」してください。'
                  : '記録データはブラウザ（localStorage）に保存されます。機種変更やキャッシュ削除に備え、定期的にJSONバックアップを保存してください。'}
              </p>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-500 select-none">
                <input
                  type="checkbox"
                  checked={includeApiKeyInExport}
                  onChange={(e) => setIncludeApiKeyInExport(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-400"
                />
                エクスポートにGemini APIキーを含める（通常はOFF推奨）
              </label>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  id="export-json-btn"
                  type="button"
                  onClick={() => void handleExport().catch(() => notify('バックアップを保存できませんでした', 'error'))}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 active:scale-[0.98]"
                >
                  <Download className="h-4 w-4" />
                  JSONエクスポート
                </button>
                <button
                  id="import-json-btn"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 active:scale-[0.98]"
                >
                  <Upload className="h-4 w-4" />
                  JSONインポート（復元）
                </button>
                <input
                  ref={fileInputRef}
                  id="import-json-file-input"
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>

              {importFeedback && (
                <div
                  role="status"
                  className={`flex items-start gap-2 rounded-xl px-3 py-2 text-xs font-medium ${
                    importFeedback.tone === 'success'
                      ? 'bg-emerald-100/80 text-emerald-900'
                      : 'bg-rose-50 text-rose-800'
                  }`}
                >
                  {importFeedback.tone === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <span>{importFeedback.text}</span>
                </div>
              )}
            </div>
          </section>

          {/* Section 2: Gemini API Key + Connection Test (Requirement #3) */}
          <section className="space-y-2.5" aria-label="Gemini API設定">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Gemini AI 接続設定
            </h3>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
              <div>
                <label htmlFor="gemini-api-key-input" className="mb-1 block text-xs font-semibold text-slate-700">
                  APIキー
                </label>
                <div className="relative">
                  <input
                    id="gemini-api-key-input"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    placeholder="AQ. ...（または AIza...）"
                    value={apiKey}
                    onChange={(e) => {
                      setApiKey(e.target.value)
                      setTestResult(null)
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 pr-10 text-xs font-mono text-slate-900 outline-none focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'キーを隠す' : 'キーを表示'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Geminiモデル"
                  value={model}
                  onChange={(e) => {
                    setModel(e.target.value)
                    setTestResult(null)
                  }}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-emerald-400 focus:bg-white"
                >
                  {GEMINI_MODEL_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  id="test-api-connection-btn"
                  type="button"
                  disabled={testing || !apiKey.trim()}
                  onClick={handleTestConnection}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {testing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      テスト中...
                    </>
                  ) : (
                    <>
                      <PlugZap className="h-3.5 w-3.5 text-emerald-600" />
                      接続テスト
                    </>
                  )}
                </button>
              </div>

              {testResult && (
                <div
                  id="api-test-result"
                  role="status"
                  className={`flex items-start gap-2 rounded-xl px-3 py-2 text-xs font-medium ${
                    testResult.ok
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <span className="break-all">{testResult.message}</span>
                </div>
              )}

              <p className="text-xs text-slate-400">
                ※ APIキーはこの端末のブラウザ内（localStorage）にのみ保存され、Gemini APIへの通信以外には送信されません。
              </p>
            </div>
          </section>

          {/* Section 3: Profile & Goal */}
          <section className="space-y-2.5" aria-label="プロフィールと目標">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              プロフィール・目標設定
            </h3>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="性別">
                  <select
                    value={profile.gender}
                    onChange={(e) => setProfile({ ...profile, gender: e.target.value as Gender })}
                    className="input-base"
                  >
                    <option value="female">女性</option>
                    <option value="male">男性</option>
                    <option value="other">その他</option>
                  </select>
                </Field>
                <Field label="年齢">
                  <input
                    type="number"
                    min="10"
                    max="120"
                    required
                    value={profile.age || ''}
                    onChange={(e) => setProfile({ ...profile, age: Number(e.target.value) })}
                    className="input-base tabular-nums"
                  />
                </Field>
                <Field label="身長 (cm)">
                  <input
                    type="number"
                    step="0.1"
                    min="100"
                    max="230"
                    required
                    value={profile.heightCm || ''}
                    onChange={(e) => setProfile({ ...profile, heightCm: Number(e.target.value) })}
                    className="input-base tabular-nums"
                  />
                </Field>
                <Field label="開始時の体重 (kg)">
                  <input
                    type="number"
                    step="0.1"
                    min="25"
                    max="250"
                    required
                    value={profile.initialWeight || ''}
                    onChange={(e) => setProfile({ ...profile, initialWeight: Number(e.target.value) })}
                    className="input-base tabular-nums"
                  />
                </Field>
                <Field label="目標体重 (kg)">
                  <input
                    type="number"
                    step="0.1"
                    min="25"
                    max="250"
                    required
                    value={profile.targetWeight || ''}
                    onChange={(e) => setProfile({ ...profile, targetWeight: Number(e.target.value) })}
                    className="input-base tabular-nums"
                  />
                </Field>
                <Field label="開始日">
                  <input
                    type="date"
                    required
                    value={profile.startDate}
                    onChange={(e) => setProfile({ ...profile, startDate: e.target.value })}
                    className="input-base tabular-nums"
                  />
                </Field>
                <Field label="目標日">
                  <input
                    type="date"
                    required
                    value={profile.targetDate}
                    onChange={(e) => setProfile({ ...profile, targetDate: e.target.value })}
                    className="input-base tabular-nums"
                  />
                </Field>
              </div>

              <Field label="活動レベル">
                <select
                  value={profile.activityLevel}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      activityLevel: e.target.value as UserProfile['activityLevel'],
                    })
                  }
                  className="input-base"
                >
                  {ACTIVITY_LEVELS.map((lv) => (
                    <option key={lv.id} value={lv.id}>
                      {lv.label}（{lv.description}）
                    </option>
                  ))}
                </select>
              </Field>

              {/* Live recalculated preview using latest recorded weight */}
              <div className="rounded-xl bg-[#f4faf6] p-3 text-xs space-y-1 tabular-nums">
                <div className="flex items-center justify-between text-slate-600">
                  <span>代謝計算の基準体重</span>
                  <strong className="text-emerald-800">
                    {previewSummary.effectiveWeight.weight} kg（
                    {previewSummary.effectiveWeight.source === 'record' && previewSummary.effectiveWeight.date
                      ? `最新記録 ${formatShortDate(previewSummary.effectiveWeight.date)}`
                      : 'プロフィール初期値'}
                    ）
                  </strong>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>基礎代謝 / TDEE</span>
                  <strong className="text-slate-800">
                    {previewSummary.bmr.toLocaleString()} / {previewSummary.tdee.toLocaleString()} kcal
                  </strong>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>目標摂取カロリー目安</span>
                  <strong className={previewSummary.isBelowBmr ? 'text-amber-700' : 'text-emerald-700'}>
                    {previewSummary.targetIntakeKcal.toLocaleString()} kcal
                  </strong>
                </div>
                {previewSummary.isBelowBmr && (
                  <button
                    type="button"
                    onClick={() =>
                      setProfile({ ...profile, targetDate: previewSummary.recommendedSafeTargetDate })
                    }
                    className="mt-1.5 inline-flex w-full items-center justify-center rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-200"
                  >
                    安全な目標日（{formatShortDate(previewSummary.recommendedSafeTargetDate)}）に自動調整
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Section 4: Sample Data / Reset */}
          <section className="space-y-2" aria-label="データ初期化">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              データ管理
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  if (!window.confirm('すべての記録とお気に入りを削除します。元に戻せません。よろしいですか？')) return
                  onResetBlank()
                  onClose()
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                記録を空にして始める
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!window.confirm('現在の記録をサンプルデータで上書きします。元に戻せません。よろしいですか？')) return
                  onLoadSample()
                  onClose()
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                サンプルデータを再読込
              </button>
            </div>
          </section>
        </form>

        {/* Footer Save Bar */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-white px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100"
          >
            閉じる
          </button>
          <button
            id="save-settings-btn"
            type="submit"
            form="settings-form"
            className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 active:scale-[0.98]"
          >
            設定を保存
          </button>
        </div>
      </div>

      <style>{`
        .input-base {
          width: 100%;
          border-radius: 0.75rem;
          border: 1px solid #e2e8f0;
          background-color: #f8fafc;
          padding: 0.5rem 0.65rem;
          font-size: 0.8rem;
          color: #0f172a;
          outline: none;
          transition: all 150ms ease;
        }
        .input-base:focus {
          border-color: #34d399;
          background-color: #ffffff;
          box-shadow: 0 0 0 3px #d1fae5;
        }
      `}</style>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      {children}
    </label>
  )
}
