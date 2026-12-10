import RefreshInboxRoute from './RefreshInboxRoute'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export const dynamic = 'force-dynamic'

export default function AudiobookDBRefreshPage({ searchParams }: Props) {
  return <RefreshInboxRoute mode="durable" searchParams={searchParams} />
}
