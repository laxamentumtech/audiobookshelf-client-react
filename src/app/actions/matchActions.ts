'use server'

import { ApiError } from '@/lib/apiErrors'
import * as api from '@/lib/api'
import { BookSearchResult, PodcastSearchResult, UpdateLibraryItemMediaPayload, UpdateLibraryItemMediaResponse } from '@/types/api'
import { revalidatePath } from 'next/cache'

/**
 * Server Action: Search for books using a metadata provider
 */
export async function searchBooksAction(
  provider: string,
  title: string,
  author?: string,
  libraryItemId?: string,
  asin?: string
): Promise<BookSearchResult[] | { error: string }> {
  try {
    return await api.searchBooks(provider, title, author, libraryItemId, asin)
  } catch (error) {
    if (error instanceof ApiError) return { error: error.message }
    throw error
  }
}

/**
 * Server Action: Search for podcasts
 */
export async function searchPodcastsAction(term: string, country = 'us'): Promise<PodcastSearchResult[]> {
  return api.searchPodcasts(term, country)
}

/**
 * Server Action: Apply match updates to a library item
 */
export async function applyMatchAction(libraryItemId: string, updatePayload: UpdateLibraryItemMediaPayload): Promise<UpdateLibraryItemMediaResponse> {
  const result = await api.updateLibraryItemMedia(libraryItemId, updatePayload)
  revalidatePath('/library', 'layout')
  return result
}

export async function quickMatchBookAction(libraryItemId: string, provider: string) {
  try {
    return await api.quickMatchBook(libraryItemId, provider)
  } catch (error) {
    if (error instanceof ApiError) return { error: error.message }
    throw error
  }
}

export async function cancelAudiobookDBMatchAction(taskId: string): Promise<boolean> {
  try {
    await api.cancelAudiobookDBMatch(taskId)
    return true
  } catch (error) {
    console.error('Failed to cancel AudiobookDB match job', error)
    return false
  }
}
