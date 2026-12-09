'use client'

import HelpTooltipIcon from '@/components/ui/HelpTooltipIcon'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { mergeClasses } from '@/lib/merge-classes'

interface AudiobookDBAttributionProps {
  className?: string
}

export default function AudiobookDBAttribution({ className }: AudiobookDBAttributionProps) {
  const t = useTypeSafeTranslations()

  return (
    <span className={mergeClasses('text-foreground-muted inline-flex flex-wrap items-center gap-1 text-sm', className)}>
      <span>{t('MessageAudiobookDBCredit')}</span>
      <a className="text-primary font-semibold tracking-wide hover:underline" href="https://audiobookdb.org" target="_blank" rel="noreferrer">
        {t('LabelAudiobookDB')}
      </a>
      <HelpTooltipIcon text={t('MessageAudiobookDBHelp')} size="sm" />
    </span>
  )
}
