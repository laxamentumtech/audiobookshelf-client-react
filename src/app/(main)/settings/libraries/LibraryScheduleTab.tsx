'use client'

import Checkbox from '@/components/ui/Checkbox'
import CronExpressionBuilder from '@/components/widgets/CronExpressionBuilder'
import CronExpressionPreview from '@/components/widgets/CronExpressionPreview'
import Dropdown from '@/components/ui/Dropdown'
import TextInput from '@/components/ui/TextInput'
import { useAudiobookDBRefresh } from '@/contexts/AudiobookDBRefreshState'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import type { LibrarySettings, RefreshPart, RefreshSchedule } from '@/types/api'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

const DEFAULT_CRON = '0 0 * * 1'
const DEFAULT_BUDGET = 50

const PART_LABEL_KEYS: Record<RefreshPart, string> = {
  metadata: 'LabelRefreshPartMetadata',
  cover: 'LabelRefreshPartCover',
  chapters: 'LabelRefreshPartChapters'
}

interface LibraryScheduleTabProps {
  settings: LibrarySettings
  onSettingsChange: (updater: (prev: LibrarySettings) => LibrarySettings) => void
  onScheduleValidityChange?: (valid: boolean) => void
  libraryId?: string | null
}

export default function LibraryScheduleTab({ settings, onSettingsChange, onScheduleValidityChange, libraryId }: LibraryScheduleTabProps) {
  const t = useTypeSafeTranslations()
  const [enableAutoScan, setEnableAutoScan] = useState(() => !!settings.autoScanCronExpression)
  const [cronExpression, setCronExpression] = useState(() => settings.autoScanCronExpression || DEFAULT_CRON)
  const [isValid, setIsValid] = useState(true)

  const reportedScheduleValidRef = useRef<boolean | null>(null)

  useEffect(() => {
    const scheduleValid = enableAutoScan ? isValid : true
    if (reportedScheduleValidRef.current === scheduleValid) return
    reportedScheduleValidRef.current = scheduleValid
    onScheduleValidityChange?.(scheduleValid)
  }, [enableAutoScan, isValid, onScheduleValidityChange])

  const emitChange = useCallback(
    (expression: string | null) => {
      onSettingsChange((prev) => {
        if (prev.autoScanCronExpression === expression) return prev
        return { ...prev, autoScanCronExpression: expression }
      })
    },
    [onSettingsChange]
  )

  const handleToggleEnable = (checked: boolean) => {
    setEnableAutoScan(checked)
    if (!checked) {
      emitChange(null)
    } else {
      if (!cronExpression) {
        setCronExpression(DEFAULT_CRON)
      }
      emitChange(cronExpression || DEFAULT_CRON)
    }
  }

  const handleCronChange = useCallback(
    (value: string, valid: boolean) => {
      setCronExpression(value)
      setIsValid(valid)
      if (valid) {
        emitChange(value)
      } else if (enableAutoScan) {
        emitChange(null)
      }
    },
    [enableAutoScan, emitChange]
  )

  // ============================================================================
  // AUDIOBOOKDB REFRESH SCHEDULE
  // ============================================================================

  const { capabilityState, capabilities, getSchedule, saveSchedule } = useAudiobookDBRefresh()
  const showRefreshSchedule = capabilityState === 'available' && capabilities?.enabled === true && capabilities?.mode === 'durable' && libraryId

  const [refreshSchedule, setRefreshSchedule] = useState<RefreshSchedule | null>(null)
  const [refreshScheduleLoading, setRefreshScheduleLoading] = useState(false)
  const [refreshScheduleError, setRefreshScheduleError] = useState<string | null>(null)
  const [refreshSaving, setRefreshSaving] = useState(false)
  const [refreshSaveError, setRefreshSaveError] = useState<string | null>(null)

  // Form state
  const [refreshEnabled, setRefreshEnabled] = useState(false)
  const [refreshCron, setRefreshCron] = useState(DEFAULT_CRON)
  const [refreshCronValid, setRefreshCronValid] = useState(true)
  const [refreshOwnerId, setRefreshOwnerId] = useState<string>('')
  const [refreshParts, setRefreshParts] = useState<RefreshPart[]>([])
  const [refreshBudget, setRefreshBudget] = useState<number>(DEFAULT_BUDGET)
  const [refreshReportOnlyAck, setRefreshReportOnlyAck] = useState(false)

  const [refreshDirty, setRefreshDirty] = useState(false)

  const ownerOptions = useMemo(() => refreshSchedule?.ownerOptions ?? [], [refreshSchedule])
  const supportedParts = useMemo(() => capabilities?.parts ?? [], [capabilities])

  const loadSchedule = useCallback(async () => {
    if (!libraryId) return
    setRefreshScheduleLoading(true)
    setRefreshScheduleError(null)
    const result = await getSchedule(libraryId)
    if (result.ok) {
      setRefreshSchedule(result.data)
      setRefreshEnabled(result.data.enabled)
      setRefreshCron(result.data.cron || DEFAULT_CRON)
      setRefreshOwnerId(result.data.ownerId || '')
      setRefreshParts(result.data.parts || [])
      setRefreshBudget(result.data.budget ?? DEFAULT_BUDGET)
      setRefreshReportOnlyAck(result.data.reportOnly === true)
      setRefreshDirty(false)
      setRefreshScheduleError(null)
    } else {
      setRefreshScheduleError(result.error)
    }
    setRefreshScheduleLoading(false)
  }, [getSchedule, libraryId])

  useEffect(() => {
    if (showRefreshSchedule && libraryId) {
      void loadSchedule()
    }
  }, [showRefreshSchedule, libraryId, loadSchedule])

  const handleRefreshToggle = (checked: boolean) => {
    setRefreshEnabled(checked)
    setRefreshDirty(true)
    setRefreshSaveError(null)
  }

  const handleRefreshCronChange = useCallback((value: string, valid: boolean) => {
    setRefreshCron(value)
    setRefreshCronValid(valid)
    setRefreshDirty(true)
    setRefreshSaveError(null)
  }, [])

  const handleRefreshOwnerChange = (value: string | number) => {
    setRefreshOwnerId(String(value))
    setRefreshDirty(true)
    setRefreshSaveError(null)
  }

  const handleRefreshPartToggle = (part: RefreshPart) => {
    setRefreshParts((prev) => {
      const next = prev.includes(part) ? prev.filter((p) => p !== part) : [...prev, part]
      return next
    })
    setRefreshDirty(true)
    setRefreshSaveError(null)
  }

  const handleRefreshBudgetChange = (value: string) => {
    const parsed = parseInt(value, 10)
    if (!isNaN(parsed) && parsed >= 0) {
      setRefreshBudget(parsed)
      setRefreshDirty(true)
      setRefreshSaveError(null)
    }
  }

  const handleRefreshReportOnlyAck = (checked: boolean) => {
    setRefreshReportOnlyAck(checked)
    setRefreshDirty(true)
    setRefreshSaveError(null)
  }

  const handleRefreshSave = async () => {
    if (!libraryId || !refreshEnabled) return
    setRefreshSaving(true)
    setRefreshSaveError(null)

    const payload: Partial<Omit<RefreshSchedule, 'libraryId'>> = {
      enabled: refreshEnabled,
      cron: refreshCronValid ? refreshCron : undefined,
      ownerId: refreshOwnerId || undefined,
      parts: refreshParts.length > 0 ? refreshParts : undefined,
      budget: refreshBudget,
      reportOnly: refreshReportOnlyAck
    }

    const result = await saveSchedule(libraryId, payload)
    if (result.ok) {
      setRefreshSchedule(result.data)
      setRefreshEnabled(result.data.enabled)
      setRefreshCron(result.data.cron || DEFAULT_CRON)
      setRefreshOwnerId(result.data.ownerId || '')
      setRefreshParts(result.data.parts || [])
      setRefreshBudget(result.data.budget ?? DEFAULT_BUDGET)
      setRefreshReportOnlyAck(result.data.reportOnly === true)
      setRefreshDirty(false)
      setRefreshSaveError(null)
    } else {
      setRefreshSaveError(result.error)
    }
    setRefreshSaving(false)
  }

  return (
    <div className="mb-4 h-full w-full px-1 py-1 md:px-4">
      {/* ==================================================================
          LIBRARY SCAN SCHEDULE (existing)
         ================================================================== */}
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-foreground text-base md:text-lg">{t('HeaderScheduleLibraryScans')}</h2>
        <Checkbox value={enableAutoScan} onChange={handleToggleEnable} label={t('LabelEnable')} size="medium" />
      </div>

      {enableAutoScan ? (
        <div className="flex flex-col gap-2">
          <CronExpressionBuilder value={cronExpression} onChange={handleCronChange} />
          <CronExpressionPreview cronExpression={cronExpression} isValid={isValid} />
        </div>
      ) : (
        <p className="text-base text-yellow-400">{t('MessageScheduleLibraryScanNote')}</p>
      )}

      {/* ==================================================================
          AUDIOBOOKDB REFRESH SCHEDULE (separate section, separate save)
         ================================================================== */}
      {showRefreshSchedule && (
        <div className="mt-6 border-t border-border pt-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-foreground text-base md:text-lg">{t('HeaderAudiobookDBRefreshSchedule')}</h2>
            <Checkbox
              value={refreshEnabled}
              onChange={handleRefreshToggle}
              label={t('LabelEnable')}
              size="medium"
              disabled={refreshScheduleLoading}
            />
          </div>

          {refreshScheduleLoading && (
            <p className="text-muted text-sm" role="status">{t('MessageLoading')}</p>
          )}

          {refreshScheduleError && (
            <p className="text-error text-sm" role="alert">{refreshScheduleError}</p>
          )}

          {!refreshScheduleLoading && !refreshScheduleError && refreshEnabled && (
            <div className="flex flex-col gap-4">
              {/* Cron */}
              <div className="flex flex-col gap-1">
                <CronExpressionBuilder value={refreshCron} onChange={handleRefreshCronChange} />
                <CronExpressionPreview cronExpression={refreshCron} isValid={refreshCronValid} />
              </div>

              {/* Owner */}
              {ownerOptions.length > 0 && (
                <div className="flex flex-col gap-1">
                  <Dropdown
                    value={refreshOwnerId || undefined}
                    label={t('LabelRefreshOwner')}
                    ariaLabel={t('LabelRefreshOwner')}
                    items={ownerOptions.map((o) => ({ text: o.name, value: o.id }))}
                    onChange={handleRefreshOwnerChange}
                    size="medium"
                  />
                  <p className="text-muted text-xs">{t('MessageRefreshOwnerHelp')}</p>
                </div>
              )}

              {/* Parts */}
              {supportedParts.length > 0 && (
                <div className="flex flex-col gap-1">
                  <span className="text-foreground text-sm font-medium">{t('LabelRefreshParts')}</span>
                  <div className="flex flex-wrap gap-3">
                    {supportedParts.map((part) => (
                      <Checkbox
                        key={part}
                        value={refreshParts.includes(part)}
                        onChange={() => handleRefreshPartToggle(part)}
                        label={t(PART_LABEL_KEYS[part] as Parameters<typeof t>[0])}
                        size="small"
                      />
                    ))}
                  </div>
                  <p className="text-muted text-xs">{t('MessageRefreshPartsHelp')}</p>
                </div>
              )}

              {/* Budget */}
              <div className="flex flex-col gap-1">
                <TextInput
                  label={t('LabelRefreshBudget')}
                  type="number"
                  value={refreshBudget}
                  onChange={handleRefreshBudgetChange}
                  size="medium"
                  min={0}
                />
                <p className="text-muted text-xs">{t('MessageRefreshBudgetHelp')}</p>
              </div>

              {/* Report-only acknowledgement */}
              <Checkbox
                value={refreshReportOnlyAck}
                onChange={handleRefreshReportOnlyAck}
                label={t('LabelRefreshReportOnlyAck')}
                size="medium"
              />
              <p className="text-muted text-xs">{t('MessageRefreshReportOnlyHelp')}</p>

              {/* Server-provided run info */}
              {refreshSchedule && (
                <div className="flex flex-col gap-1 rounded border border-border p-3">
                  {refreshSchedule.nextRunAt && (
                    <p className="text-foreground text-sm">
                      <span className="font-medium">{t('LabelRefreshNextRun')}:</span>{' '}
                      {new Date(refreshSchedule.nextRunAt).toLocaleString()}
                    </p>
                  )}
                  {refreshSchedule.lastRunAt && (
                    <p className="text-foreground text-sm">
                      <span className="font-medium">{t('LabelRefreshLastRun')}:</span>{' '}
                      {new Date(refreshSchedule.lastRunAt).toLocaleString()}
                    </p>
                  )}
                  {refreshSchedule.missedSlots !== undefined && refreshSchedule.missedSlots > 0 && (
                    <p className="text-foreground text-sm">
                      <span className="font-medium">{t('LabelRefreshMissedSlots')}:</span>{' '}
                      {refreshSchedule.missedSlots}
                    </p>
                  )}
                  {refreshSchedule.coalescedSlots !== undefined && refreshSchedule.coalescedSlots > 0 && (
                    <p className="text-foreground text-sm">
                      <span className="font-medium">{t('LabelRefreshCoalescedSlots')}:</span>{' '}
                      {refreshSchedule.coalescedSlots}
                    </p>
                  )}
                </div>
              )}

              {/* Save button */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="rounded bg-primary px-4 py-2 text-sm text-white disabled:opacity-50"
                  disabled={refreshSaving || !refreshDirty || !refreshReportOnlyAck}
                  onClick={handleRefreshSave}
                  aria-busy={refreshSaving}
                >
                  {refreshSaving ? t('MessageSaving') : t('ButtonSave')}
                </button>
                {refreshSaveError && (
                  <p className="text-error text-sm" role="alert">{refreshSaveError}</p>
                )}
              </div>

              {/* Report-only note */}
              <p className="text-muted text-xs">{t('MessageRefreshReportOnlyNote')}</p>
            </div>
          )}

          {!refreshScheduleLoading && !refreshScheduleError && !refreshEnabled && (
            <p className="text-muted text-sm">{t('MessageRefreshScheduleDisabled')}</p>
          )}

          {/* Capability/retention blocking reason */}
          {capabilityState === 'available' && capabilities?.blockingReason && (
            <p className="text-yellow-400 text-sm mt-2" role="status">{capabilities.blockingReason}</p>
          )}
        </div>
      )}
    </div>
  )
}
