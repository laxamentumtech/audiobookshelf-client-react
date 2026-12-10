'use client'

import {
  getAudiobookDBRefreshProposalAction,
  submitAudiobookDBRefreshDecisionsAction
} from '@/app/actions/audiobookdbRefreshActions'
import Btn from '@/components/ui/Btn'
import Checkbox from '@/components/ui/Checkbox'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import {
  buildRefreshDecision,
  getRefreshValueText,
  hasProposedRefreshValue,
  isEmptyForRefreshFill,
  isExplicitAuthoritativeRemoval,
  isUsableProposalField
} from '@/lib/audiobookdbRefresh'
import type {
  RefreshAvailability,
  RefreshComparisonStatus,
  RefreshDecision,
  RefreshIdentityCandidate,
  RefreshIdentityChoice,
  RefreshProposal,
  RefreshProposalField
} from '@/types/api'
import type { TranslationKey, TypeSafeTranslations } from '@/types/translations'
import { useRouter } from 'next/navigation'
import { useCallback, useMemo, useRef, useState } from 'react'

interface AudiobookDBRefreshProposalReviewProps {
  proposal: RefreshProposal
  libraryId?: string
  readOnly?: boolean
  onProposalReload?: (proposal: RefreshProposal) => void
}

type IdentityRequirement = {
  key: string
  creditId?: string
  seriesId?: string
  label: string
  candidates: RefreshIdentityCandidate[]
}

type IdentityDraft = {
  action: RefreshIdentityChoice['action']
  selectedRowId?: string
}

const statusKeyByValue: Record<RefreshComparisonStatus, TranslationKey> = {
  unchanged: 'LabelRefreshStatusUnchanged',
  changed: 'LabelRefreshStatusChanged',
  unbaselined: 'LabelRefreshStatusUnbaselined',
  unknown: 'LabelRefreshStatusUnknown',
  not_visible: 'LabelRefreshStatusNotVisible',
  unsupported: 'LabelRefreshStatusUnsupported',
  merged: 'LabelRefreshStatusMerged',
  deleted: 'LabelRefreshStatusDeleted',
  missing: 'LabelRefreshStatusMissing'
}

const availabilityKeyByValue: Record<RefreshAvailability, TranslationKey> = {
  present: 'LabelRefreshAvailabilityPresent',
  empty: 'LabelRefreshAvailabilityEmpty',
  unrequested: 'LabelRefreshAvailabilityUnrequested',
  unknown: 'LabelRefreshAvailabilityUnknown',
  not_visible: 'LabelRefreshAvailabilityNotVisible',
  unsupported: 'LabelRefreshAvailabilityUnsupported'
}

const provenanceKeyByValue = {
  provider_change: 'LabelRefreshProvenanceProviderChange',
  first_comparison: 'LabelRefreshProvenanceFirstComparison',
  local_edit: 'LabelRefreshProvenanceLocalEdit'
} as const

const groupTranslationKey: Record<string, TranslationKey> = {
  metadata: 'LabelRefreshGroupMetadata',
  cover: 'LabelRefreshGroupCover',
  chapters: 'LabelRefreshGroupChapters',
  credits: 'LabelRefreshGroupCredits',
  author: 'LabelRefreshGroupAuthor',
  series: 'LabelRefreshGroupSeries',
  item: 'LabelRefreshGroupMetadata'
}

function groupLabel(group: string, t: TypeSafeTranslations): string {
  const key = groupTranslationKey[group]
  return key ? t(key) : group
}

function getIdentityRequirements(proposal: RefreshProposal): IdentityRequirement[] {
  return (proposal.identityCandidates ?? []).flatMap((identity) => {
    const key = identity.creditId ?? identity.seriesId
    if (!key) return []
    return [{
      key,
      creditId: identity.creditId,
      seriesId: identity.seriesId,
      label: identity.candidates[0]?.name ?? key,
      candidates: identity.candidates
    }]
  })
}

function getFieldKey(field: RefreshProposalField): string {
  return `${field.group}:${field.field}`
}

function isAssetField(field: RefreshProposalField): boolean {
  return field.group === 'cover' || field.group === 'chapters'
}

