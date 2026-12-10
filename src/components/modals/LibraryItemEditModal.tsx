'use client'

import { quickMatchBookAction } from '@/app/actions/matchActions'
import Btn from '@/components/ui/Btn'
import { updateLibraryItemMediaAction, getExpandedLibraryItemAction } from '@/app/actions/mediaActions'
import LibraryItemModal, { useLibraryItemModal, type LibraryItemModalItemSource, type UnsavedChangesLeaveHandle } from '@/components/modals/LibraryItemModal'
import ModalFooter from '@/components/modals/ModalFooter'
import LoadingIndicator from '@/components/ui/LoadingIndicator'
import AudiobookDBAttribution from '@/components/widgets/AudiobookDBAttribution'
import AudiobookDBRefreshCheckButton from '@/components/widgets/AudiobookDBRefreshCheckButton'
import BookDetailsEdit, { BookDetailsEditRef, BookUpdatePayload } from '@/components/widgets/BookDetailsEdit'
import ConfirmDialog from '@/components/widgets/ConfirmDialog'
import PodcastDetailsEdit, { PodcastDetailsEditRef, PodcastUpdatePayload } from '@/components/widgets/PodcastDetailsEdit'
import { useLibrary } from '@/contexts/LibraryContext'
import { useGlobalToast } from '@/contexts/ToastContext'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import type { BookMedia, BookMetadata, PodcastMedia, PodcastMetadata } from '@/types/api'
import { BookLibraryItem, PodcastLibraryItem } from '@/types/api'
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type Ref,
  type TransitionStartFunction
} from 'react'

function createPlaceholderBookLibraryItem(id: string, libraryId: string): BookLibraryItem {
  const metadata: BookMetadata = {
    authors: [],
    narrators: [],
    series: [],
    genres: [],
    explicit: false,
    abridged: false
  }
  const media: BookMedia = { metadata, tags: [] }
  return {
    id,
    ino: '',
    libraryId,
    path: '',
    relPath: '',
    isFile: false,
    mtimeMs: 0,
    ctimeMs: 0,
    birthtimeMs: 0,
    addedAt: 0,
    updatedAt: 0,
    isMissing: false,
    isInvalid: false,
    mediaType: 'book',
    media
  }
}

function createPlaceholderPodcastLibraryItem(id: string, libraryId: string): PodcastLibraryItem {
  const metadata: PodcastMetadata = {
    genres: [],
    explicit: false,
    type: 'episodic'
  }
  const media: PodcastMedia = { metadata, tags: [] }
  return {
    id,
    ino: '',
    libraryId,
    path: '',
    relPath: '',
    isFile: false,
    mtimeMs: 0,
    ctimeMs: 0,
    birthtimeMs: 0,
    addedAt: 0,
    updatedAt: 0,
    isMissing: false,
    isInvalid: false,
    mediaType: 'podcast',
    media
  }
}

export type LibraryItemEditModalProps = {
  isOpen: boolean
  onClose: () => void
} & LibraryItemModalItemSource

export type LibraryItemEditModalContentProps = {
  isOpen: boolean
  startSaveTransition: TransitionStartFunction
  isSavePending: boolean
  onClose: () => void
  /** When true (navCtx), body height stays fixed so prev/next does not resize the panel. */
  stableBodyHeight: boolean
  /** When true, fill a parent with a fixed height (e.g. SectionedModalBody). */
  fillParent?: boolean
  /** Lets the parent intercept leave (section change, hub back, close) while details are dirty. */
  closeRequestRef?: Ref<UnsavedChangesLeaveHandle | null>
}

