'use client'

import HelpTooltipIcon from '@/components/ui/HelpTooltipIcon'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { mergeClasses } from '@/lib/merge-classes'
import { useId } from 'react'

interface AudiobookDBAttributionProps {
  className?: string
}

export default function AudiobookDBAttribution({ className }: AudiobookDBAttributionProps) {
  const t = useTypeSafeTranslations()
  const id = useId().replace(/:/g, '')
  const shapeId = `audiobookdb-logo-shape-${id}`
  const maskId = `audiobookdb-logo-mask-${id}`

  return (
    <span className={mergeClasses('text-foreground inline-flex flex-wrap items-center gap-1.5 text-sm', className)}>
      <span className="text-foreground-muted">{t('MessageAudiobookDBCredit')}</span>
      <a className="text-foreground inline-flex items-center gap-1.5 font-semibold hover:underline" href="https://audiobookdb.org" target="_blank" rel="noreferrer">
        <svg viewBox="227.918 170.202 544.164 659.595" preserveAspectRatio="xMidYMid meet" className="h-4 w-auto shrink-0" aria-hidden="true" focusable="false">
          <defs>
            <g id={shapeId} transform="matrix(7.092, 0, 0, 7.092, 233.253, 175.537)" fill="#fff" stroke="none" strokeWidth="1">
              <g transform="translate(-12.388, -4.25)">
                <path d="M77.834,4.75 H16.597 v89.072 h61.237 c5.125,0,9.278 -4.152,9.278 -9.278 V14.028 C87.112,8.905,82.959,4.75,77.834,4.75 M31.442,90.111 H27.73 V8.461 h3.712 V90.111 z M44.432,64.131 V32.585 l25.979,15.773 L44.432,64.131 z" />
              </g>
            </g>
            <mask id={maskId} x="191.812" y="126.389" width="861.239" height="731.315" maskUnits="userSpaceOnUse" strokeWidth="0">
              <rect x="225.054" y="159.631" width="794.756" height="664.832" fill="#000" />
              <use href={`#${shapeId}`} fill="#fff" stroke="#fff" />
            </mask>
          </defs>
          <g mask={`url(#${maskId})`}>
            <rect x="225.054" y="159.631" width="794.756" height="664.832" fill="#f287e7" />
          </g>
        </svg>
        {t('LabelAudiobookDB')}
      </a>
      <HelpTooltipIcon text={t('MessageAudiobookDBHelp')} size="sm" />
    </span>
  )
}
