import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ID } from './id'

/**
 * Minimal i18n. English source strings are the keys, so untranslated text falls
 * back to readable English. Interpolate with {name}; a variable whose value is
 * itself a known key (e.g. a built-in plant name) is translated too.
 */
export type Lang = 'en' | 'id'

const DICTS: Record<Lang, Record<string, string>> = { en: {}, id: ID }
const LOCALES: Record<Lang, string> = { en: 'en-GB', id: 'id-ID' }

let current: Lang = readLang()

function readLang(): Lang {
  try { return localStorage.getItem('verdant.lang') === 'id' ? 'id' : 'en' } catch { return 'en' }
}

/** Locale for dates and numbers, readable outside React (formatters). */
export const locale = () => LOCALES[current]
export const numLocale = () => (current === 'id' ? 'id-ID' : 'en-US')

export type Vars = Record<string, string | number>

export function translate(s: string, vars?: Vars, lang: Lang = current): string {
  const dict = DICTS[lang]
  let out = dict[s] ?? s
  if (import.meta.env.DEV && lang === 'id' && !(s in dict)) ((globalThis as { __i18nMiss?: Set<string> }).__i18nMiss ??= new Set()).add(s)
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => {
    const v = vars[k]
    if (v == null) return m
    return typeof v === 'string' ? (dict[v] ?? v) : String(v)
  })
  return out
}

interface Ctx { lang: Lang; setLang: (l: Lang) => void; t: (s: string, vars?: Vars) => string }
const I18nCtx = createContext<Ctx>({ lang: 'en', setLang: () => {}, t: (s, v) => translate(s, v, 'en') })

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(current)
  const setLang = useCallback((l: Lang) => {
    current = l
    try { localStorage.setItem('verdant.lang', l) } catch { /* ignore */ }
    setLangState(l)
  }, [])
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  const value = useMemo(() => ({ lang, setLang, t: (s: string, v?: Vars) => translate(s, v, lang) }), [lang, setLang])
  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>
}

export const useT = () => useContext(I18nCtx)