function displayValue(field: RefreshProposalField, value: unknown, present: boolean, t: TypeSafeTranslations): string {
  if (!present) return t('MessageRefreshValueUnavailable')
  if (field.group === 'cover') {
    return value === null ? t('MessageRefreshNoCover') : t('MessageRefreshCoverAvailable')
  }
  if (field.group === 'chapters') {
    const chapters = Array.isArray(value) ? value : []
    return t('MessageRefreshChapterCount', { count: chapters.length })
  }
  return getRefreshValueText(value)
}

function getIdentityChoiceValue(value: string): IdentityDraft | null {
  const separator = value.indexOf(':')
  if (separator < 0) {
    if (value === 'create_distinct' || value === 'keep_local') return { action: value }
    return null
  }
  const action = value.slice(0, separator) as RefreshIdentityChoice['action']
  return { action, selectedRowId: value.slice(separator + 1) }
}

function makeIdentityChoices(
  requirements: IdentityRequirement[],
  drafts: Record<string, IdentityDraft>,
  distinctNames: Record<string, string>
): RefreshIdentityChoice[] {
  return requirements.flatMap((requirement) => {
    const draft = drafts[requirement.key]
    if (!draft) return []
    return [
      {
        ...(requirement.creditId ? { creditId: requirement.creditId } : {}),
        ...(requirement.seriesId ? { seriesId: requirement.seriesId } : {}),
        action: draft.action,
        ...(draft.selectedRowId ? { selectedRowId: draft.selectedRowId } : {}),
        ...(draft.action === 'create_distinct' ? { disambiguatedName: distinctNames[requirement.key] ?? '' } : {})
      }
    ]
  })
}

function getChapterRows(value: unknown): Array<Record<string, unknown>> {
  let list: unknown[] = []
  if (Array.isArray(value)) {
    list = value
  } else if (value && typeof value === 'object' && 'chapters' in value && Array.isArray(value.chapters)) {
    list = value.chapters
  }
  return list.filter((chapter): chapter is Record<string, unknown> => Boolean(chapter) && typeof chapter === 'object' && !Array.isArray(chapter))
}

