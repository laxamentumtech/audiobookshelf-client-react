'use client'

import Btn from '@/components/ui/Btn'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { useAudiobookDBRefresh } from '@/contexts/AudiobookDBRefreshContext'
import type { RefreshScope } from '@/types/api'

interface AudiobookDBRefreshCheckButtonProps {
  scope: RefreshScope
  libraryId: string
  disabled?: boolean
  className?: string
}

export default function AudiobookDBRefreshCheckButton({ scope, libraryId, disabled = false, className }: AudiobookDBRefreshCheckButtonProps) {
  const t = useTypeSafeTranslations()
  const { isAvailable, requestCheck } = useAudiobookDBRefresh()

  if (!isAvailable) return null

  return (
    <Btn
      size="small"
      disabled={disabled}
      className={className}
      ariaLabel={t('ButtonCheckAudiobookDBUpdates')}
      onClick={() => requestCheck(scope, libraryId)}
    >
      {t('ButtonCheckAudiobookDBUpdates')}
    </Btn>
  )
}
