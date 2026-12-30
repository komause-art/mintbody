import { AlertCircle, CheckCircle2, Info } from 'lucide-react'

export interface ToastMessage {
  id: number
  text: string
  tone: 'success' | 'error' | 'info'
  action?: { label: string; run: () => void }
}

interface ToastProps {
  toast: ToastMessage | null
}

export function Toast({ toast, onDone }: ToastProps & { onDone: () => void }) {
  if (!toast) return null

  const Icon =
    toast.tone === 'success' ? CheckCircle2 : toast.tone === 'error' ? AlertCircle : Info
  const toneClass =
    toast.tone === 'success'
      ? 'border-emerald-200 bg-emerald-900 text-white'
      : toast.tone === 'error'
        ? 'border-rose-200 bg-rose-700 text-white'
        : 'border-slate-700 bg-slate-900 text-white'

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4"
    >
      <div
        className={`animate-fade-up flex max-w-md items-center gap-2 rounded-2xl border px-4 py-2.5 text-sm font-medium shadow-lg ${toneClass}`}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span>{toast.text}</span>
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              toast.action?.run()
              onDone()
            }}
            className="pointer-events-auto shrink-0 rounded-lg bg-white/20 px-3 py-1.5 font-bold"
          >
            {toast.action.label}
          </button>
        )}
      </div>
    </div>
  )
}