function ChapterPreview({ value }: { value: unknown }) {
  const t = useTypeSafeTranslations()
  const chapters = getChapterRows(value)
  const valueRecord = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  const lastChapter = chapters[chapters.length - 1]
  const runtime = valueRecord.runtime ?? valueRecord.duration ?? valueRecord.runtimeSeconds ?? lastChapter?.end ?? lastChapter?.endTime ?? lastChapter?.endOffset

  return (
    <div>
      <p className="mb-2">{t('MessageRefreshChapterCount', { count: chapters.length || (Array.isArray(value) ? value.length : 0) })}</p>
      {runtime !== undefined && <p className="mb-2">{t('LabelDuration')}: {getRefreshValueText(runtime)}</p>}
      {chapters.length > 0 && (
        <ol className="list-inside list-decimal space-y-1">
          {chapters.map((chapter, index) => {
            const title = getRefreshValueText(chapter.title ?? chapter.name) || t('LabelRefreshChapterNumber', { number: index + 1 })
            const start = chapter.start ?? chapter.startTime ?? chapter.startOffset
            const end = chapter.end ?? chapter.endTime ?? chapter.endOffset
            return (
              <li key={`${index}-${title}`}>
                {title}
                {(start !== undefined || end !== undefined) && (
                  <span className="text-foreground-muted ms-2 text-sm">
                    {start !== undefined ? String(start) : ''}
                    {start !== undefined && end !== undefined ? '–' : ''}
                    {end !== undefined ? String(end) : ''}
                  </span>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

function RefreshValue({ field, value, present }: { field: RefreshProposalField; value: unknown; present: boolean }) {
  const t = useTypeSafeTranslations()
  if (field.group === 'chapters' && present) return <ChapterPreview value={value} />
  return <p className="break-words">{displayValue(field, value, present, t)}</p>
}

export default function AudiobookDBRefreshProposalReview({ proposal: initialProposal, libraryId, readOnly = false, onProposalReload }: AudiobookDBRefreshProposalReviewProps) {
  const t = useTypeSafeTranslations()
  const router = useRouter()
  const [proposal, setProposal] = useState(initialProposal)
  const [selectedFieldKeys, setSelectedFieldKeys] = useState<string[]>([])
  const [action, setAction] = useState<RefreshDecision['action']>('replace_selected')
  const [assetReviewKey, setAssetReviewKey] = useState<string | null>(null)
  const [identityDrafts, setIdentityDrafts] = useState<Record<string, IdentityDraft>>({})
  const [distinctNames, setDistinctNames] = useState<Record<string, string>>({})
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [confirmRemoval, setConfirmRemoval] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submissionRef = useRef<{ fingerprint: string; key: string } | null>(null)
  const identityRequirements = useMemo(() => getIdentityRequirements(proposal), [proposal])
  const selectedFields = useMemo(
    () => proposal.fields.filter((field) => selectedFieldKeys.includes(getFieldKey(field))),
    [proposal.fields, selectedFieldKeys]
  )
  const includesAsset = selectedFields.some(isAssetField)
  const invalidAssetSelection = includesAsset && (selectedFields.length !== 1 || !selectedFields.every(isAssetField))
  const removalFields = action === 'replace_selected' ? selectedFields.filter(isExplicitAuthoritativeRemoval) : []
  const replaceNeedsConfirmation = action === 'replace_selected' && selectedFields.some((field) => field.protected || field.provenance === 'local_edit')
  const needsIdentityChoice = selectedFields.some((field) => field.group === 'credits' || field.group === 'series') && identityRequirements.length > 0
  const identityChoices = useMemo(
    () => makeIdentityChoices(identityRequirements, identityDrafts, distinctNames),
    [distinctNames, identityDrafts, identityRequirements]
  )
  const identityChoicesComplete = !needsIdentityChoice || (identityChoices.length === identityRequirements.length && identityChoices.every((choice) => choice.action !== 'create_distinct' || Boolean(choice.disambiguatedName?.trim())))
  const proposalStale = Boolean(proposal.stale || proposal.conflict || selectedFields.some((field) => field.stale || field.conflict))

  const toggleField = useCallback((field: RefreshProposalField, checked: boolean) => {
    const key = getFieldKey(field)
    setSelectedFieldKeys((previous) => checked ? [...new Set([...previous, key])] : previous.filter((existing) => existing !== key))
    setAssetReviewKey(null)
    setConfirmReplace(false)
    setConfirmRemoval(false)
  }, [])

  const reviewAsset = useCallback((field: RefreshProposalField) => {
    setSelectedFieldKeys([getFieldKey(field)])
    setAssetReviewKey(getFieldKey(field))
    setAction('replace_selected')
    setConfirmReplace(false)
    setConfirmRemoval(false)
    setError(null)
  }, [])

  const reloadProposal = useCallback(async () => {
    const result = await getAudiobookDBRefreshProposalAction(proposal.id)
    if (result.ok) {
      setProposal(result.data)
      onProposalReload?.(result.data)
      setSelectedFieldKeys([])
      setIdentityDrafts({})
      setDistinctNames({})
      setConfirmReplace(false)
      setConfirmRemoval(false)
      setError(null)
      return result.data
    }
    setError(result.error)
    return null
  }, [onProposalReload, proposal.id])

  const submitDecision = useCallback(() => {
    if (isSubmitting || proposalStale || selectedFields.length === 0 || invalidAssetSelection || !identityChoicesComplete) return
    if (action === 'fill_empty' && selectedFields.some((field) => !Object.prototype.hasOwnProperty.call(field, 'currentValue') || !isEmptyForRefreshFill(field.currentValue))) return
    if (replaceNeedsConfirmation && !confirmReplace) return
    if (removalFields.length > 0 && !confirmRemoval) return

    const fields = selectedFields.map((field) => field.field)
    const confirmations: Record<string, boolean> = {}
    if (replaceNeedsConfirmation) confirmations.replaceEditedOrUnowned = true
    if (removalFields.length > 0) confirmations.authoritativeRemoval = true
    const decision = buildRefreshDecision(proposal.id, proposal.version, action, fields, {
      policy: action,
      identityChoice: needsIdentityChoice ? identityChoices : undefined,
      confirmations: Object.keys(confirmations).length ? confirmations : undefined
    })
    const fingerprint = JSON.stringify(decision)
    if (!submissionRef.current || submissionRef.current.fingerprint !== fingerprint) {
      const key = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
      submissionRef.current = { fingerprint, key }
    }

    setIsSubmitting(true)
    setError(null)
    void submitAudiobookDBRefreshDecisionsAction([decision], submissionRef.current.key).then(async (result) => {
      setIsSubmitting(false)
      if (!result.ok) {
        if (result.status === 409) {
          const refreshedProposal = await reloadProposal()
          if (refreshedProposal) setError(t('MessageRefreshStaleReload'))
        } else {
          setError(result.error)
        }
        return
      }
      submissionRef.current = null
      const query = new URLSearchParams({ jobId: result.data.jobId })
      if (libraryId) query.set('libraryId', libraryId)
      router.push(`/audiobookdb/refresh?${query.toString()}`)
    }).catch((requestError: unknown) => {
      setIsSubmitting(false)
      setError(requestError instanceof Error ? requestError.message : t('MessageAudiobookDBRefreshRequestFailed'))
    })
  }, [
    action,
    confirmRemoval,
    confirmReplace,
    identityChoices,
    identityChoicesComplete,
    invalidAssetSelection,
    isSubmitting,
    libraryId,
    needsIdentityChoice,
    proposal.id,
    proposal.version,
    proposalStale,
    reloadProposal,
    removalFields.length,
    replaceNeedsConfirmation,
    router,
    selectedFields,
    t
  ])

  const openChapterEditor = useCallback(() => {
    const itemId = proposal.target.kind === 'item' ? proposal.target.itemId : undefined
    const targetLibraryId = proposal.libraryId ?? libraryId
    if (!itemId || !targetLibraryId) return
    router.push(`/library/${encodeURIComponent(targetLibraryId)}/item/${encodeURIComponent(itemId)}?refreshReview=chapters`)
  }, [libraryId, proposal.libraryId, proposal.target, router])

  const fieldsByGroup = useMemo(() => {
    const groups = new Map<string, RefreshProposalField[]>()
    for (const field of proposal.fields) {
      const group = groups.get(field.group) ?? []
      group.push(field)
      groups.set(field.group, group)
    }
    return [...groups.entries()]
  }, [proposal.fields])

  const targetLabel = proposal.target.kind === 'item'
    ? proposal.target.itemId
    : proposal.target.kind === 'author'
      ? proposal.target.authorId
      : proposal.target.seriesId
  const displayTargetKind = groupLabel(proposal.target.kind, t)
  const releaseId = proposal.linkedReleaseId ?? proposal.releaseId
  const provenance = proposal.provenance

  return (
    <section className="border-border mt-4 border-t pt-4" aria-labelledby={`refresh-proposal-${proposal.id}`}>
      <header className="mb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={`refresh-proposal-${proposal.id}`} className="text-lg font-semibold">
              {t('HeaderRefreshProposalFor', { kind: displayTargetKind, id: targetLabel })}
            </h2>
            {proposal.target.kind !== 'item' && typeof proposal.affectedBookCount === 'number' && (
              <p className="text-foreground-muted text-sm">{t('MessageRefreshAffectedBookCount', { count: proposal.affectedBookCount })}</p>
            )}
          </div>
          <div className="text-foreground-muted text-sm">
            {releaseId && <p>{t('LabelRefreshLinkedRelease')}: {releaseId}</p>}
            {proposal.source && <p>{t('LabelRefreshSource')}: {getRefreshValueText(proposal.source)}</p>}
            {proposal.checkedAt && <p>{t('LabelRefreshCheckedAt')}: <time dateTime={proposal.checkedAt}>{proposal.checkedAt}</time></p>}
          </div>
        </div>
        {provenance && <p className="mt-2">{t(provenanceKeyByValue[provenance])}</p>}
        {(proposal.stale || proposal.conflict) && <p className="text-warning mt-2" role="status">{proposal.stale ? t('MessageRefreshProposalStale') : t('MessageRefreshBindingConflict')}</p>}
      </header>

      {fieldsByGroup.map(([group, fields]) => (
        <section key={group} className="border-border mb-5 border-b pb-4" aria-labelledby={`refresh-group-${proposal.id}-${group}`}>
          <h3 id={`refresh-group-${proposal.id}-${group}`} className="mb-3 font-semibold">{groupLabel(group, t)}</h3>
          <div className="space-y-4">
            {fields.map((field) => {
              const key = getFieldKey(field)
              const selected = selectedFieldKeys.includes(key)
              const usable = isUsableProposalField(field)
              const individualAsset = isAssetField(field)
              const bulkSelectable = !readOnly && usable && !individualAsset && !field.protected && !field.stale && !field.conflict
              const fieldProvenance = field.provenance ?? provenance
              const explicitRemoval = isExplicitAuthoritativeRemoval(field)
              const proposedPresent = hasProposedRefreshValue(field)
              const currentPresent = Object.prototype.hasOwnProperty.call(field, 'currentValue')

              return (
                <div key={key} className="min-w-0">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {bulkSelectable && (
                        <Checkbox label={field.field} value={selected} onChange={(checked) => toggleField(field, checked)} />
                      )}
                      <h4 className="font-medium">{field.field}</h4>
                    </div>
                    {fieldProvenance && <span className="text-foreground-muted text-sm">{t(provenanceKeyByValue[fieldProvenance])}</span>}
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="border-border min-w-0 rounded-md border p-3">
                      <h5 className="text-foreground-muted mb-2 text-sm font-semibold">{t('LabelRefreshLocalValue')}</h5>
                      <RefreshValue field={field} value={field.currentValue} present={currentPresent} />
                    </div>
                    <div className="border-border min-w-0 rounded-md border p-3">
                      <h5 className="text-foreground-muted mb-2 text-sm font-semibold">{t('LabelRefreshProposedValue')}</h5>
                      <RefreshValue field={field} value={field.proposedValue} present={proposedPresent} />
                    </div>
                  </div>
                  <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <div className="flex gap-1"><dt className="text-foreground-muted">{t('LabelRefreshComparisonStatus')}</dt><dd>{t(statusKeyByValue[field.status ?? 'unknown'])}</dd></div>
                    <div className="flex gap-1"><dt className="text-foreground-muted">{t('LabelRefreshAvailability')}</dt><dd>{t(availabilityKeyByValue[field.availability ?? 'unknown'])}</dd></div>
                  </dl>
                  {field.protected && <p className="text-warning mt-2" role="status">{field.protectedReason || t('MessageRefreshFieldProtected')}</p>}
                  {(field.stale || field.conflict) && <p className="text-error mt-2" role="alert">{field.stale ? t('MessageRefreshProposalStale') : t('MessageRefreshBindingConflict')}</p>}
                  {field.availability === 'empty' && !explicitRemoval && (
                    <p className="text-foreground-muted mt-2 text-sm">{t('MessageRefreshEmptyIsNotRemoval')}</p>
                  )}
                  {explicitRemoval && <p className="text-warning mt-2 text-sm">{t('MessageRefreshAuthoritativeRemoval')}</p>}
                  {individualAsset && !readOnly && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Btn size="small" disabled={!usable || proposalStale} onClick={() => reviewAsset(field)}>
                        {field.group === 'cover' ? t('ButtonRefreshReviewCover') : t('ButtonRefreshReviewChapters')}
                      </Btn>
                      {field.group === 'chapters' && (
                        <Btn size="small" color="bg-bg" disabled={proposal.target.kind !== 'item' || proposalStale} onClick={openChapterEditor}>
                          {t('ButtonRefreshOpenChapterEditor')}
                        </Btn>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      ))}

      {identityRequirements.length > 0 && !readOnly && (
        <section className="border-border mb-5 border-b pb-4" aria-labelledby={`refresh-identity-${proposal.id}`}>
          <h3 id={`refresh-identity-${proposal.id}`} className="mb-3 font-semibold">{t('HeaderRefreshIdentityResolution')}</h3>
          <div className="space-y-4">
            {identityRequirements.map((requirement) => {
              const draft = identityDrafts[requirement.key]
              const selectValue = draft ? (draft.selectedRowId ? `${draft.action}:${draft.selectedRowId}` : draft.action) : ''
              return (
                <fieldset key={requirement.key} className="min-w-0">
                  <legend className="mb-2 font-medium">{requirement.label}</legend>
                  {requirement.candidates.filter((candidate) => candidate.eligible === false).map((candidate) => (
                    <p key={candidate.id} className="text-foreground-muted text-sm">{candidate.name} · {t('MessageRefreshCandidateIneligible')}</p>
                  ))}
                  <label className="mb-2 block text-sm" htmlFor={`refresh-identity-choice-${proposal.id}-${requirement.key}`}>
                    {t('LabelRefreshIdentityChoice')}
                  </label>
                  <select
                    id={`refresh-identity-choice-${proposal.id}-${requirement.key}`}
                    className="bg-bg border-border focus-visible:ring-accent w-full rounded-md border px-3 py-2 focus-visible:ring-2"
                    value={selectValue}
                    onChange={(event) => {
                      const next = getIdentityChoiceValue(event.target.value)
                      setIdentityDrafts((previous) => {
                        if (!next) {
                          const rest = { ...previous }
                          delete rest[requirement.key]
                          return rest
                        }
                        return { ...previous, [requirement.key]: next }
                      })
                    }}
                  >
                    <option value="">{t('LabelSelect')}</option>
                    {requirement.candidates.filter((candidate) => candidate.eligible !== false).map((candidate) => (
                      <optgroup key={candidate.id} label={candidate.name}>
                        {candidate.isUniqueUnlinked && <option value={`confirm_unique:${candidate.id}`}>{t('OptionRefreshConfirmUnique')}</option>}
                        {candidate.isDuplicate && <option value={`select_duplicate:${candidate.id}`}>{t('OptionRefreshSelectDuplicate')}</option>}
                        <option value={`attach_existing:${candidate.id}`}>{t('OptionRefreshAttachExisting')}</option>
                      </optgroup>
                    ))}
                    <option value="create_distinct">{t('OptionRefreshCreateDistinct')}</option>
                    <option value="keep_local">{t('OptionRefreshKeepLocal')}</option>
                  </select>
                  {draft?.action === 'create_distinct' && (
                    <label className="mt-2 block text-sm">
                      {t('LabelRefreshDisambiguatedName')}
                      <input
                        className="bg-bg border-border focus-visible:ring-accent mt-1 block w-full rounded-md border px-3 py-2 focus-visible:ring-2"
                        value={distinctNames[requirement.key] ?? ''}
                        onChange={(event) => setDistinctNames((previous) => ({ ...previous, [requirement.key]: event.target.value }))}
                      />
                    </label>
                  )}
                </fieldset>
              )
            })}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm" htmlFor={`refresh-action-${proposal.id}`}>{t('LabelRefreshDecision')}</label>
        <select
          id={`refresh-action-${proposal.id}`}
          className="bg-bg border-border focus-visible:ring-accent rounded-md border px-3 py-2 focus-visible:ring-2"
          value={action}
          disabled={readOnly || assetReviewKey !== null}
          onChange={(event) => {
            setAction(event.target.value as RefreshDecision['action'])
            setConfirmReplace(false)
            setConfirmRemoval(false)
          }}
        >
          <option value="fill_empty">{t('ButtonRefreshFillEmpty')}</option>
          <option value="replace_selected">{t('ButtonRefreshReplaceSelected')}</option>
          <option value="keep_local">{t('ButtonRefreshKeepLocal')}</option>
        </select>
        {assetReviewKey && <span className="text-foreground-muted text-sm">{t('MessageRefreshAssetReviewedIndividually')}</span>}
      </div>
      {replaceNeedsConfirmation && (
        <div className="mt-3">
          <Checkbox label={t('LabelConfirmRefreshReplace')} value={confirmReplace} onChange={setConfirmReplace} />
        </div>
      )}
      {removalFields.length > 0 && (
        <div className="mt-3">
          <Checkbox label={t('LabelConfirmRefreshRemoval')} value={confirmRemoval} onChange={setConfirmRemoval} />
        </div>
      )}
      {proposalStale && <p className="text-warning mt-3" role="alert">{t('MessageRefreshProposalStale')}</p>}
      {error && <p className="text-error mt-3" role="alert">{error}</p>}
      {!readOnly && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Btn
            size="small"
            disabled={isSubmitting || proposalStale || selectedFields.length === 0 || invalidAssetSelection || !identityChoicesComplete || (replaceNeedsConfirmation && !confirmReplace) || (removalFields.length > 0 && !confirmRemoval)}
            loading={isSubmitting}
            onClick={submitDecision}
          >
            {action === 'fill_empty' ? t('ButtonRefreshFillEmpty') : action === 'keep_local' ? t('ButtonRefreshKeepLocal') : t('ButtonRefreshReplaceSelected')}
          </Btn>
          {proposalStale && <Btn size="small" color="bg-bg" disabled={isSubmitting} onClick={() => void reloadProposal()}>{t('ButtonRefreshReloadProposal')}</Btn>}
        </div>
      )}
    </section>
  )
}
