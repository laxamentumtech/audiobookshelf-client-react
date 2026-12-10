import { buildRefreshDecision, isAudiobookDBRefreshTaskAction, isEmptyForRefreshFill, isExplicitAuthoritativeRemoval, isUsableProposalField } from '@/lib/audiobookdbRefresh'
import type { RefreshIdentityChoice, RefreshProposalField } from '@/types/api'

describe('AudiobookDB refresh decisions', () => {
  it('serializes choices under the server contract key without sending replacement values', () => {
    const identityChoice: RefreshIdentityChoice[] = [
      { creditId: 'credit-1', action: 'attach_existing', selectedRowId: 'author-1' },
      { seriesId: 'series-1', action: 'keep_local' }
    ]

    const decision = buildRefreshDecision('proposal-1', 4, 'replace_selected', ['title'], {
      policy: 'replace_selected',
      identityChoice
    })

    expect(decision).to.deep.equal({
      proposalId: 'proposal-1',
      version: 4,
      action: 'replace_selected',
      fields: ['title'],
      policy: 'replace_selected',
      identityChoice
    })
    expect(decision).not.to.have.property('identityChoices')
    expect(decision).not.to.have.property('proposedValue')
  })

  it('treats only explicit changed asset payloads as authoritative removals', () => {
    const coverRemoval: RefreshProposalField = {
      field: 'cover',
      group: 'cover',
      status: 'changed',
      availability: 'empty',
      proposedValue: null
    }
    const chapterRemoval: RefreshProposalField = {
      field: 'chapters',
      group: 'chapters',
      status: 'changed',
      availability: 'empty',
      proposedValue: []
    }

    expect(isExplicitAuthoritativeRemoval(coverRemoval)).to.equal(true)
    expect(isExplicitAuthoritativeRemoval(chapterRemoval)).to.equal(true)
    expect(isExplicitAuthoritativeRemoval({ field: 'cover', group: 'cover', status: 'changed', availability: 'empty' })).to.equal(false)
    expect(isExplicitAuthoritativeRemoval({ ...coverRemoval, status: 'unchanged' })).to.equal(false)
    expect(isExplicitAuthoritativeRemoval({ ...coverRemoval, availability: 'present' })).to.equal(false)
    expect(isExplicitAuthoritativeRemoval({ ...coverRemoval, group: 'metadata' })).to.equal(false)
  })

  it('requires both a usable status and available value for review', () => {
    const changedValue: RefreshProposalField = {
      field: 'title',
      group: 'metadata',
      status: 'changed',
      availability: 'present',
      proposedValue: 'Updated title'
    }

    expect(isUsableProposalField(changedValue)).to.equal(true)
    expect(isUsableProposalField({ ...changedValue, status: 'unknown' })).to.equal(false)
    expect(isUsableProposalField({ ...changedValue, availability: 'unknown' })).to.equal(false)
    expect(isUsableProposalField({ field: 'title', group: 'metadata', status: 'changed', availability: 'present' })).to.equal(false)
    expect(isUsableProposalField({ ...changedValue, proposedValue: false })).to.equal(true)
  })

  it('keeps false and zero as non-empty values for fill-empty decisions', () => {
    expect(isEmptyForRefreshFill(null)).to.equal(true)
    expect(isEmptyForRefreshFill(undefined)).to.equal(true)
    expect(isEmptyForRefreshFill('')).to.equal(true)
    expect(isEmptyForRefreshFill([])).to.equal(true)
    expect(isEmptyForRefreshFill(false)).to.equal(false)
    expect(isEmptyForRefreshFill(0)).to.equal(false)
  })

  it('keeps refresh tasks out of generic task cards without hiding match tasks', () => {
    expect(isAudiobookDBRefreshTaskAction('audiobookdb-refresh-check')).to.equal(true)
    expect(isAudiobookDBRefreshTaskAction('audiobookdb-match')).to.equal(false)
    expect(isAudiobookDBRefreshTaskAction('library-refresh')).to.equal(false)
  })

  it('accepts at most fifty selected fields per decision', () => {
    const fiftyFields = Array.from({ length: 50 }, (_, index) => 'field-' + index)
    const fiftyOneFields = Array.from({ length: 51 }, (_, index) => 'field-' + index)

    expect(buildRefreshDecision('proposal-1', 4, 'replace_selected', fiftyFields).fields).to.have.length(50)
    expect(() => buildRefreshDecision('proposal-1', 4, 'replace_selected', fiftyOneFields)).to.throw('Refresh decisions require 1 to 50 selected fields')
  })
})
