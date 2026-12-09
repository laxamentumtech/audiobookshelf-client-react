'use client'

import { searchBooksAction, searchPodcastsAction } from '@/app/actions/matchActions'
import type { UnsavedChangesLeaveHandle } from '@/components/modals/LibraryItemModal'
import Btn from '@/components/ui/Btn'
import Dropdown from '@/components/ui/Dropdown'
import { MultiSelectItem } from '@/components/ui/MultiSelect'
import TextInput from '@/components/ui/TextInput'
import ConfirmDialog from '@/components/widgets/ConfirmDialog'
import BookMatchView from '@/components/widgets/match/BookMatchView'
import MatchCard from '@/components/widgets/match/MatchCard'
import PodcastMatchView from '@/components/widgets/match/PodcastMatchView'
import { useBookProviders, useMetadata, usePodcastProviders } from '@/contexts/MetadataContext'
import { useGlobalToast } from '@/contexts/ToastContext'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { getLibraryItemCoverUrl } from '@/lib/coverUtils'
import { BookLibraryItem, BookSearchResult, isBookMedia, isPodcastMedia, PodcastLibraryItem, PodcastSearchResult } from '@/types/api'
import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, useTransition, type Ref } from 'react'

interface MatchProps {
  libraryItem: BookLibraryItem | PodcastLibraryItem
  availableAuthors?: MultiSelectItem<string>[]
  availableNarrators?: MultiSelectItem<string>[]
  availableGenres?: MultiSelectItem<string>[]
  availableTags?: MultiSelectItem<string>[]
  availableSeries?: MultiSelectItem<string>[]
  /** Lets the parent intercept leave (section change, hub back, close) while a match is selected but not yet applied. */
  closeRequestRef?: Ref<UnsavedChangesLeaveHandle | null>
  /** Called after the selected match is successfully submitted. */
  onMatchApplied?: () => void
}

type MatchResult = BookSearchResult | PodcastSearchResult

function getDefaultBookProvider(providers: { value: string }[]): string {
  try {
    const savedProvider = localStorage.getItem('book-provider')
    if (!savedProvider) return 'google'
    if (!providers.some((p) => p.value === savedProvider)) {
      console.error('Stored book provider does not exist', savedProvider)
      localStorage.removeItem('book-provider')
      return 'google'
    }
    return savedProvider
  } catch {
    return 'google'
  }
}

