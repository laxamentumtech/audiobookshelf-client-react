'use client'

import {
  createAudiobookDBRefreshJobAction,
  getAudiobookDBRefreshCapabilitiesAction,
  getAudiobookDBRefreshScheduleAction,
  saveAudiobookDBRefreshScheduleAction
} from '@/app/actions/audiobookdbRefreshActions'
import Checkbox from '@/components/ui/Checkbox'
import ConfirmDialog from '@/components/widgets/ConfirmDialog'
import { useUser } from '@/contexts/UserContext'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import type { RefreshCapabilities, RefreshJobCreateRequest, RefreshScope } from '@/types/api'
import { useRouter } from 'next/navigation'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AudiobookDBRefreshContext, useAudiobookDBRefresh, type AudiobookDBRefreshCapabilityState, type AudiobookDBRefreshContextValue } from './AudiobookDBRefreshState'

export { useAudiobookDBRefresh }
export type { AudiobookDBRefreshCapabilityState }


interface AudiobookDBRefreshProviderProps {
  children: ReactNode
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function buildJobPath(jobId: string, scope: RefreshScope, libraryId: string, preview: boolean): string {
  const basePath = `/audiobookdb/refresh${preview ? '/preview' : ''}`
  const query = new URLSearchParams({ jobId, libraryId, scopeKind: scope.kind })
  if (scope.kind === 'item') query.set('itemId', scope.itemId)
  return `${basePath}?${query.toString()}`
}

export function AudiobookDBRefreshProvider({ children }: AudiobookDBRefreshProviderProps) {
  const { user, userIsAdminOrUp } = useUser()
  const router = useRouter()
  const t = useTypeSafeTranslations()
  const [capabilityState, setCapabilityState] = useState<AudiobookDBRefreshCapabilityState>('loading')
  const [capabilities, setCapabilities] = useState<RefreshCapabilities | null>(null)
  const [capabilityError, setCapabilityError] = useState<string | null>(null)
  const [pendingScope, setPendingScope] = useState<{ scope: RefreshScope; libraryId: string } | null>(null)
  const [includeLinkedProfiles, setIncludeLinkedProfiles] = useState(false)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const idempotencyKeyRef = useRef<string | null>(null)
  const [previewScopes, setPreviewScopes] = useState<Map<string, RefreshScope>>(() => new Map())

  const refreshCapabilities = useCallback(async () => {
    if (!userIsAdminOrUp) {
      setCapabilities(null)
      setCapabilityError(null)
      setCapabilityState('denied')
      return
    }

    setCapabilityState('loading')
    setCapabilityError(null)
    try {
      const result = await getAudiobookDBRefreshCapabilitiesAction()
      if (!result.ok) {
        setCapabilities(null)
        if (result.status === 404) {
          setCapabilityState('unsupported')
          setCapabilityError(null)
        } else {
          setCapabilityState('error')
          setCapabilityError(result.error)
        }
        return
      }

      setCapabilities(result.data)
      setCapabilityState(result.data.enabled && result.data.mode !== 'disabled' ? 'available' : 'disabled')
      setCapabilityError(null)
    } catch (error) {
      setCapabilities(null)
      setCapabilityState('error')
      setCapabilityError(error instanceof Error ? error.message : t('MessageAudiobookDBRefreshRequestFailed'))
    }
  }, [t, userIsAdminOrUp])

  useEffect(() => {
    setPreviewScopes(new Map())
    void refreshCapabilities()
  }, [refreshCapabilities, user.id])

  useEffect(() => {
    if (typeof window !== 'undefined' && !window.location.pathname.includes('/audiobookdb/refresh/preview')) {
      setPreviewScopes(new Map())
    }
  }, [])

  const requestCheck = useCallback(
    (scope: RefreshScope, libraryId: string) => {
      if (capabilityState !== 'available' || !capabilities || !libraryId) return
      setPendingScope({ scope, libraryId })
      setIncludeLinkedProfiles(false)
      setCheckError(null)
      idempotencyKeyRef.current = createIdempotencyKey()
    },
    [capabilities, capabilityState]
  )

  const submitCheck = useCallback(
    () => {
      if (!pendingScope || !capabilities || isCreating) return
      const request: RefreshJobCreateRequest = {
        scope: pendingScope.scope,
        parts: capabilities.parts,
        includeLinkedProfiles: includeLinkedProfiles && capabilities.supportsLinkedProfiles === true
      }
      const idempotencyKey = idempotencyKeyRef.current ?? createIdempotencyKey()
      idempotencyKeyRef.current = idempotencyKey
      setIsCreating(true)
      setCheckError(null)
      void createAudiobookDBRefreshJobAction(request, idempotencyKey).then((result) => {
        if (!result.ok) {
          if (result.status === 409 && result.activeJobId) {
            const destination = buildJobPath(result.activeJobId, pendingScope.scope, pendingScope.libraryId, capabilities.mode === 'preview')
            setPendingScope(null)
            setIsCreating(false)
            idempotencyKeyRef.current = null
            router.push(destination)
            return
          }
          setCheckError(result.error)
          setIsCreating(false)
          return
        }
        const jobId = result.data.jobId
        if (capabilities.mode === 'preview') {
          setPreviewScopes((previous) => new Map(previous).set(jobId, pendingScope.scope))
        }
        const destination = buildJobPath(jobId, pendingScope.scope, pendingScope.libraryId, capabilities.mode === 'preview')
        setPendingScope(null)
        setIsCreating(false)
        idempotencyKeyRef.current = null
        router.push(destination)
      }).catch((error: unknown) => {
        setCheckError(error instanceof Error ? error.message : t('MessageAudiobookDBRefreshRequestFailed'))
        setIsCreating(false)
      })
    }, [capabilities, includeLinkedProfiles, isCreating, pendingScope, router, t]
  )

  const closeConfirmation = useCallback(() => {
    if (isCreating) return
    setPendingScope(null)
    setCheckError(null)
    idempotencyKeyRef.current = null
  }, [isCreating])

  const hasPreviewJob = useCallback((jobId: string) => previewScopes.has(jobId), [previewScopes])
  const getPreviewScope = useCallback((jobId: string) => previewScopes.get(jobId), [previewScopes])

  const isAvailable = capabilityState === 'available' && Boolean(capabilities?.enabled && capabilities.mode !== 'disabled')
  const value = useMemo<AudiobookDBRefreshContextValue>(
    () => ({
      capabilityState,
      capabilities,
      capabilityError,
      isAvailable,
      isDurable: isAvailable && capabilities?.mode === 'durable',
      isPreview: isAvailable && capabilities?.mode === 'preview',
      previewJobIds: new Set(previewScopes.keys()),
      hasPreviewJob,
      getPreviewScope,
      refreshCapabilities,
      requestCheck,
      createJob: createAudiobookDBRefreshJobAction,
      getSchedule: getAudiobookDBRefreshScheduleAction,
      saveSchedule: saveAudiobookDBRefreshScheduleAction
    }),
    [capabilities, capabilityError, capabilityState, getPreviewScope, hasPreviewJob, isAvailable, previewScopes, refreshCapabilities, requestCheck]
  )

  return (
    <AudiobookDBRefreshContext.Provider value={value}>
      {children}
      <ConfirmDialog
        isOpen={pendingScope !== null}
        title={t('HeaderAudiobookDBRefresh')}
        message={
          <div>
            <p>{t('MessageAudiobookDBRefreshConfirmation')}</p>
            {capabilities?.supportsLinkedProfiles && (
              <Checkbox
                label={t('LabelRefreshLinkedProfiles')}
                value={includeLinkedProfiles}
                onChange={setIncludeLinkedProfiles}
              />
            )}
            {checkError && <p className="text-error mt-3" role="alert">{checkError}</p>}
          </div>
        }
        yesButtonText={t('ButtonCheckAudiobookDBUpdates')}
        processing={isCreating}
        onClose={closeConfirmation}
        onConfirm={() => submitCheck()}
      />
    </AudiobookDBRefreshContext.Provider>
  )
}

export function hasTransientPreview(jobId: string, state: AudiobookDBRefreshContextValue): boolean {
  return state.hasPreviewJob(jobId)
}

export function getTransientPreviewScope(jobId: string, state: AudiobookDBRefreshContextValue): RefreshScope | undefined {
  return state.getPreviewScope(jobId)
}
