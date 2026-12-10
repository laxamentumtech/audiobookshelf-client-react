'use client'

import { createContext, useContext } from 'react'
import type { RefreshCapabilities, RefreshJobCreateRequest, RefreshJobCreateResponse, RefreshSchedule, RefreshScope } from '@/types/api'

export type AudiobookDBRefreshCapabilityState = 'loading' | 'available' | 'disabled' | 'unsupported' | 'error' | 'denied'

export type AudiobookDBRefreshActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number; activeJobId?: string }

export interface AudiobookDBRefreshContextValue {
  capabilityState: AudiobookDBRefreshCapabilityState
  capabilities: RefreshCapabilities | null
  capabilityError: string | null
  isAvailable: boolean
  isDurable: boolean
  isPreview: boolean
  previewJobIds: ReadonlySet<string>
  hasPreviewJob: (jobId: string) => boolean
  getPreviewScope: (jobId: string) => RefreshScope | undefined
  refreshCapabilities: () => Promise<void>
  requestCheck: (scope: RefreshScope, libraryId: string) => void
  createJob: (request: RefreshJobCreateRequest, idempotencyKey: string) => Promise<AudiobookDBRefreshActionResult<RefreshJobCreateResponse>>
  getSchedule: (libraryId: string) => Promise<AudiobookDBRefreshActionResult<RefreshSchedule>>
  saveSchedule: (libraryId: string, schedule: Partial<Omit<RefreshSchedule, 'libraryId'>>) => Promise<AudiobookDBRefreshActionResult<RefreshSchedule>>
}

const unavailableResult = { ok: false as const, error: 'AudiobookDB refresh is unavailable.', status: 404 }

const disabledAudiobookDBRefreshContext: AudiobookDBRefreshContextValue = {
  capabilityState: 'disabled',
  capabilities: null,
  capabilityError: null,
  isAvailable: false,
  isDurable: false,
  isPreview: false,
  previewJobIds: new Set<string>(),
  hasPreviewJob: () => false,
  getPreviewScope: () => undefined,
  refreshCapabilities: async () => undefined,
  requestCheck: () => undefined,
  createJob: async () => unavailableResult,
  getSchedule: async () => unavailableResult,
  saveSchedule: async () => unavailableResult
}

export const AudiobookDBRefreshContext = createContext<AudiobookDBRefreshContextValue>(disabledAudiobookDBRefreshContext)

export function useAudiobookDBRefresh(): AudiobookDBRefreshContextValue {
  return useContext(AudiobookDBRefreshContext)
}