export function LibraryItemEditModalContent({
  isOpen,
  startSaveTransition,
  isSavePending,
  onClose,
  stableBodyHeight,
  fillParent = false,
  closeRequestRef
}: LibraryItemEditModalContentProps) {
  const { resolvedItem, fetchPending, pendingEntityId } = useLibraryItemModal()
  const [audiobookDBReleaseId, setAudiobookDBReleaseId] = useState<string | null>(null)

  useEffect(() => {
    if (!resolvedItem || resolvedItem.mediaType !== 'book') {
      setAudiobookDBReleaseId(null)
      return
    }
    let cancelled = false
    getExpandedLibraryItemAction(resolvedItem.id)
      .then((item) => {
        if (cancelled) return
        const media = item.media
        setAudiobookDBReleaseId('audiobookdbReleaseId' in media ? media.audiobookdbReleaseId || null : null)
      })
      .catch(() => {
        if (!cancelled) setAudiobookDBReleaseId(null)
      })
    return () => {
      cancelled = true
    }
  }, [resolvedItem?.id, resolvedItem?.mediaType, resolvedItem?.updatedAt])
  const t = useTypeSafeTranslations()
  const { showToast } = useGlobalToast()
  const { filterData, library } = useLibrary()
  const [quickMatching, startQuickMatch] = useTransition()
  const [quickMatchError, setQuickMatchError] = useState('')
  const [hasChanges, setHasChanges] = useState(false)
  const saveAndCloseRef = useRef(false)
  const [showCloseConfirm, setShowCloseConfirm] = useState(false)
  const pendingLeaveRef = useRef<(() => void) | null>(null)

  const bookDetailsRef = useRef<BookDetailsEditRef>(null)
  const podcastDetailsRef = useRef<PodcastDetailsEditRef>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const [footerShadow, setFooterShadow] = useState(false)

  const resolvedItemId = resolvedItem?.id

  useEffect(() => {
    if (!isOpen) {
      setHasChanges(false)
      saveAndCloseRef.current = false
    }
  }, [isOpen])

  useEffect(() => {
    if (!resolvedItemId) return
    setHasChanges(false)
    saveAndCloseRef.current = false
  }, [resolvedItemId])

  useEffect(() => {
    setHasChanges(false)
    saveAndCloseRef.current = false
  }, [pendingEntityId])

  const updateFooterShadow = useCallback(() => {
    const container = scrollContainerRef.current
    if (!container) return

    const isScrollable = container.scrollHeight > container.clientHeight
    const isAtBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 1
    setFooterShadow(isScrollable && !isAtBottom)
  }, [])

  useEffect(() => {
    if (!isOpen) return

    const container = scrollContainerRef.current
    if (!container) return

    updateFooterShadow()
    container.addEventListener('scroll', updateFooterShadow)
    const resizeObserver = new ResizeObserver(updateFooterShadow)
    resizeObserver.observe(container)

    return () => {
      container.removeEventListener('scroll', updateFooterShadow)
      resizeObserver.disconnect()
    }
  }, [isOpen, updateFooterShadow])

  useLayoutEffect(() => {
    if (!isOpen) return
    updateFooterShadow()
  }, [isOpen, resolvedItemId, pendingEntityId, fetchPending, library.mediaType, updateFooterShadow])

  const availableAuthors = (filterData?.authors || []).map((a) => ({ value: a.id, content: a.name }))
  const availableNarrators = (filterData?.narrators || []).map((n) => ({ value: n, content: n }))
  const availableGenres = (filterData?.genres || []).map((g) => ({ value: g, content: g }))
  const availableTags = (filterData?.tags || []).map((tag) => ({ value: tag, content: tag }))
  const availableSeries = (filterData?.series || []).map((s) => ({ value: s.id, content: s.name }))

  const handleChange = useCallback((_details: { libraryItemId: string; hasChanges: boolean }) => {
    setHasChanges(_details.hasChanges)
  }, [])

  const handleSubmit = useCallback(
    (details: { updatePayload: BookUpdatePayload | PodcastUpdatePayload; hasChanges: boolean }) => {
      const itemId = resolvedItem?.id
      if (!itemId) return

      if (!details.hasChanges) {
        if (pendingLeaveRef.current) {
          const onAllow = pendingLeaveRef.current
          pendingLeaveRef.current = null
          setShowCloseConfirm(false)
          onAllow()
        } else if (saveAndCloseRef.current) {
          onClose()
        }
        return
      }

      startSaveTransition(async () => {
        try {
          await updateLibraryItemMediaAction(itemId, {
            metadata: details.updatePayload.metadata,
            tags: details.updatePayload.tags
          })
          showToast(t('ToastItemUpdateSuccess'), { type: 'success' })
          setHasChanges(false)
          if (pendingLeaveRef.current) {
            const onAllow = pendingLeaveRef.current
            pendingLeaveRef.current = null
            setShowCloseConfirm(false)
            onAllow()
          } else if (saveAndCloseRef.current) {
            onClose()
          }
        } catch (error) {
          console.error('Failed to update library item:', error)
          showToast(t('ToastFailedToUpdate'), { type: 'error' })
        }
      })
    },
    [onClose, resolvedItem?.id, showToast, startSaveTransition, t]
  )

  const handleSave = useCallback(
    (close: boolean = false) => {
      saveAndCloseRef.current = close
      if (!resolvedItem) return
      if (resolvedItem.mediaType === 'podcast') {
        podcastDetailsRef.current?.submit()
      } else {
        bookDetailsRef.current?.submit()
      }
    },
    [resolvedItem]
  )

  const requestLeave = useCallback(
    (onAllow: () => void) => {
      if (!hasChanges) {
        onAllow()
        return
      }
      pendingLeaveRef.current = onAllow
      setShowCloseConfirm(true)
    },
    [hasChanges]
  )

  const handleCancelLeave = useCallback(() => {
    pendingLeaveRef.current = null
    setShowCloseConfirm(false)
  }, [])

  const handleDiscardAndLeave = useCallback(() => {
    const onAllow = pendingLeaveRef.current
    pendingLeaveRef.current = null
    setShowCloseConfirm(false)
    onAllow?.()
  }, [])

  const handleSaveAndLeave = useCallback(() => {
    handleSave(false)
  }, [handleSave])

  useImperativeHandle(closeRequestRef, () => ({ requestLeave }), [requestLeave])

  const isPodcast = resolvedItem?.mediaType === 'podcast'
  const saveDisabled = !hasChanges || isSavePending || quickMatching || !resolvedItem || fetchPending

  const libraryId = library.id
  const showPlaceholderShell = fetchPending && !resolvedItem && pendingEntityId !== null
  const placeholderItem = useMemo(() => {
    if (!showPlaceholderShell || pendingEntityId === null) return null
    return library.mediaType === 'podcast'
      ? createPlaceholderPodcastLibraryItem(pendingEntityId, libraryId)
      : createPlaceholderBookLibraryItem(pendingEntityId, libraryId)
  }, [library.mediaType, libraryId, pendingEntityId, showPlaceholderShell])

  const fetchLoadingOverlay = (
    <div className="bg-bg/50 absolute inset-0 z-10 flex items-center justify-center">
      <LoadingIndicator variant="inline" />
    </div>
  )

  const formInner =
    resolvedItem && isPodcast ? (
      <PodcastDetailsEdit
        key={resolvedItem.id}
        ref={podcastDetailsRef}
        libraryItem={resolvedItem as PodcastLibraryItem}
        availableGenres={availableGenres}
        availableTags={availableTags}
        onChange={handleChange}
        onSubmit={handleSubmit}
      />
    ) : resolvedItem ? (
      <BookDetailsEdit
        key={resolvedItem.id}
        ref={bookDetailsRef}
        libraryItem={resolvedItem as BookLibraryItem}
        availableAuthors={availableAuthors}
        availableNarrators={availableNarrators}
        availableGenres={availableGenres}
        availableTags={availableTags}
        availableSeries={availableSeries}
        onChange={handleChange}
        onSubmit={handleSubmit}
      />
    ) : showPlaceholderShell && placeholderItem ? (
      library.mediaType === 'podcast' ? (
        <div className="relative">
          <PodcastDetailsEdit
            key={`placeholder-podcast-${pendingEntityId}`}
            ref={podcastDetailsRef}
            libraryItem={placeholderItem as PodcastLibraryItem}
            availableGenres={availableGenres}
            availableTags={availableTags}
            onChange={handleChange}
            onSubmit={handleSubmit}
          />
          {fetchLoadingOverlay}
        </div>
      ) : (
        <div className="relative">
          <BookDetailsEdit
            key={`placeholder-book-${pendingEntityId}`}
            ref={bookDetailsRef}
            libraryItem={placeholderItem as BookLibraryItem}
            availableAuthors={availableAuthors}
            availableNarrators={availableNarrators}
            availableGenres={availableGenres}
            availableTags={availableTags}
            availableSeries={availableSeries}
            onChange={handleChange}
            onSubmit={handleSubmit}
          />
          {fetchLoadingOverlay}
        </div>
      )
    ) : fetchPending && !resolvedItem ? (
      <div className="flex min-h-96 items-center justify-center">
        <LoadingIndicator variant="inline" />
      </div>
    ) : null

  const quickMatchControl =
    resolvedItem?.mediaType === 'book' ? (
      <div className="px-4 py-2">
        <Btn
          size="small"
          disabled={hasChanges || isSavePending || quickMatching}
          loading={quickMatching}
          onClick={() =>
            startQuickMatch(async () => {
              setQuickMatchError('')
              try {
                const result = await quickMatchBookAction(resolvedItem.id, library.provider || 'google')
                if ('error' in result) setQuickMatchError(result.error)
                else if (result.warning) setQuickMatchError(result.warning)
                else showToast(t(result.updated ? 'MessageQuickMatchUpdated' : 'MessageQuickMatchUnchanged'), { type: 'info' })
              } catch (error) {
                setQuickMatchError(error instanceof Error ? error.message : t('ToastFailedToUpdate'))
              }
            })
          }
        >
          {t('ButtonQuickMatch')}
        </Btn>
        {quickMatchError && (
          <p role="alert" className="text-error">
            {quickMatchError}
          </p>
        )}
        {audiobookDBReleaseId && (
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <AudiobookDBAttribution />
            <AudiobookDBRefreshCheckButton
              scope={{ kind: 'item', itemId: resolvedItem.id }}
              libraryId={library.id}
              disabled={hasChanges || isSavePending}
            />
          </div>
        )}
      </div>
    ) : null

  return (
    <div
      className={
        fillParent
          ? 'flex h-full min-h-0 w-full flex-col overflow-hidden rounded-lg'
          : stableBodyHeight
            ? /* Slightly above empty book placeholder; extra content scrolls in the inner region. */
              'flex h-[min(50rem,85vh)] max-h-[85vh] w-full flex-col overflow-hidden rounded-lg'
            : 'flex max-h-[85vh] w-full flex-col rounded-lg'
      }
    >
      <div ref={scrollContainerRef} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        {quickMatchControl}
        <div className="relative">
          <div inert={quickMatching}>{formInner}</div>
          {quickMatching && fetchLoadingOverlay}
        </div>
      </div>

      <ModalFooter
        shadow={footerShadow}
        secondary={{
          label: t('ButtonSave'),
          onClick: () => handleSave(false),
          disabled: saveDisabled
        }}
        primary={{
          label: t('ButtonSaveAndClose'),
          onClick: () => handleSave(true),
          disabled: saveDisabled
        }}
      />

      <ConfirmDialog
        isOpen={showCloseConfirm}
        message={t('MessageConfirmCloseDetailsWithChanges')}
        altButtonText={t('ButtonDiscard')}
        yesButtonText={t('ButtonSave')}
        processing={isSavePending}
        onClose={handleCancelLeave}
        onAlt={handleDiscardAndLeave}
        onConfirm={handleSaveAndLeave}
      />
    </div>
  )
}

/**
 * Modal for editing library item metadata.
 * Renders BookDetailsEdit for books and PodcastDetailsEdit for podcasts.
 * Uses filter data from LibraryContext for autocomplete options.
 * Pass `navCtx` to load expanded items and enable prev/next.
 */
export default function LibraryItemEditModal(props: LibraryItemEditModalProps) {
  const { isOpen, onClose } = props
  const navCtxMode = 'navCtx' in props
  const { filterDataLoading } = useLibrary()
  const [isSavePending, startSaveTransition] = useTransition()

  return (
    <LibraryItemModal
      isOpen={isOpen}
      onClose={onClose}
      {...(navCtxMode ? { navCtx: props.navCtx } : { libraryItem: props.libraryItem })}
      additionalProcessing={isSavePending || filterDataLoading}
      className="sm:max-w-(--content-vw) md:max-w-[800px]"
    >
      <LibraryItemEditModalContent
        isOpen={isOpen}
        startSaveTransition={startSaveTransition}
        isSavePending={isSavePending}
        onClose={onClose}
        stableBodyHeight={navCtxMode}
      />
    </LibraryItemModal>
  )
}
