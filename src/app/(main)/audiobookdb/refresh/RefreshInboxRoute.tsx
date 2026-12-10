import { getData, getLibraries } from '@/lib/api'
import type { Library } from '@/types/api'
import AudiobookDBRefreshInbox from './AudiobookDBRefreshInbox'

export type AudiobookDBRefreshRouteMode = 'durable' | 'preview'

type RefreshSearchParams = Promise<Record<string, string | string[] | undefined>>

function firstSearchValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

export default async function RefreshInboxRoute({ mode, searchParams }: { mode: AudiobookDBRefreshRouteMode; searchParams: RefreshSearchParams }) {
  const query = await searchParams
  const [librariesResponse] = await getData(getLibraries())
  const page = Number.parseInt(firstSearchValue(query.page) ?? '', 10)
  const libraries: Pick<Library, 'id' | 'name'>[] = librariesResponse.libraries.map(({ id, name }) => ({ id, name }))

  return (
    <AudiobookDBRefreshInbox
      mode={mode}
      libraries={libraries}
      initialFilters={{
        libraryId: firstSearchValue(query.libraryId),
        jobId: firstSearchValue(query.jobId),
        itemId: firstSearchValue(query.itemId),
        state: firstSearchValue(query.state),
        proposalId: firstSearchValue(query.proposalId),
        page: Number.isFinite(page) && page > 0 ? page : 1,
        scopeKind: firstSearchValue(query.scopeKind)
      }}
    />
  )
}
