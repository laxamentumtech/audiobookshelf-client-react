import type { RefreshDecision, RefreshProposalField } from '@/types/api'

export const MAX_REFRESH_DECISIONS = 50

/** Refresh jobs use the scoped inbox instead of the generic task list. */
export function isAudiobookDBRefreshTaskAction(action: string): boolean {
  const normalized = action.toLowerCase()
  return normalized.includes('audiobookdb') && normalized.includes('refresh')
}

export function hasProposedRefreshValue(field: RefreshProposalField): boolean {
  return Object.prototype.hasOwnProperty.call(field, 'proposedValue')
}

export function isExplicitAuthoritativeRemoval(field: RefreshProposalField): boolean {
  if (field.status !== 'changed' || field.availability !== 'empty' || !hasProposedRefreshValue(field)) return false
  if (field.group === 'cover') return field.proposedValue === null
  if (field.group === 'chapters') return Array.isArray(field.proposedValue) && field.proposedValue.length === 0
  return false
}

export function isUsableProposalField(field: RefreshProposalField): boolean {
  if (field.status !== 'changed' && field.status !== 'unbaselined') return false
  if (field.availability === 'present') return hasProposedRefreshValue(field)
  return isExplicitAuthoritativeRemoval(field)
}

export function isEmptyForRefreshFill(value: unknown): boolean {
  return value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)
}

export function buildRefreshDecision(
  proposalId: string,
  version: number,
  action: RefreshDecision['action'],
  fields: string[],
  options: Pick<RefreshDecision, 'policy' | 'identityChoice' | 'confirmations'> = {}
): RefreshDecision {
  if (fields.length === 0 || fields.length > MAX_REFRESH_DECISIONS) {
    throw new RangeError(`Refresh decisions require 1 to ${MAX_REFRESH_DECISIONS} selected fields`)
  }

  return {
    proposalId,
    version,
    action,
    fields: [...new Set(fields)],
    ...options
  }
}

export function getRefreshValueText(value: unknown): string {
  if (value === null) return 'null'
  if (value === undefined) return ''
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return value.map(getRefreshValueText).join(', ')
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    for (const key of ['title', 'name', 'label', 'id']) {
      const entry = record[key]
      if (typeof entry === 'string' && entry) return entry
    }
    return '[structured value]'
  }
  return ''
}
