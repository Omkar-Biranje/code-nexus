export type TeamJoinRequestStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled'

export const TEAM_JOIN_REQUEST_MESSAGE_MAX_LENGTH = 500

const statusLabels: Record<TeamJoinRequestStatus, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  rejected: 'Declined',
  cancelled: 'Withdrawn',
}

const statusClasses: Record<TeamJoinRequestStatus, string> = {
  pending: 'bg-amber-50 text-amber-800',
  accepted: 'bg-emerald-50 text-emerald-800',
  rejected: 'bg-rose-50 text-rose-700',
  cancelled: 'bg-slate-100 text-slate-600',
}

export function getTeamJoinRequestStatusLabel(status: string): string {
  return Object.prototype.hasOwnProperty.call(statusLabels, status)
    ? statusLabels[status as TeamJoinRequestStatus]
    : 'Unknown'
}

export function getTeamJoinRequestStatusClassName(status: string): string {
  return Object.prototype.hasOwnProperty.call(statusClasses, status)
    ? statusClasses[status as TeamJoinRequestStatus]
    : 'bg-slate-100 text-slate-600'
}

export function canWithdrawTeamJoinRequest(status: string): boolean {
  return status === 'pending'
}
