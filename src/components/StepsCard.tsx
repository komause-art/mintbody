import type { DailyRecord } from '../types'

/** ヘルスコネクトとの連携状況 */
export type HealthLink = 'checking' | 'unlinked' | 'syncing' | 'linked' | 'denied' | 'error'

interface StepsCardProps {
  record: DailyRecord
  stepGoal: number
  link: HealthLink
  /** 取り込めるのは直近7日分だけ */
  canImport: boolean
  isSampleData: boolean
  onSync: () => void
  onOpenSettings: () => void
}

/** 歩数の欄（Androidアプリ版だけ）。値がなくても必ず表示し、次の操作を案内する */
export function StepsCard({ record, stepGoal, link, canImport, isSampleData, onSync, onOpenSettings }: StepsCardProps) {
  const steps = record.steps
  const known = steps !== undefined || (link === 'linked' && canImport)
  const pct = Math.min(100, ((steps ?? 0) / stepGoal) * 100)
  const extras = [
    record.sleepMinutes && `睡眠 ${Math.floor(record.sleepMinutes / 60)}時間${record.sleepMinutes % 60}分`,
    record.healthExerciseMinutes && `時計などの運動 ${record.healthExerciseMinutes}分`,
  ].filter(Boolean)

  let hint = ''
  if (isSampleData) hint = '自分の情報を入力すると、歩数を取り込めます。'
  else if (link === 'denied') hint = '歩数が許可されていません。スマホの設定でヘルスコネクトを開き、MintBodyに歩数を許可してください。'
  else if (link === 'error') hint = '取り込めませんでした。ヘルスコネクトが入っているか確認して、もう一度お試しください。'
  else if (!canImport) hint = steps === undefined ? '取り込めるのは直近7日分です。' : ''
  else if (link === 'linked' && !steps) hint = '0歩のままなら、歩数を数えるアプリでヘルスコネクトへの共有をオンにしてください。'
  else if (steps === undefined && link !== 'checking') hint = 'ヘルスコネクトから取り込みます。許可は最初の1回だけです。'

  const linked = link === 'linked' || link === 'checking' || (link === 'syncing' && steps !== undefined)
  const showButton = isSampleData || canImport

  return (
    <section id="steps-card" className="app-card p-4" aria-label="歩数">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xs text-slate-500">歩数</h2>
          <p className="text-xs text-slate-600 tabular-nums">
            <span className="text-xl font-bold text-slate-900">{known ? (steps ?? 0).toLocaleString() : '—'}</span>
            {' '}/ {stepGoal.toLocaleString()}歩
          </p>
        </div>
        {showButton && (
          <button
            id="sync-steps-btn"
            type="button"
            disabled={link === 'syncing'}
            onClick={isSampleData ? onOpenSettings : onSync}
            className={`shrink-0 rounded-xl px-4 text-xs font-bold disabled:opacity-60 ${
              linked && !isSampleData ? 'border border-line text-emerald-700' : 'bg-emerald-600 text-white'
            }`}
          >
            {isSampleData ? '情報を入力' : link === 'syncing' ? '取り込み中…' : linked ? '更新' : '歩数を取り込む'}
          </button>
        )}
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-label="歩数の達成度"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
      >
        <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
      </div>
      {hint && <p className="mt-2 text-xs text-slate-600">{hint}</p>}
      {extras.length > 0 && (
        <p id="health-summary" className="mt-2 text-xs text-slate-600 tabular-nums">
          {extras.join('・')}
        </p>
      )}
    </section>
  )
}
