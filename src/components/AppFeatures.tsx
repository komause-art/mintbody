import { useState } from 'react'
import { isReminderOn, setReminderOn } from '../lib/native'
import { REMINDER_HOUR, REMINDER_MINUTE } from '../lib/reminders'
import type { ToastMessage } from './Toast'

interface AppFeaturesProps {
  isSampleData: boolean
  dinnerLoggedToday: boolean
  onSyncHealth: () => void
  notify: (text: string, tone?: ToastMessage['tone']) => void
}

/** Androidアプリ版だけの設定 */
export function AppFeatures({ isSampleData, dinnerLoggedToday, onSyncHealth, notify }: AppFeaturesProps) {
  const [reminder, setReminder] = useState(isReminderOn)

  const toggle = async (on: boolean) => {
    try {
      if (await setReminderOn(on, dinnerLoggedToday)) setReminder(on)
      else notify('通知が許可されていません。スマホの設定で許可してください', 'error')
    } catch {
      notify('通知を設定できませんでした', 'error')
    }
  }

  return (
    <section className="space-y-2.5" aria-label="アプリの機能">
      <h3 className="text-xs font-bold text-slate-500">アプリの機能</h3>
      <div className="space-y-3 rounded-2xl border border-[#e3ede7] bg-[#f7fbf9] p-3.5">
        <button
          type="button"
          disabled={isSampleData}
          onClick={onSyncHealth}
          className="w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
        >
          歩数・体重・睡眠・運動を取り込む
        </button>
        <p className="text-xs leading-relaxed text-slate-600">
          {isSampleData
            ? '先に自分の情報を入力すると使えます。'
            : 'ヘルスコネクトから直近7日分を読みます。許可した後は、アプリを開くたびに取り込みます。データは端末の外に送りません。'}
        </p>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <input type="checkbox" checked={reminder} onChange={(e) => void toggle(e.target.checked)} className="h-4 w-4" />
          夕ごはんが未記録なら{REMINDER_HOUR}:{REMINDER_MINUTE}ごろに通知する
        </label>
      </div>
    </section>
  )
}