export default function Match({
  libraryItem,
  availableNarrators = [],
  availableGenres = [],
  availableTags = [],
  availableSeries = [],
  closeRequestRef,
  onMatchApplied
}: MatchProps) {
  const t = useTypeSafeTranslations()
  const { showToast } = useGlobalToast()

  const { ensureProvidersLoaded, providersLoaded } = useMetadata()
  const bookProviders = useBookProviders()
  const podcastProviders = usePodcastProviders()

  const isPodcast = useMemo(() => libraryItem.mediaType === 'podcast', [libraryItem.mediaType])

  const providers = useMemo(() => {
    return isPodcast ? podcastProviders : bookProviders
  }, [isPodcast, bookProviders, podcastProviders])

  const [isPendingSearch, startSearchTransition] = useTransition()

  const [searchTitle, setSearchTitle] = useState('')
  const [searchAuthor, setSearchAuthor] = useState('')
  const [searchAsin, setSearchAsin] = useState('')
  const [searchError, setSearchError] = useState('')
  const storedAsinPrefill = useRef('')
  const titleEdited = useRef(false)
  const asinTitlePrefill = useRef(false)
  const [provider, setProvider] = useState<string>(() => {
    // Initialize provider based on media type - will be overridden when providers load
    return 'google'
  })
  const [searchResults, setSearchResults] = useState<(BookSearchResult | PodcastSearchResult)[]>([])
  const [hasSearched, setHasSearched] = useState(false)
  const [selectedMatchOrig, setSelectedMatchOrig] = useState<MatchResult | null>(null)
  const [focusedCardIndex, setFocusedCardIndex] = useState<number | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const searchInitItemIdRef = useRef<string | null>(null)
  const [hasScrollbar, setHasScrollbar] = useState(false)
  const [showCloseConfirm, setShowCloseConfirm] = useState(false)
  const pendingLeaveRef = useRef<(() => void) | null>(null)

  const media = useMemo(() => libraryItem.media || {}, [libraryItem.media])
  const mediaMetadata = useMemo(() => media.metadata || {}, [media.metadata])

  const currentBookDuration = useMemo(() => {
    if (isPodcast) return 0
    if (isBookMedia(media)) {
      return media.duration || 0
    }
    return 0
  }, [isPodcast, media])

  const coverUrl = useMemo(() => {
    if (!media.coverPath) return null
    return getLibraryItemCoverUrl(libraryItem.id, libraryItem.updatedAt, true)
  }, [media.coverPath, libraryItem.id, libraryItem.updatedAt])

  const providerItems = useMemo(() => {
    return providers.map((p) => ({ text: p.text, value: p.value }))
  }, [providers])

  // Ensure provider value exists in providerItems
  const validProvider = useMemo(() => {
    if (providerItems.length === 0) return provider
    const isValid = providerItems.some((item) => item.value === provider)
    if (!isValid && providerItems.length > 0) {
      return providerItems[0].value as string
    }
    return provider
  }, [provider, providerItems])

  const searchTitleLabel = useMemo(() => {
    if (validProvider.startsWith('audible')) return t('LabelSearchTitleOrASIN')
    else if (validProvider === 'itunes') return t('LabelSearchTerm')
    return t('LabelSearchTitle')
  }, [validProvider, t])

  // Initialize search fields when library item changes (Vue `init`)
  useEffect(() => {
    ensureProvidersLoaded()

    if (libraryItem.id) {
      setSearchResults([])
      setSearchError('')
      setSearchAsin('')
      storedAsinPrefill.current = ''
      titleEdited.current = false
      asinTitlePrefill.current = false
      setHasSearched(false)
      setSelectedMatchOrig(null)
      searchInitItemIdRef.current = null

      setSearchTitle(mediaMetadata.title || '')

      if (!isPodcast && isBookMedia(media)) {
        const bookMetadata = media.metadata
        const fromAuthors = bookMetadata.authors?.length
          ? bookMetadata.authors
              .map((a) => a.name)
              .filter(Boolean)
              .join(', ')
          : ''
        setSearchAuthor(fromAuthors || bookMetadata.authorName || bookMetadata.author || '')
      } else if (isPodcast && isPodcastMedia(media)) {
        setSearchAuthor(media.metadata.author || '')
      } else {
        setSearchAuthor('')
      }
    }
  }, [libraryItem.id, mediaMetadata, isPodcast, ensureProvidersLoaded, media])

  // Set provider and ASIN default once per item after providers load (Vue `initProviderAndSearch`)
  useEffect(() => {
    if (!providersLoaded || providers.length === 0 || !libraryItem.id) return
    if (searchInitItemIdRef.current === libraryItem.id) return

    const nextProvider = isPodcast ? 'itunes' : getDefaultBookProvider(providers)
    setProvider(nextProvider)

    // Prefer using ASIN if set and using audible provider — init only, not on later provider changes
    if (!isPodcast && nextProvider.startsWith('audible') && 'asin' in mediaMetadata && mediaMetadata.asin) {
      setSearchTitle(mediaMetadata.asin)
      setSearchAuthor('')
      asinTitlePrefill.current = true
    }

    searchInitItemIdRef.current = libraryItem.id
  }, [providersLoaded, providers, isPodcast, libraryItem.id, mediaMetadata])

  useEffect(() => {
    if (isPodcast || !providersLoaded) return
    if (validProvider === 'audiobookdb' && !titleEdited.current && !searchAsin && 'asin' in mediaMetadata && mediaMetadata.asin) {
      setSearchAsin(mediaMetadata.asin)
      storedAsinPrefill.current = mediaMetadata.asin
    } else if (validProvider !== 'audiobookdb' && storedAsinPrefill.current) {
      setSearchAsin('')
      storedAsinPrefill.current = ''
    }
  }, [validProvider, providersLoaded, isPodcast, mediaMetadata, searchAsin])

  // Auto-search if providers are loaded and we have a title (only on initial load)
  useEffect(() => {
    if (providersLoaded && searchTitle && !hasSearched && libraryItem.id) {
      // Use setTimeout to avoid calling during render
      const timer = setTimeout(() => {
        if (!searchTitle.trim() && !(validProvider === 'audiobookdb' && searchAsin.trim())) {
          showToast(t('ToastTitleRequired'), { type: 'error' })
          return
        }

        if (!isPodcast) {
          try {
            localStorage.setItem('book-provider', validProvider)
          } catch (error) {
            console.error('PersistProvider', error)
          }
        }

        startSearchTransition(async () => {
          setSearchError('')
          try {
            if (isPodcast) {
              const results = await searchPodcastsAction(searchTitle)
              // Filter out results without titles and map podcast results
              const mappedResults: PodcastSearchResult[] = results
                .filter((res): res is PodcastSearchResult => !!res.title)
                .map((res) => ({
                  ...res,
                  itunesPageUrl: res.pageUrl || undefined,
                  itunesId: res.id || undefined,
                  author: res.artistName || res.author || undefined,
                  explicit: res.explicit || false
                }))
              setSearchResults(mappedResults)
            } else {
              const results = await searchBooksAction(
                validProvider,
                searchTitle,
                searchAuthor || undefined,
                libraryItem.id,
                validProvider === 'audiobookdb' ? searchAsin : undefined
              )
              if (!Array.isArray(results)) throw new Error(results.error)
              // Filter out results without titles
              const filteredResults = results.filter((res): res is BookSearchResult => !!res.title)
              setSearchResults(filteredResults)
              if (validProvider === 'audiobookdb' && searchAsin.trim() && !filteredResults.length) {
                setSearchError(t('MessageAudiobookDBAsinNotFound', { 0: searchAsin.trim() }))
              }
            }
            setHasSearched(true)
          } catch (error) {
            console.error('Search failed', error)
            setSearchError(error instanceof Error ? error.message : t('ToastFailedToUpdate'))
            showToast(error instanceof Error ? error.message : t('ToastFailedToUpdate'), { type: 'error' })
            setSearchResults([])
            setHasSearched(true)
          }
        })
      }, 100)
      return () => clearTimeout(timer)
    }
  }, [providersLoaded, libraryItem.id, searchTitle, searchAuthor, searchAsin, validProvider, isPodcast, hasSearched, t, showToast])

  const handleSubmitSearch = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault()

      if (!searchTitle.trim() && !(validProvider === 'audiobookdb' && searchAsin.trim())) {
        showToast(t('ToastTitleRequired'), { type: 'error' })
        return
      }

      if (!isPodcast) {
        try {
          localStorage.setItem('book-provider', validProvider)
        } catch (error) {
          console.error('PersistProvider', error)
        }
      }

      startSearchTransition(async () => {
        setSearchError('')
        try {
          if (isPodcast) {
            const results = await searchPodcastsAction(searchTitle)
            // Filter out results without titles and map podcast results
            const mappedResults: PodcastSearchResult[] = results
              .filter((res): res is PodcastSearchResult => !!res.title)
              .map((res) => ({
                ...res,
                itunesPageUrl: res.pageUrl || undefined,
                itunesId: res.id || undefined,
                author: res.artistName || res.author || undefined,
                explicit: res.explicit || false
              }))
            setSearchResults(mappedResults)
          } else {
            const results = await searchBooksAction(
              validProvider,
              searchTitle,
              searchAuthor || undefined,
              libraryItem.id,
              validProvider === 'audiobookdb' ? searchAsin : undefined
            )
            if (!Array.isArray(results)) throw new Error(results.error)
            // Filter out results without titles
            const filteredResults = results.filter((res): res is BookSearchResult => !!res.title)
            setSearchResults(filteredResults)
            if (validProvider === 'audiobookdb' && searchAsin.trim() && !filteredResults.length) {
              setSearchError(t('MessageAudiobookDBAsinNotFound', { 0: searchAsin.trim() }))
            }
          }
          setHasSearched(true)
        } catch (error) {
          console.error('Search failed', error)
          setSearchError(error instanceof Error ? error.message : t('ToastFailedToUpdate'))
          showToast(error instanceof Error ? error.message : t('ToastFailedToUpdate'), { type: 'error' })
          setSearchResults([])
          setHasSearched(true)
        }
      })
    },
    [searchTitle, searchAuthor, searchAsin, validProvider, isPodcast, libraryItem.id, t, showToast]
  )

  const handleProviderChange = useCallback(
    (value: string | number) => {
      const nextProvider = String(value)
      setProvider(nextProvider)

      if (!isPodcast) {
        try {
          localStorage.setItem('book-provider', nextProvider)
        } catch (error) {
          console.error('Failed to save provider preference', error)
        }
      }

      // Audible initialization puts the stored ASIN in the title field and
      // clears the author. Leaving audible must restore the real title and
      // author; AudiobookDB has its own ASIN field.
      if (!isPodcast && !nextProvider.startsWith('audible') && asinTitlePrefill.current) {
        asinTitlePrefill.current = false
        setSearchTitle(mediaMetadata.title || '')
        if (isBookMedia(media)) {
          const bookMetadata = media.metadata
          const fromAuthors = bookMetadata.authors?.length
            ? bookMetadata.authors
                .map((a) => a.name)
                .filter(Boolean)
                .join(', ')
            : ''
          setSearchAuthor(fromAuthors || bookMetadata.authorName || bookMetadata.author || '')
        }
      }
    },
    [isPodcast, media, mediaMetadata]
  )

  const handleSelectMatch = useCallback((match: BookSearchResult | PodcastSearchResult) => {
    setSelectedMatchOrig(JSON.parse(JSON.stringify(match)))
  }, [])

  const handleClearSelectedMatch = useCallback(() => {
    setSelectedMatchOrig(null)
    setFocusedCardIndex(null)
  }, [])

  // A selected match is only applied on Submit, so leaving with one selected discards it.
  const requestLeave = useCallback(
    (onAllow: () => void) => {
      if (!selectedMatchOrig) {
        onAllow()
        return
      }
      pendingLeaveRef.current = onAllow
      setShowCloseConfirm(true)
    },
    [selectedMatchOrig]
  )

  const handleCancelLeave = useCallback(() => {
    pendingLeaveRef.current = null
    setShowCloseConfirm(false)
  }, [])

  const handleDiscardAndLeave = useCallback(() => {
    const onAllow = pendingLeaveRef.current
    pendingLeaveRef.current = null
    setShowCloseConfirm(false)
    handleClearSelectedMatch()
    onAllow?.()
  }, [handleClearSelectedMatch])

  useImperativeHandle(closeRequestRef, () => ({ requestLeave }), [requestLeave])

  const handleCardArrowKey = useCallback(
    (direction: 'up' | 'down', index: number) => {
      if (direction === 'down') {
        const nextIndex = index + 1
        if (nextIndex < searchResults.length) {
          setFocusedCardIndex(nextIndex)
        }
      } else if (direction === 'up') {
        const prevIndex = index - 1
        if (prevIndex >= 0) {
          setFocusedCardIndex(prevIndex)
        }
      }
    },
    [searchResults.length]
  )

  const handleContainerKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown' && searchResults.length > 0) {
        e.preventDefault()
        setFocusedCardIndex(0)
      }
    },
    [searchResults.length]
  )

  // Reset focused card when search results change
  useEffect(() => {
    setFocusedCardIndex(null)
  }, [searchResults])

  // Check if scrollbar is present and adjust padding accordingly
  useEffect(() => {
    const checkScrollbar = () => {
      if (scrollContainerRef.current) {
        const hasScroll = scrollContainerRef.current.scrollHeight > scrollContainerRef.current.clientHeight
        setHasScrollbar(hasScroll)
      }
    }

    checkScrollbar()
    const resizeObserver = new ResizeObserver(checkScrollbar)
    if (scrollContainerRef.current) {
      resizeObserver.observe(scrollContainerRef.current)
    }

    // Also check when search results change
    const timeoutId = setTimeout(checkScrollbar, 100)

    return () => {
      resizeObserver.disconnect()
      clearTimeout(timeoutId)
    }
  }, [searchResults])

  return (
    <>
      {selectedMatchOrig && validProvider === 'audiobookdb' && !isPodcast && (
        <p className="text-foreground-muted flex items-center gap-1.5 px-4 py-2 text-xs">
          <span className="material-symbols text-primary text-sm">auto_stories</span>
          <span>{t('MessageAudiobookDBCredit')}</span>
          <a className="text-primary font-medium hover:underline" href="https://audiobookdb.org" target="_blank" rel="noreferrer" title={t('MessageAudiobookDBHelp')}>
            {t('LabelAudiobookDB')}
          </a>
          <a className="text-foreground-muted hover:text-primary" href="https://audiobookdb.org/docs" target="_blank" rel="noreferrer" aria-label={t('MessageAudiobookDBHelp')}>
            <span className="material-symbols text-sm">help_outline</span>
          </a>
        </p>
      )}
      {!selectedMatchOrig ? (
        // Below md (incl. phone landscape) the search form and results scroll together; from md up only the results scroll.
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 py-4 md:overflow-hidden md:px-4">
          <form onSubmit={handleSubmitSearch} className="shrink-0">
            <div className="-mx-1 flex flex-wrap items-center justify-start md:flex-nowrap">
              {providersLoaded && providers.length > 0 && (
                <div className="w-40 px-1">
                  <Dropdown
                    value={validProvider}
                    items={providerItems}
                    disabled={isPendingSearch}
                    label={t('LabelProvider')}
                    size="small"
                    onChange={handleProviderChange}
                  />
                </div>
              )}
              <div className="grow px-1 md:w-72">
                <TextInput
                  value={searchTitle}
                  onChange={(value) => {
                    titleEdited.current = true
                    asinTitlePrefill.current = false
                    if (storedAsinPrefill.current) {
                      setSearchAsin('')
                      storedAsinPrefill.current = ''
                    }
                    setSearchTitle(value)
                  }}
                  disabled={isPendingSearch}
                  label={searchTitleLabel}
                  placeholder={t('PlaceholderSearch')}
                />
              </div>
              {validProvider === 'audiobookdb' && !isPodcast && (
                <div className="w-44 shrink-0 px-1">
                  <TextInput
                    label={t('LabelASIN')}
                    value={searchAsin}
                    disabled={isPendingSearch}
                    onChange={(value) => {
                      storedAsinPrefill.current = ''
                      titleEdited.current = true
                      setSearchAsin(value)
                    }}
                  />
                </div>
              )}
              {validProvider !== 'itunes' && !isPodcast && (
                <div className="w-60 px-1 md:w-72">
                  <TextInput value={searchAuthor} onChange={setSearchAuthor} disabled={isPendingSearch} label={t('LabelAuthor')} />
                </div>
              )}
              <Btn className="mt-5 ml-1" type="submit" disabled={isPendingSearch} loading={isPendingSearch}>
                {t('ButtonSearch')}
              </Btn>
            </div>
          </form>

          {validProvider === 'audiobookdb' && !isPodcast && (
            <p className="text-foreground-muted flex items-center gap-1.5 py-2 text-xs">
              <span className="material-symbols text-primary text-sm">auto_stories</span>
              <span>{t('MessageAudiobookDBCredit')}</span>
              <a className="text-primary font-medium hover:underline" href="https://audiobookdb.org" target="_blank" rel="noreferrer" title={t('MessageAudiobookDBHelp')}>
                {t('LabelAudiobookDB')}
              </a>
              <a className="text-foreground-muted hover:text-primary" href="https://audiobookdb.org/docs" target="_blank" rel="noreferrer" aria-label={t('MessageAudiobookDBHelp')}>
                <span className="material-symbols text-sm">help_outline</span>
              </a>
            </p>
          )}
          {!isPendingSearch && searchError && (
            <p role="alert" className="text-error py-4">
              {searchError}
            </p>
          )}
          {isPendingSearch && (
            <div className="flex flex-1 items-center justify-center">
              <p>{t('MessageLoading')}</p>
            </div>
          )}

          {!isPendingSearch && !searchError && !searchResults.length && hasSearched && (
            <div className="flex flex-1 items-center justify-center">
              <p>{t('MessageNoResults')}</p>
            </div>
          )}

          {!isPendingSearch && (
            <div
              ref={scrollContainerRef}
              className="mt-4 flex flex-1 flex-col gap-2 overflow-x-clip px-1 md:mx-0 md:min-h-0 md:overflow-y-auto md:px-0"
              style={{ paddingRight: hasScrollbar ? '1rem' : '0' }}
              onKeyDown={handleContainerKeyDown}
              role="listbox"
              aria-label={t('AriaLabelSearchResults')}
            >
              {searchResults.map((result, index) => (
                <MatchCard
                  key={index}
                  book={result}
                  isPodcast={isPodcast}
                  currentBookDuration={currentBookDuration}
                  onSelect={handleSelectMatch}
                  isFocused={focusedCardIndex === index}
                  cardIndex={index}
                  onArrowKey={handleCardArrowKey}
                />
              ))}
            </div>
          )}
        </div>
      ) : selectedMatchOrig ? (
        isPodcast ? (
          <PodcastMatchView
            selectedMatchOrig={selectedMatchOrig as PodcastSearchResult}
            libraryItemId={libraryItem.id}
            media={media as PodcastLibraryItem['media']}
            mediaMetadata={mediaMetadata as PodcastLibraryItem['media']['metadata']}
            coverUrl={coverUrl}
            availableGenres={availableGenres}
            availableTags={availableTags}
            onDone={handleClearSelectedMatch}
            onApplied={onMatchApplied}
          />
        ) : (
          <BookMatchView
            selectedMatchOrig={selectedMatchOrig as BookSearchResult}
            provider={validProvider}
            libraryItemId={libraryItem.id}
            media={media as BookLibraryItem['media']}
            mediaMetadata={mediaMetadata as BookLibraryItem['media']['metadata']}
            coverUrl={coverUrl}
            availableGenres={availableGenres}
            availableTags={availableTags}
            availableNarrators={availableNarrators}
            availableSeries={availableSeries}
            onDone={handleClearSelectedMatch}
            onApplied={onMatchApplied}
          />
        )
      ) : null}

      <ConfirmDialog
        isOpen={showCloseConfirm}
        message={t('MessageConfirmCloseMatchWithChanges')}
        yesButtonText={t('ButtonDiscard')}
        yesButtonClassName="bg-error text-error-foreground"
        onClose={handleCancelLeave}
        onConfirm={handleDiscardAndLeave}
      />
    </>
  )
}
