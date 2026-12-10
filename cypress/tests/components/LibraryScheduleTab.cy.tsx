import LibraryScheduleTab from '@/app/(main)/settings/libraries/LibraryScheduleTab'
import { AudiobookDBRefreshContext, type AudiobookDBRefreshContextValue } from '@/contexts/AudiobookDBRefreshState'
import { UserContext, type UserContextType } from '@/contexts/UserContext'
import type { LibrarySettings, RefreshCapabilities, RefreshSchedule, User } from '@/types/api'

const mockUser = {
  id: 'admin-1',
  username: 'admin',
  type: 'admin',
  token: 'test-token'
} as unknown as User

const mockUserContextValue = {
  user: mockUser,
  userCanUpdate: true,
  userCanDelete: true,
  userCanDownload: true,
  userCanUpload: true,
  userIsAdminOrUp: true,
  token: mockUser.token,
  serverSettings: {} as UserContextType['serverSettings'],
  userDefaultLibraryId: 'lib-1',
  ereaderDevices: [],
  setEreaderDevices: () => {},
  Source: 'test',
  getMediaItemProgress: () => undefined,
  getBookmarksForLibraryItem: () => [],
  mergeServerSettings: () => {}
} as UserContextType

const mockSettings: LibrarySettings = {
  coverAspectRatio: 0,
  disableWatcher: false,
  autoScanCronExpression: null
}

const durableCapabilities: RefreshCapabilities = {
  enabled: true,
  mode: 'durable',
  parts: ['metadata', 'cover', 'chapters'],
  supportsLinkedProfiles: true
}

const initialSchedule: RefreshSchedule = {
  libraryId: 'lib-1',
  enabled: true,
  cron: '0 2 * * 1',
  ownerId: 'admin-1',
  ownerOptions: [{ id: 'admin-1', name: 'Admin' }],
  parts: ['metadata', 'cover'],
  budget: 100,
  reportOnly: false,
  nextRunAt: '2026-12-10T02:00:00.000Z',
  lastRunAt: '2026-12-03T02:00:00.000Z',
  missedSlots: 2,
  coalescedSlots: 1
}

function createRefreshContext(overrides: Partial<AudiobookDBRefreshContextValue> = {}): AudiobookDBRefreshContextValue {
  return {
    capabilityState: 'unsupported',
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
    createJob: async () => ({ ok: false, error: 'Unsupported in test', status: 404 }),
    getSchedule: async () => ({ ok: false, error: 'Not mocked', status: 404 }),
    saveSchedule: async () => ({ ok: false, error: 'Not mocked', status: 404 }),
    ...overrides
  }
}

function mountScheduleTab(libraryId: string | null, refreshContext?: AudiobookDBRefreshContextValue) {
  const tab = (
    <LibraryScheduleTab
      settings={mockSettings}
      onSettingsChange={() => {}}
      libraryId={libraryId}
    />
  )
  const content = refreshContext ? (
    <AudiobookDBRefreshContext.Provider value={refreshContext}>{tab}</AudiobookDBRefreshContext.Provider>
  ) : tab

  cy.mount(<UserContext.Provider value={mockUserContextValue}>{content}</UserContext.Provider>)
}

describe('<LibraryScheduleTab /> refresh schedule gating and persistence', () => {
  beforeEach(() => {
    cy.viewport(1024, 768)
  })

  it('renders the scan schedule without a refresh provider', () => {
    mountScheduleTab('lib-1')
    cy.contains('Schedule Automatic Library Scans').should('be.visible')
    cy.contains('folder watcher').should('be.visible')
    cy.contains('AudiobookDB Refresh Schedule').should('not.exist')
  })

  it('hides refresh schedules when the server is unsupported', () => {
    mountScheduleTab('lib-1', createRefreshContext({ capabilityState: 'unsupported' }))
    cy.contains('Schedule Automatic Library Scans').should('be.visible')
    cy.contains('AudiobookDB Refresh Schedule').should('not.exist')
  })

  it('hides refresh schedules in preview mode', () => {
    const capabilities: RefreshCapabilities = { enabled: true, mode: 'preview', parts: ['metadata'] }
    mountScheduleTab('lib-1', createRefreshContext({
      capabilityState: 'available',
      capabilities,
      isAvailable: true,
      isPreview: true
    }))
    cy.contains('Schedule Automatic Library Scans').should('be.visible')
    cy.contains('AudiobookDB Refresh Schedule').should('not.exist')
  })

  it('loads and saves durable report-only schedules with run status', () => {
    const getSchedule = cy.stub().resolves({ ok: true, data: initialSchedule })
    const savedSchedule = { ...initialSchedule, budget: 120, reportOnly: true }
    const saveSchedule = cy.stub().resolves({ ok: true, data: savedSchedule })
    const refreshContext = createRefreshContext({
      capabilityState: 'available',
      capabilities: durableCapabilities,
      isAvailable: true,
      isDurable: true,
      getSchedule,
      saveSchedule
    })

    mountScheduleTab('lib-1', refreshContext)

    cy.contains('AudiobookDB Refresh Schedule').should('be.visible')
    cy.contains('Responsible Admin').should('be.visible')
    cy.contains('Metadata').should('be.visible')
    cy.contains('Cover').should('be.visible')
    cy.get('p').filter((_, element) => (element.textContent ?? '').includes('Next Run:')).last().should('contain.text', '2026')
    cy.get('p').filter((_, element) => (element.textContent ?? '').includes('Last Run:')).last().should('contain.text', '2026')
    cy.contains('Missed Slots: 2').should('be.visible')
    cy.contains('Coalesced Slots: 1').should('be.visible')
    cy.contains('button', 'Save').should('be.disabled')

    cy.get('input[type="number"]').focus().type('{selectall}120')
    cy.contains('label', 'I understand this schedule is report-only and does not apply changes automatically')
      .invoke('attr', 'for')
      .then((id) => {
        expect(id).to.be.a('string')
        cy.get(`#${id}`).check({ force: true })
      })
    cy.contains('button', 'Save').should('be.enabled').click()

    cy.wrap(saveSchedule).should('have.been.calledOnce')
    cy.then(() => {
      expect(getSchedule).to.have.been.calledOnceWith('lib-1')
      expect(saveSchedule.firstCall.args[0]).to.equal('lib-1')
      expect(saveSchedule.firstCall.args[1]).to.include({
        enabled: true,
        cron: '0 2 * * 1',
        ownerId: 'admin-1',
        budget: 120,
        reportOnly: true
      })
    })
    cy.get('input[type="number"]').should('have.value', '120')
  })
})
