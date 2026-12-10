'use client'

import {
  cancelAudiobookDBRefreshJobAction,
  getAudiobookDBRefreshJobAction,
  getAudiobookDBRefreshJobResultsAction,
  getAudiobookDBRefreshJobsAction,
  getAudiobookDBRefreshProposalAction,
  getAudiobookDBRefreshProposalsAction,
  retryAudiobookDBRefreshJobAction
} from '@/app/actions/audiobookdbRefreshActions'
import AudiobookDBRefreshProposalReview from '@/components/widgets/AudiobookDBRefreshProposalReview'
import AudiobookDBRefreshCheckButton from '@/components/widgets/AudiobookDBRefreshCheckButton'
import Link from 'next/link'
import Btn from '@/components/ui/Btn'
import LoadingIndicator from '@/components/ui/LoadingIndicator'
import { useAudiobookDBRefresh } from '@/contexts/AudiobookDBRefreshContext'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import type { RefreshJob, RefreshJobResult, RefreshProposal, RefreshScope } from '@/types/api'
import type { TranslationKey, TypeSafeTranslations } from '@/types/translations'
import { useRouter } from 'next/navigation'
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react'

interface AudiobookDBRefreshInboxProps {
  mode: 'durable' | 'preview'
  libraries: Array<{ id: string; name: string }>
  initialFilters: {
    libraryId?: string
    jobId?: string
    itemId?: string
    state?: string
    proposalId?: string
    page: number
    scopeKind?: string
  }
}

type RefreshFilters = {
  libraryId: string
  jobId: string
  itemId: string
  state: string
  proposalId?: string
}

const pageSize = 20

const jobStatusKeys: Record<string, TranslationKey> = {
  queued: 'LabelRefreshJobQueued',
  running: 'LabelRefreshJobRunning',
  paused: 'LabelRefreshJobPaused',
  partial: 'LabelRefreshJobPartial',
  completed: 'LabelRefreshJobCompleted',
  failed: 'LabelRefreshJobFailed',
  cancelled: 'LabelRefreshJobCancelled',
  canceled: 'LabelRefreshJobCancelled'
}

const resultStatusKeys: Record<string, TranslationKey> = {
  no_changes: 'LabelRefreshNoChanges',
  unchanged: 'LabelRefreshNoChanges',
  proposed: 'LabelRefreshProposed',
  skipped: 'LabelRefreshSkipped',
  partial: 'LabelRefreshPartial',
  paused: 'LabelRefreshPaused',
  failed: 'LabelRefreshFailed',
  stale: 'LabelRefreshStale',
  conflict: 'LabelRefreshConflict',
  permission: 'LabelRefreshPermission',
  relinked: 'LabelRefreshRelinked',
  manual_editor: 'LabelRefreshManualEditor',
  'manual-editor': 'LabelRefreshManualEditor'
}

function statusText(t: TypeSafeTranslations, status: string, keys: Record<string, TranslationKey>): string {
  return t(keys[status] ?? 'LabelRefreshStatusUnknown')
}

function isActiveJob(job: RefreshJob): boolean {
  return job.status === 'queued' || job.status === 'running' || job.status === 'paused'
}

function isTerminalJob(job: RefreshJob): boolean {
  return job.status === 'completed' || job.status === 'partial' || job.status === 'failed' || job.status === 'cancelled'
}

function canRetryJob(job: RefreshJob, results: RefreshJobResult[]): boolean {
  if (job.status !== 'partial' && job.status !== 'failed' && job.status !== 'paused') return false
  return results.some((result) => ['failed', 'partial', 'paused', 'stale', 'conflict'].includes(result.status))
}

function visibleJobsForFilters(jobs: RefreshJob[], libraryId: string, itemId: string): RefreshJob[] {
  return jobs.filter((job) => {
    if (job.scope.kind === 'library') return !libraryId || job.scope.libraryId === libraryId
    if (job.scope.kind === 'item') return Boolean(itemId && job.scope.itemId === itemId)
    return false
  })
}

function resultItemId(result: RefreshJobResult): string | undefined {
  return result.itemId ?? result.libraryItemId
}

