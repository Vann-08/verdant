import { useState, type FormEvent } from 'react'
import { useSession } from './SessionProvider'
import { useT, type Lang } from '../i18n'

/** Shown only in cloud mode when nobody is signed in. */
export function SignIn() {
  const { identity } = useSession()
  const { t, lang, setLang } = useT()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!identity) return
    setBusy(true); setError(null); setNotice(null)
    try {
      if (mode === 'in') await identity.signIn(email.trim(), password)
      else {
        const { needsConfirmation } = await identity.signUp(email.trim(), password, name.trim())
        if (needsConfirmation) setNotice(t('Check your email to confirm your account, then sign in.'))
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const field = 'mt-1.5 h-11 w-full rounded-[4px] border border-line-2 bg-paper px-3 text-[14px] text-ink outline-none transition-colors focus:border-botanical'
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-forest p-12 text-sage lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-2.5">
          <svg viewBox="0 0 32 32" className="size-9" aria-hidden>
            <rect width="32" height="32" rx="5" fill="#d5e7a1" />
            <path d="M16 26c0-7.5 2.2-12.6 8.6-15.8-1 7.4-4.2 12.6-8.6 15.8Zm0 0c0-5.4-2.1-9.4-7.4-11.4 0 5.3 3 9.2 7.4 11.4Z" fill="#142B24" />
            <rect x="6" y="5" width="20" height="2" rx="1" fill="#142B24" opacity=".85" />
          </svg>
          <span className="display text-[25px] font-[500] tracking-[0.14em] text-ivory">VERDANT</span>
        </div>
        <div className="max-w-md">
          <p className="display text-[38px] leading-[1.1] text-ivory">{t('One place for every indoor crop, from a windowsill to a plant factory.')}</p>
          <p className="mt-5 text-[14.5px] leading-relaxed text-sage">{t('Growers, operators, managers and engineers work from the same data, each with the view their job needs.')}</p>
        </div>
        <p className="text-[12px] text-sage/70">{t('Readings are labelled Measured, Simulated or Manual, always.')}</p>
      </aside>

      <main className="flex items-center justify-center bg-ivory px-4 py-10">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 flex items-center justify-between">
            <span className="display text-[21px] tracking-[0.14em] text-forest lg:invisible">VERDANT</span>
            <div role="radiogroup" aria-label="Language / Bahasa" className="flex rounded-full border border-line bg-paper p-0.5 text-[11.5px] font-semibold">
              {(['en', 'id'] as Lang[]).map((l) => (
                <button key={l} type="button" role="radio" aria-checked={lang === l} onClick={() => setLang(l)}
                  className={`h-7 rounded-full px-2.5 ${lang === l ? 'bg-forest text-lime' : 'text-ink-3 hover:text-ink'}`}>{l.toUpperCase()}</button>
              ))}
            </div>
          </div>

          <h1 className="display text-[30px] text-ink">{mode === 'in' ? t('Sign in') : t('Create your account')}</h1>
          <p className="mt-1.5 text-[14px] text-ink-3">
            {mode === 'in' ? t('Welcome back to your garden.') : t('You get a personal garden right away. Join or create a farm later.')}
          </p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            {mode === 'up' && (
              <label className="block text-[13px] font-medium text-ink-2">{t('Your name')}
                <input className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
              </label>
            )}
            <label className="block text-[13px] font-medium text-ink-2">{t('Email')}
              <input className={field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </label>
            <label className="block text-[13px] font-medium text-ink-2">{t('Password')}
              <input className={field} type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'in' ? 'current-password' : 'new-password'} minLength={8} required />
            </label>
            {error && <p role="alert" className="rounded-[4px] border border-[#e6c3b9] bg-[#f8ebe6] px-3 py-2 text-[13px] text-[#8a3a24]">{error}</p>}
            {notice && <p role="status" className="rounded-[4px] border border-sage-2 bg-lime-2 px-3 py-2 text-[13px] text-forest">{notice}</p>}
            <button type="submit" disabled={busy}
              className="h-11 w-full rounded-[4px] bg-forest text-[14px] font-semibold text-lime transition-colors hover:bg-forest-3 disabled:opacity-60">
              {busy ? t('Please wait…') : mode === 'in' ? t('Sign in') : t('Create account')}
            </button>
          </form>

          <p className="mt-6 text-center text-[13.5px] text-ink-3">
            {mode === 'in' ? t('New to VERDANT?') : t('Already have an account?')}{' '}
            <button type="button" className="font-semibold text-botanical underline-offset-2 hover:underline"
              onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(null); setNotice(null) }}>
              {mode === 'in' ? t('Create an account') : t('Sign in')}
            </button>
          </p>
        </div>
      </main>
    </div>
  )
}
