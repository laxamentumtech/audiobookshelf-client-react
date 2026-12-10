'use server'

import { ApiError } from '@/lib/apiErrors'
import * as api from '@/lib/api'
import type {
  RefreshCapabilities,
  RefreshDecision,
  RefreshJob,
  RefreshJobCreateRequest,
  RefreshJobCreateResponse,
  RefreshJobPage,
  RefreshJobResultsPage,
  RefreshProposal,
  RefreshProposalPage,
  RefreshSchedule,
  RefreshDecisionResponse
} from '@/types/api'

// ============================================================================
// AUDIOBOOKDB REFRESH — SERVER ACTIONS
// ============================================================================

/**
 * Generic discriminated result for refresh server actions.
 * `ok: false` carries the HTTP status so callers can distinguish a 404
 * (older server, feature unsupported) from other errors.
 */
export type RefreshActionResult<T> = { ok: true; data: T } | { ok: false; error: string; status: number; activeJobId?: string }

/**
 * Get refresh capabilities. A 404 means the server predates the feature;
 * callers treat that as "unsupported", not an error.
 */
export async function getAudiobookDBRefreshCapabilitiesAction(): Promise<RefreshActionResult<RefreshCapabilities>> {
  try {
    const data = await api.getRefreshCapabilities()
    return { ok: true, data }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, status: error.status }
    throw error
  }
}

/**
 * Create a refresh check job. The caller supplies the idempotency key.
 * The server never receives replacement metadata values.
 */
export async function createAudiobookDBRefreshJobAction(request: RefreshJobCreateRequest, idempotencyKey: string): Promise<RefreshActionResult<RefreshJobCreateResponse>> {
  try {
    const data = await api.createRefreshJob(request, idempotencyKey)
    return { ok: true, data }
  } catch (error) {
    if (error instanceof ApiError) {
      const details = error.details && typeof error.details === 'object' && !Array.isArray(error.details)
        ? error.details as Record<string, unknown>
        : undefined
      const activeJobId = typeof details?.activeJobId === 'string' ? details.activeJobId : typeof details?.jobId === 'string' ? details.jobId : undefined
      return { ok: false, error: error.message, status: error.status, ...(activeJobId ? { activeJobId } : {}) }
    }
    throw error
  }
}

/**
 * List refresh jobs, paginated.
 */
export async function getAudiobookDBRefreshJobsAction(params?: { page?: number; limit?: number }): Promise<RefreshActionResult<RefreshJobPage>> {
  try {
    const data = await api.getRefreshJobs(params)
    return { ok: true, data }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, status: error.status }
    throw error
  }
}

/**
 * Get a single refresh job.
 */
export async function getAudiobookDBRefreshJobAction(jobId: string): Promise<RefreshActionResult<RefreshJob>> {
  try {
    const data = await api.getRefreshJob(jobId)
    return { ok: true, data }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, status: error.status }
    throw error
  }
}

/**
 * Get paginated per-target results for a job.
 */
export async function getAudiobookDBRefreshJobResultsAction(jobId: string, params?: { page?: number; limit?: number }): Promise<RefreshActionResult<RefreshJobResultsPage>> {
  try {
    const data = await api.getRefreshJobResults(jobId, params)
    return { ok: true, data }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, status: error.status }
    throw error
  }
}

/**
 * Cancel a refresh job.
 */
export async function cancelAudiobookDBRefreshJobAction(jobId: string): Promise<RefreshActionResult<void>> {
  try {
    await api.cancelRefreshJob(jobId)
    return { ok: true, data: undefined }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, status: error.status }
    throw error
  }
}

/**
 * Retry unresolved work for a refresh job without bypassing cooldown.
 */
export async function retryAudiobookDBRefreshJobAction(jobId: string): Promise<RefreshActionResult<void>> {
  try {
    await api.retryRefreshJob(jobId)
    return { ok: true, data: undefined }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, status: error.status }
    throw error
  }
}

/**
 * List refresh proposals, filterable and paginated.
 */
export async function getAudiobookDBRefreshProposalsAction(params?: {
  libraryId?: string
  jobId?: string
  itemId?: string
  state?: string
  page?: number
  limit?: number
}): Promise<RefreshActionResult<RefreshProposalPage>> {
  try {
    const data = await api.getRefreshProposals(params)
    return { ok: true, data }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, status: error.status }
    throw error
  }
}

/**
 * Get a single proposal.
 */
export async function getAudiobookDBRefreshProposalAction(proposalId: string): Promise<RefreshActionResult<RefreshProposal>> {
  try {
    const data = await api.getRefreshProposal(proposalId)
    return { ok: true, data }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, status: error.status }
    throw error
  }
}

/**
 * Submit a bounded, idempotent list of decisions.
 * The server owns all replacement values; decisions carry no client-supplied metadata values.
 */
export async function submitAudiobookDBRefreshDecisionsAction(decisions: RefreshDecision[], idempotencyKey: string): Promise<RefreshActionResult<RefreshDecisionResponse>> {
  try {
    const data = await api.submitRefreshDecisions(decisions, idempotencyKey)
    return { ok: true, data }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, status: error.status }
    throw error
  }
}

/**
 * Get the refresh schedule for a library.
 */
export async function getAudiobookDBRefreshScheduleAction(libraryId: string): Promise<RefreshActionResult<RefreshSchedule>> {
  try {
    const data = await api.getRefreshSchedule(libraryId)
    return { ok: true, data }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, status: error.status }
    throw error
  }
}

/**
 * Save the refresh schedule for a library.
 */
export async function saveAudiobookDBRefreshScheduleAction(libraryId: string, schedule: Partial<Omit<RefreshSchedule, 'libraryId'>>): Promise<RefreshActionResult<RefreshSchedule>> {
  try {
    const data = await api.updateRefreshSchedule(libraryId, schedule)
    return { ok: true, data }
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, status: error.status }
    throw error
  }
}