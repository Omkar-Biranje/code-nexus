import { describe, expect, it } from 'vitest'
import {
  canWithdrawTeamJoinRequest,
  getTeamJoinRequestStatusClassName,
  getTeamJoinRequestStatusLabel,
  TEAM_JOIN_REQUEST_MESSAGE_MAX_LENGTH,
} from '../teamJoinRequests'

describe('team join request status', () => {
  it.each([
    ['pending', 'Pending'],
    ['accepted', 'Accepted'],
    ['rejected', 'Declined'],
    ['cancelled', 'Withdrawn'],
  ])('labels %s as %s', (status, label) => {
    expect(getTeamJoinRequestStatusLabel(status)).toBe(label)
  })

  it('uses a safe fallback for an unknown status', () => {
    expect(getTeamJoinRequestStatusLabel('unexpected')).toBe('Unknown')
    expect(getTeamJoinRequestStatusClassName('unexpected')).toContain('bg-slate-100')
    expect(getTeamJoinRequestStatusLabel('toString')).toBe('Unknown')
    expect(getTeamJoinRequestStatusClassName('toString')).toContain('bg-slate-100')
  })

  it('allows withdrawal only while a request is pending', () => {
    expect(canWithdrawTeamJoinRequest('pending')).toBe(true)
    expect(canWithdrawTeamJoinRequest('accepted')).toBe(false)
    expect(canWithdrawTeamJoinRequest('rejected')).toBe(false)
    expect(canWithdrawTeamJoinRequest('cancelled')).toBe(false)
  })

  it('matches the database limit for optional applicant introductions', () => {
    expect(TEAM_JOIN_REQUEST_MESSAGE_MAX_LENGTH).toBe(500)
  })
})