function buildFilterUrl(filters: RefreshFilters, preview: boolean): string {
  const params = new URLSearchParams()
  if (filters.libraryId) params.set('libraryId', filters.libraryId)
  if (filters.jobId) params.set('jobId', filters.jobId)
  if (filters.itemId) params.set('itemId', filters.itemId)
  if (filters.state) params.set('state', filters.state)
  const path = preview ? '/audiobookdb/refresh/preview' : '/audiobookdb/refresh'
  return path + (params.size ? '?' + params.toString() : '')
}

function proposalResultHref(proposalId: string, jobId: string, libraryId: string, preview: boolean, scope: RefreshScope): string {
  const params = new URLSearchParams({ proposalId, jobId, libraryId, scopeKind: scope.kind })
  if (scope.kind === 'item') params.set('itemId', scope.itemId)
  return (preview ? '/audiobookdb/refresh/preview?' : '/audiobookdb/refresh?') + params.toString()
}

function JobCounts({ job }: { job: RefreshJob }) {
  const t = useTypeSafeTranslations()
  const counts = job.counts ?? {}
  const entries: Array<[TranslationKey, number | undefined]> = [
    ['LabelRefreshMatched', counts.matched],
    ['LabelRefreshNoChanges', counts.unchanged],
    ['LabelRefreshProposed', counts.proposed],
    ['LabelRefreshSkipped', counts.skipped],
    ['LabelRefreshFailed', counts.failed]
  ]
  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {entries.map(([label, value]) => value === undefined ? null : (
        <div key={label} className="flex gap-1"><dt className="text-foreground-muted">{t(label)}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  )
}

function RefreshJobCoverage({
  job,
  results,
  libraryId,
  preview,
  onCancel,
  onRetry,
  busy
}: {
  job: RefreshJob
  results: RefreshJobResult[]
  libraryId: string
  preview: boolean
  onCancel: () => void
  onRetry: () => void
  busy: boolean
}) {
  const t = useTypeSafeTranslations()
  const coverage = job.coverage
  const canCancel = isActiveJob(job)
  const canRetry = canRetryJob(job, results)
  const hasManualEditorOutcome = results.some((result) => result.status === 'manual_editor' || result.status === 'manual-editor')

  return (
    <section className="border-border mb-6 border-b pb-5" aria-labelledby={`refresh-job-${job.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`refresh-job-${job.id}`} className="font-semibold">
            {t(job.operation === 'apply' ? 'HeaderRefreshApplyJob' : 'HeaderRefreshCheckCoverage')}
          </h2>
          <p className="text-foreground-muted text-sm">{t('LabelRefreshJobStatus')}: {statusText(t, job.status, jobStatusKeys)}</p>
          {job.phase && <p className="text-sm">{t('LabelRefreshJobPhase')}: {job.phase}</p>}
          {job.resumeAt && <p className="text-sm">{t('LabelRefreshResumeAt')}: <time dateTime={job.resumeAt}>{job.resumeAt}</time></p>}
          <JobCounts job={job} />
        </div>
        <div className="flex flex-wrap gap-2">
          {canCancel && <Btn size="small" color="bg-error text-error-foreground" disabled={busy} onClick={onCancel}>{t('ButtonCancel')}</Btn>}
          {canRetry && <Btn size="small" disabled={busy} loading={busy} onClick={onRetry}>{t('ButtonRetry')}</Btn>}
        </div>
      </div>
      {coverage && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label={t('HeaderRefreshCoverageStates')}>
          {coverage.noChanges && <li>{t('LabelRefreshNoChanges')}</li>}
          {coverage.partial && <li>{t('LabelRefreshPartial')}</li>}
          {coverage.paused && <li>{t('LabelRefreshPaused')}</li>}
          {coverage.failed && <li>{t('LabelRefreshFailed')}</li>}
          {coverage.proposed !== undefined && <li>{t('LabelRefreshProposed')}: {coverage.proposed}</li>}
        </ul>
      )}
      {hasManualEditorOutcome && (
        <div className="mt-4 space-y-2">
          {results.filter((result) => result.status === 'manual_editor' || result.status === 'manual-editor').map((result) => {
            const itemId = resultItemId(result)
            return itemId ? (
              <p key={itemId} role="status">
                {t('MessageRefreshManualEditorOutcome')}{' '}
                {libraryId && (
                  <Link className="link-underline" href={`/library/${encodeURIComponent(libraryId)}/item/${encodeURIComponent(itemId)}?refreshReview=chapters`}>
                    {t('ButtonRefreshOpenChapterEditor')}
                  </Link>
                )}
              </p>
            ) : <p key={result.status} role="status">{t('MessageRefreshManualEditorOutcome')}</p>
          })}
        </div>
      )}
      {results.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-2 font-medium">{t('HeaderRefreshJobResults')}</h3>
          <ul className="divide-border divide-y">
            {results.map((result, index) => {
              const itemId = resultItemId(result)
              const key = itemId ?? `${result.status}-${index}`
              return (
                <li key={key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>{itemId ? t('LabelRefreshItemId', { id: itemId }) : t('LabelRefreshTarget')}</span>
                  <span>{statusText(t, result.status, resultStatusKeys)}</span>
                  {result.proposalId && (
                    <Link className="link-underline" href={proposalResultHref(result.proposalId, job.id, libraryId, preview, job.scope)}>
                      {t('ButtonRefreshReviewProposal')}
                    </Link>
                  )}
                  {result.error && <span className="text-error">{result.error}</span>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}

export default function AudiobookDBRefreshInbox({ mode, libraries, initialFilters }: AudiobookDBRefreshInboxProps) {
  const t = useTypeSafeTranslations()
  const router = useRouter()
  const refresh = useAudiobookDBRefresh()
  const [filters, setFilters] = useState<RefreshFilters>({
    libraryId: initialFilters.libraryId ?? '',
    jobId: initialFilters.jobId ?? '',
    itemId: initialFilters.itemId ?? '',
    state: initialFilters.state ?? '',
    proposalId: initialFilters.proposalId ?? ''
  })
  const [jobsPage, setJobsPage] = useState(initialFilters.page)
  const [proposalsPage, setProposalsPage] = useState(initialFilters.page)
  const [resultsPage, setResultsPage] = useState(1)
  const [jobPageData, setJobPageData] = useState<{ jobs: RefreshJob[]; total?: number } | null>(null)
  const [proposalPageData, setProposalPageData] = useState<{ proposals: RefreshProposal[]; total?: number } | null>(null)
  const [focusedJob, setFocusedJob] = useState<RefreshJob | null>(null)
  const [jobResults, setJobResults] = useState<RefreshJobResult[]>([])
  const [previewProposals, setPreviewProposals] = useState<RefreshProposal[]>([])
  const [selectedProposal, setSelectedProposal] = useState<RefreshProposal | null>(null)
  const [proposalLoading, setProposalLoading] = useState(false)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [previewExpired, setPreviewExpired] = useState(false)
  const [reloadVersion, setReloadVersion] = useState(0)

  const currentJobId = filters.jobId
  const activePreviewSession = mode === 'preview' && currentJobId && refresh.hasPreviewJob(currentJobId)
  const visibleJobs = useMemo(
    () => visibleJobsForFilters(jobPageData?.jobs ?? [], filters.libraryId, filters.itemId),
    [filters.itemId, filters.libraryId, jobPageData?.jobs]
  )
  const proposals = mode === 'preview' ? previewProposals : proposalPageData?.proposals ?? []
  const activeLibraryName = libraries.find((library) => library.id === filters.libraryId)?.name

  useEffect(() => {
    setFilters({
      libraryId: initialFilters.libraryId ?? '',
      jobId: initialFilters.jobId ?? '',
      itemId: initialFilters.itemId ?? '',
      state: initialFilters.state ?? '',
    proposalId: initialFilters.proposalId ?? ''
    })
    setJobsPage(initialFilters.page)
    setProposalsPage(initialFilters.page)
    setResultsPage(1)
  }, [initialFilters.itemId, initialFilters.jobId, initialFilters.libraryId, initialFilters.page, initialFilters.proposalId, initialFilters.state])

  const loadDurableData = useCallback(async () => {
    if (!refresh.isDurable || mode !== 'durable') return
    setLoading(true)
    setError(null)
    const proposalParams = {
      ...(filters.libraryId ? { libraryId: filters.libraryId } : {}),
      ...(filters.jobId ? { jobId: filters.jobId } : {}),
      ...(filters.itemId ? { itemId: filters.itemId } : {}),
      ...(filters.state ? { state: filters.state } : {}),
      page: proposalsPage,
      limit: pageSize
    }
    const [jobsResult, proposalsResult] = await Promise.all([
      getAudiobookDBRefreshJobsAction({ page: jobsPage, limit: pageSize }),
      getAudiobookDBRefreshProposalsAction(proposalParams)
    ])
    if (!jobsResult.ok) setError(jobsResult.error)
    else setJobPageData(jobsResult.data)
    if (!proposalsResult.ok) setError(proposalsResult.error)
    else setProposalPageData(proposalsResult.data)
    setLoading(false)
  }, [filters.jobId, filters.itemId, filters.libraryId, filters.state, jobsPage, mode, proposalsPage, refresh.isDurable])

  const loadFocusedJob = useCallback(async () => {
    if (!currentJobId) {
      setFocusedJob(null)
      setJobResults([])
      return
    }
    if (mode === 'preview' && !refresh.hasPreviewJob(currentJobId)) {
      setPreviewExpired(true)
      setFocusedJob(null)
      setJobResults([])
      setPreviewProposals([])
      return
    }
    setPreviewExpired(false)
    const [jobResult, resultsResult] = await Promise.all([
      getAudiobookDBRefreshJobAction(currentJobId),
      getAudiobookDBRefreshJobResultsAction(currentJobId, { page: resultsPage, limit: pageSize })
    ])
    if (!jobResult.ok) {
      setError(jobResult.status === 404 ? t('MessageRefreshJobExpired') : jobResult.error)
      setFocusedJob(null)
      return
    }
    if (!resultsResult.ok) {
      setError(resultsResult.error)
      setFocusedJob(jobResult.data)
      return
    }
    setFocusedJob(jobResult.data)
    setJobResults(resultsResult.data.results)
    if (mode === 'preview') {
      const proposalIds = resultsResult.data.results.map((result) => result.proposalId).filter((id): id is string => Boolean(id))
      const proposalsForJob = await Promise.all(proposalIds.map((id) => getAudiobookDBRefreshProposalAction(id)))
      setPreviewProposals(proposalsForJob.flatMap((result) => result.ok ? [result.data] : []))
    }
  }, [currentJobId, mode, refresh, resultsPage, t])

  useEffect(() => {
    if (refresh.capabilityState !== 'available') return
    if (mode === 'durable' && refresh.isDurable) void loadDurableData()
    if (mode === 'preview' && refresh.isPreview && currentJobId) void loadFocusedJob()
  }, [currentJobId, loadDurableData, loadFocusedJob, mode, refresh.capabilityState, refresh.isDurable, refresh.isPreview, reloadVersion])

  const focusedJobId = focusedJob?.id
  const focusedJobIsActive = focusedJob ? isActiveJob(focusedJob) : false

  useEffect(() => {
    if (!focusedJobId || !focusedJobIsActive) return
    let pending = false
    const poll = () => {
      if (pending || document.visibilityState === 'hidden') return
      pending = true
      void Promise.all([
        getAudiobookDBRefreshJobAction(focusedJobId),
        getAudiobookDBRefreshJobResultsAction(focusedJobId, { page: resultsPage, limit: pageSize })
      ]).then(([jobResult, resultsResult]) => {
        if (jobResult.ok) {
          setFocusedJob(jobResult.data)
          if (resultsResult.ok) setJobResults(resultsResult.data.results)
          if (isTerminalJob(jobResult.data)) setReloadVersion((version) => version + 1)
        }
      }).finally(() => {
        pending = false
      })
    }
    const interval = window.setInterval(poll, 3000)
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') poll()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [focusedJobId, focusedJobIsActive, resultsPage])

  const applyFilters = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setJobsPage(1)
    setProposalsPage(1)
    setResultsPage(1)
    setSelectedProposal(null)
    setError(null)
    router.replace(buildFilterUrl(filters, mode === 'preview'))
  }, [filters, mode, router])

  const openProposal = useCallback(async (proposalId: string) => {
    setProposalLoading(true)
    setError(null)
    const result = await getAudiobookDBRefreshProposalAction(proposalId)
    if (!result.ok) setError(result.error)
    else setSelectedProposal(result.data)
    setProposalLoading(false)
  }, [])

  useEffect(() => {
    if (mode === 'durable' && initialFilters.proposalId) void openProposal(initialFilters.proposalId)
  }, [initialFilters.proposalId, mode, openProposal])

  const handleCancel = useCallback(async () => {
    if (!focusedJob) return
    setBusy(true)
    const result = await cancelAudiobookDBRefreshJobAction(focusedJob.id)
    setBusy(false)
    if (!result.ok) setError(result.error)
    else setReloadVersion((version) => version + 1)
  }, [focusedJob])

  const handleRetry = useCallback(async () => {
    if (!focusedJob) return
    setBusy(true)
    const result = await retryAudiobookDBRefreshJobAction(focusedJob.id)
    setBusy(false)
    if (!result.ok) setError(result.error)
    else setReloadVersion((version) => version + 1)
  }, [focusedJob])

  const noMoreJobs = jobPageData?.total !== undefined ? jobsPage * pageSize >= jobPageData.total : (jobPageData?.jobs.length ?? 0) < pageSize
  const noMoreProposals = proposalPageData?.total !== undefined ? proposalsPage * pageSize >= proposalPageData.total : (proposalPageData?.proposals.length ?? 0) < pageSize
  const noMoreResults = jobResults.length < pageSize
  const staleProposals = proposals.some((proposal) => proposal.stale || proposal.conflict)

  if (refresh.capabilityState === 'loading') return <div className="flex min-h-60 items-center justify-center"><LoadingIndicator variant="inline" /></div>

  if (refresh.capabilityState === 'unsupported' || refresh.capabilityState === 'denied') {
    return <main className="mx-auto w-full max-w-5xl px-4 py-6"><h1 className="text-xl font-semibold">{t('HeaderAudiobookDBRefresh')}</h1></main>
  }

  if (refresh.capabilityState === 'error') {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        <h1 className="text-xl font-semibold">{t('HeaderAudiobookDBRefresh')}</h1>
        <p className="text-error mt-3" role="alert">{refresh.capabilityError || t('MessageAudiobookDBRefreshRequestFailed')}</p>
        <Btn size="small" className="mt-3" onClick={() => void refresh.refreshCapabilities()}>{t('ButtonRetry')}</Btn>
      </main>
    )
  }

  if (refresh.capabilityState === 'disabled' || !refresh.capabilities) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        <h1 className="text-xl font-semibold">{t('HeaderAudiobookDBRefresh')}</h1>
        <p className="mt-3" role="status">{refresh.capabilities?.blockingReason || t('MessageAudiobookDBRefreshDisabled')}</p>
      </main>
    )
  }

  if ((mode === 'durable' && !refresh.isDurable) || (mode === 'preview' && !refresh.isPreview)) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        <h1 className="text-xl font-semibold">{t('HeaderAudiobookDBRefresh')}</h1>
        <p className="mt-3" role="status">{refresh.capabilities.blockingReason || t('MessageRefreshModeUnavailable')}</p>
      </main>
    )
  }

  if (mode === 'preview' && (!currentJobId || previewExpired || !activePreviewSession)) {
    const canRepeatLibraryCheck = initialFilters.scopeKind === 'library' && Boolean(filters.libraryId)
    const canRepeatItemCheck = initialFilters.scopeKind === 'item' && Boolean(initialFilters.itemId && filters.libraryId)
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        <h1 className="text-xl font-semibold">{t('HeaderAudiobookDBRefreshPreview')}</h1>
        <p className="mt-3" role="status">{t('MessageRefreshPreviewExpired')}</p>
        {canRepeatLibraryCheck && <AudiobookDBRefreshCheckButton scope={{ kind: 'library', libraryId: filters.libraryId }} libraryId={filters.libraryId} />}
        {canRepeatItemCheck && <AudiobookDBRefreshCheckButton scope={{ kind: 'item', itemId: initialFilters.itemId! }} libraryId={filters.libraryId} />}
        {initialFilters.scopeKind === 'selection' && filters.libraryId && (
          <a className="link-underline mt-3 inline-block" href={`/library/${encodeURIComponent(filters.libraryId)}/items`}>{t('MessageRefreshSelectItemsForNewPreview')}</a>
        )}
      </main>
    )
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-6">
        <h1 className="text-xl font-semibold md:text-2xl">{mode === 'preview' ? t('HeaderAudiobookDBRefreshPreview') : t('HeaderAudiobookDBRefreshInbox')}</h1>
        <p className="text-foreground-muted mt-2 max-w-3xl">{t('MessageAudiobookDBRefreshReportOnly')}</p>
        {refresh.capabilities.blockingReason && <p className="text-warning mt-2" role="status">{refresh.capabilities.blockingReason}</p>}
      </header>

      {error && <p className="text-error mb-4" role="alert">{error}</p>}
      {loading && <div className="mb-4"><LoadingIndicator variant="inline" /></div>}

      {mode === 'durable' && (
        <form className="border-border mb-6 grid grid-cols-1 gap-3 border-b pb-5 sm:grid-cols-2 lg:grid-cols-4" onSubmit={applyFilters}>
          <label className="text-sm">
            {t('LabelRefreshFilterLibrary')}
            <select className="bg-bg border-border mt-1 block w-full rounded-md border px-3 py-2" value={filters.libraryId} onChange={(event) => setFilters((current) => ({ ...current, libraryId: event.target.value }))}>
              <option value="">{t('LabelAll')}</option>
              {libraries.map((library) => <option key={library.id} value={library.id}>{library.name}</option>)}
            </select>
          </label>
          <label className="text-sm">
            {t('LabelRefreshFilterJob')}
            <select className="bg-bg border-border mt-1 block w-full rounded-md border px-3 py-2" value={filters.jobId} onChange={(event) => setFilters((current) => ({ ...current, jobId: event.target.value }))}>
              <option value="">{t('LabelAll')}</option>
              {visibleJobs.map((job) => <option key={job.id} value={job.id}>{job.id} · {statusText(t, job.status, jobStatusKeys)}</option>)}
              {focusedJob && !visibleJobs.some((job) => job.id === focusedJob.id) && <option value={focusedJob.id}>{focusedJob.id}</option>}
            </select>
          </label>
          <label className="text-sm">
            {t('LabelRefreshFilterItem')}
            <input className="bg-bg border-border mt-1 block w-full rounded-md border px-3 py-2" value={filters.itemId} onChange={(event) => setFilters((current) => ({ ...current, itemId: event.target.value }))} />
          </label>
          <label className="text-sm">
            {t('LabelRefreshFilterState')}
            <select className="bg-bg border-border mt-1 block w-full rounded-md border px-3 py-2" value={filters.state} onChange={(event) => setFilters((current) => ({ ...current, state: event.target.value }))}>
              <option value="">{t('LabelAll')}</option>
              <option value="pending">{t('LabelRefreshPending')}</option>
              <option value="stale">{t('LabelRefreshStale')}</option>
              <option value="conflict">{t('LabelRefreshConflict')}</option>
              <option value="expired">{t('LabelRefreshExpired')}</option>
              <option value="superseded">{t('LabelRefreshSuperseded')}</option>
            </select>
          </label>
          <div className="sm:col-span-2 lg:col-span-4">
            {activeLibraryName && <p className="text-foreground-muted mb-2 text-sm">{t('LabelRefreshCurrentLibrary')}: {activeLibraryName}</p>}
            <Btn size="small" type="submit">{t('ButtonFilter')}</Btn>
          </div>
        </form>
      )}

      {mode === 'durable' && jobPageData && (
        <section className="mb-6" aria-labelledby="refresh-recent-jobs">
          <h2 id="refresh-recent-jobs" className="mb-3 font-semibold">{t('HeaderRefreshCoverage')}</h2>
          {visibleJobs.length === 0 ? <p className="text-foreground-muted">{t('MessageRefreshNoCoverage')}</p> : (
            <ul className="divide-border divide-y">
              {visibleJobs.map((job) => (
                <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">{job.id}</p>
                    <p className="text-foreground-muted text-sm">{statusText(t, job.status, jobStatusKeys)}{job.phase ? ` · ${job.phase}` : ''}</p>
                    <JobCounts job={job} />
                  </div>
                  <Btn size="small" color="bg-bg" onClick={() => {
                    const query = new URLSearchParams({ jobId: job.id })
                    if (filters.libraryId) query.set('libraryId', filters.libraryId)
                    router.push(`/audiobookdb/refresh?${query.toString()}`)
                  }}>{t('ButtonViewResults')}</Btn>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex gap-2">
            <Btn size="small" color="bg-bg" disabled={jobsPage <= 1 || loading} onClick={() => setJobsPage((page) => Math.max(1, page - 1))}>{t('ButtonPrevious')}</Btn>
            <Btn size="small" color="bg-bg" disabled={noMoreJobs || loading} onClick={() => setJobsPage((page) => page + 1)}>{t('ButtonNext')}</Btn>
          </div>
        </section>
      )}

      {focusedJob && (
        <RefreshJobCoverage
          job={focusedJob}
          results={jobResults}
          libraryId={filters.libraryId}
          preview={mode === 'preview'}
          busy={busy}
          onCancel={() => void handleCancel()}
          onRetry={() => void handleRetry()}
        />
      )}

      {focusedJob && jobResults.length >= pageSize && (
        <div className="mb-6 flex gap-2">
          <Btn size="small" color="bg-bg" disabled={resultsPage <= 1} onClick={() => setResultsPage((page) => Math.max(1, page - 1))}>{t('ButtonPrevious')}</Btn>
          <Btn size="small" color="bg-bg" disabled={noMoreResults} onClick={() => setResultsPage((page) => page + 1)}>{t('ButtonNext')}</Btn>
        </div>
      )}

      {mode === 'durable' && (
        <section aria-labelledby="refresh-proposal-list">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 id="refresh-proposal-list" className="font-semibold">{t('HeaderRefreshProposals')}</h2>
            {staleProposals && <p role="status" className="text-warning">{t('MessageRefreshStaleProposalsPresent')}</p>}
          </div>
          {proposalPageData && proposals.length === 0 ? <p className="text-foreground-muted">{t('MessageRefreshNoProposals')}</p> : (
            <ul className="divide-border divide-y">
              {proposals.map((proposal) => {
                const target = proposal.target.kind === 'item' ? proposal.target.itemId : proposal.target.kind === 'author' ? proposal.target.authorId : proposal.target.seriesId
                const label = proposal.target.kind === 'item' ? t('LabelRefreshGroupMetadata') : proposal.target.kind === 'author' ? t('LabelRefreshGroupAuthor') : t('LabelRefreshGroupSeries')
                return (
                  <li key={proposal.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">{label}: {target}</p>
                        {proposal.provenance && <p className="text-foreground-muted text-sm">{t(`LabelRefreshProvenance${proposal.provenance === 'provider_change' ? 'ProviderChange' : proposal.provenance === 'first_comparison' ? 'FirstComparison' : 'LocalEdit'}` as never)}</p>}
                        {(proposal.stale || proposal.conflict) && <p className="text-warning text-sm">{proposal.stale ? t('MessageRefreshProposalStale') : t('MessageRefreshBindingConflict')}</p>}
                        {proposal.affectedBookCount !== undefined && <p className="text-foreground-muted text-sm">{t('MessageRefreshAffectedBookCount', { count: proposal.affectedBookCount })}</p>}
                      </div>
                      <Btn size="small" color="bg-bg" aria-expanded={selectedProposal?.id === proposal.id} onClick={() => void openProposal(proposal.id)}>{t('ButtonRefreshReviewProposal')}</Btn>
                    </div>
                    {selectedProposal?.id === proposal.id && (
                      <AudiobookDBRefreshProposalReview proposal={selectedProposal} libraryId={proposal.libraryId ?? filters.libraryId} onProposalReload={setSelectedProposal} />
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          {proposalLoading && <div className="mt-3"><LoadingIndicator variant="inline" /></div>}
          <div className="mt-3 flex gap-2">
            <Btn size="small" color="bg-bg" disabled={proposalsPage <= 1 || loading} onClick={() => setProposalsPage((page) => Math.max(1, page - 1))}>{t('ButtonPrevious')}</Btn>
            <Btn size="small" color="bg-bg" disabled={noMoreProposals || loading} onClick={() => setProposalsPage((page) => page + 1)}>{t('ButtonNext')}</Btn>
          </div>
        </section>
      )}

      {mode === 'preview' && focusedJob && previewProposals.length > 0 && (
        <section aria-labelledby="refresh-preview-proposals">
          <h2 id="refresh-preview-proposals" className="mb-3 font-semibold">{t('HeaderRefreshPreviewProposals')}</h2>
          {previewProposals.map((proposal) => (
            <details key={proposal.id} open={proposal.id === filters.proposalId} className="border-border border-b py-3">
              <summary className="cursor-pointer font-medium">{proposal.id}</summary>
              <AudiobookDBRefreshProposalReview proposal={proposal} libraryId={filters.libraryId} readOnly />
            </details>
          ))}
        </section>
      )}

      {mode === 'preview' && focusedJob && previewProposals.length === 0 && isTerminalJob(focusedJob) && (
        <p className="text-foreground-muted" role="status">{t('MessageRefreshPreviewNoProposals')}</p>
      )}
    </main>
  )
}
