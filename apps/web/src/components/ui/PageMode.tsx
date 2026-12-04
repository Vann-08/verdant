import { Info } from 'lucide-react'
import { useT } from '../../i18n'

/** How a shared equipment page is opened: by an operator, an engineer, or a grower doing both. */
export type PageMode = 'full' | 'control' | 'configure'

/** One line saying what this person can change on the page and who changes the rest. */
export function ReadOnlyNote({ text }: { text: string }) {
  const { t } = useT()
  return (
    <p className="flex items-start gap-3 rounded-md border border-line bg-paper px-4 py-3 text-[13px] leading-relaxed text-ink-2">
      <Info className="mt-0.5 size-4 shrink-0 text-botanical" />
      <span>{t(text)}</span>
    </p>
  )
}
