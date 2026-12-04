import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'

type Tone = 'success' | 'info' | 'warn' | 'error'
interface Toast { id: number; tone: Tone; title: string; body?: string }

const ToastCtx = createContext<(t: Omit<Toast, 'id'>) => void>(() => {})

const ICON = { success: CheckCircle2, info: Info, warn: AlertTriangle, error: XCircle }
const TINT: Record<Tone, string> = {
  success: 'text-lime', info: 'text-sage', warn: 'text-amber', error: 'text-[#f0a493]',
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random()
    setToasts((xs) => [...xs.slice(-2), { ...t, id }])
    setTimeout(() => setToasts((xs) => xs.filter((x) => x.id !== id)), 5200)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 left-4 z-[80] flex flex-col items-end gap-2 sm:left-auto" aria-live="polite">
        {toasts.map((t) => {
          const Icon = ICON[t.tone]
          return (
            <div key={t.id} role="status" className="anim-rise pointer-events-auto flex w-full max-w-sm gap-3 rounded-md border border-white/10 bg-forest px-4 py-3 text-ivory shadow-[0_12px_32px_-12px_rgb(20_43_36/.6)]">
              <Icon className={`mt-0.5 size-4 shrink-0 ${TINT[t.tone]}`} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold">{t.title}</p>
                {t.body && <p className="mt-0.5 text-[12.5px] leading-snug text-sage">{t.body}</p>}
              </div>
              <button aria-label="Dismiss / Tutup" onClick={() => setToasts((xs) => xs.filter((x) => x.id !== t.id))} className="text-sage hover:text-ivory">
                <X className="size-4" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastCtx.Provider>
  )
}

export const useToast = () => useContext(ToastCtx)
