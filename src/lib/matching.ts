import type { MatchCandidate, MatchFactors, SkillGap, StudentMatchResult, TeamSkillRequirement } from './matchingTypes'

const WEIGHTS = {
  skillFit: 0.55,
  interestFit: 0.2,
  availabilityFit: 0.15,
  roleFit: 0.1,
} as const

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase()
}

function overlapScore(left: string[], right: string[]): number | null {
  if (left.length === 0 || right.length === 0) return null
  const rightSet = new Set(right.map(normalize))
  const matched = left.filter(value => rightSet.has(normalize(value))).length
  return matched / left.length
}

function availabilityScore(
  candidate: Record<string, unknown> | null | undefined,
  team: Record<string, unknown> | null | undefined,
): number | null {
  if (!candidate || !team) return null
  const commonKeys = Object.keys(team).filter(key => key in candidate)
  if (commonKeys.length === 0) return null
  let matches = 0
  let comparedDimensions = 0
  for (const key of commonKeys) {
    const candidateValue = candidate[key]
    const teamValue = team[key]
    if (candidateValue === null || candidateValue === undefined || teamValue === null || teamValue === undefined) continue
    if (Array.isArray(candidateValue) && Array.isArray(teamValue)) {
      const shared = candidateValue.map(String).map(normalize)
      const required = teamValue.map(String).map(normalize)
      if (required.length === 0) continue
      matches += required.filter(value => shared.includes(value)).length / required.length
      comparedDimensions += 1
    } else {
      const candidateText = String(candidateValue).trim()
      const teamText = String(teamValue).trim()
      if (!candidateText || !teamText) continue
      matches += candidateText === teamText ? 1 : 0
      comparedDimensions += 1
    }
  }
  return comparedDimensions > 0 ? matches / comparedDimensions : null
}

function skillScore(candidate: MatchCandidate, requirements: TeamSkillRequirement[]): number | null {
  const skills = candidate.skills ?? []
  if (requirements.length === 0 || skills.length === 0) return null

  const skillMap = new Map(skills.map(skill => [normalize(skill.skill_name), skill.proficiency]))
  if (skillMap.size === 0) return null

  let weightedScore = 0
  let totalWeight = 0
  for (const requirement of requirements) {
    // Once a student has declared skills, an unlisted requirement is a coverage gap.
    // Completely empty profiles remain unknown rather than being treated as zero.
    const proficiency = skillMap.get(normalize(requirement.skill_name)) ?? 0
    const weight = requirement.importance === 'required' ? 2 : 1
    weightedScore += Math.min(proficiency / Math.max(requirement.min_proficiency, 1), 1) * weight
    totalWeight += weight
  }
  return totalWeight > 0 ? weightedScore / totalWeight : null
}

function roleScore(candidate: MatchCandidate, requirements: TeamSkillRequirement[]): number | null {
  const roles = candidate.preferred_roles ?? []
  const teamRoles = [...new Set(requirements.map(item => item.role_name).filter((role): role is string => Boolean(role)))]
  if (roles.length === 0 || teamRoles.length === 0) return null
  const normalizedRoles = new Set(roles.map(normalize))
  return teamRoles.some(role => normalizedRoles.has(normalize(role))) ? 1 : 0
}

export function analyseSkillGaps(
  requirements: TeamSkillRequirement[],
  memberSkills: MatchCandidate['skills'][] = [],
): SkillGap[] {
  const aggregated = new Map<string, { requirement: TeamSkillRequirement; best: number | null }>()

  for (const requirement of requirements) {
    const key = normalize(requirement.skill_name)
    const existing = aggregated.get(key)
    const best = memberSkills.flatMap(skills => skills ?? [])
      .filter(skill => normalize(skill.skill_name) === key)
      .reduce<number | null>((current, skill) => current === null ? skill.proficiency : Math.max(current, skill.proficiency), null)

    if (!existing) {
      aggregated.set(key, { requirement, best })
    } else {
      const merged = {
        ...existing,
        requirement: {
          ...existing.requirement,
          min_proficiency: Math.max(existing.requirement.min_proficiency, requirement.min_proficiency),
          importance: existing.requirement.importance === 'required' || requirement.importance === 'required' ? 'required' as const : 'preferred' as const,
          role_name: [...new Set([...(existing.requirement.role_name ?? '').split(','), ...(requirement.role_name ?? '').split(',')].map(role => role.trim()).filter(Boolean))].join(','),
        },
        best: existing.best === null ? best : best === null ? existing.best : Math.max(existing.best, best),
      }
      aggregated.set(key, merged)
    }
  }

  return [...aggregated.values()].map(({ requirement, best }) => ({
    skillName: requirement.skill_name,
    minimumProficiency: requirement.min_proficiency,
    importance: requirement.importance,
    bestTeamProficiency: best,
    covered: best !== null && best >= requirement.min_proficiency,
    suggestedRoles: requirement.role_name ? [...new Set(requirement.role_name.split(',').filter(Boolean))] : [],
  })).sort((a, b) => {
    if (a.importance !== b.importance) return a.importance === 'required' ? -1 : 1
    return a.skillName.localeCompare(b.skillName)
  })
}

export function matchCandidates(
  candidates: MatchCandidate[],
  requirements: TeamSkillRequirement[],
  teamContext?: { interests?: string[]; availability?: Record<string, unknown> },
): StudentMatchResult[] {
  return candidates.map(candidate => {
    const factors: MatchFactors = {
      skillFit: skillScore(candidate, requirements),
      interestFit: overlapScore(teamContext?.interests ?? [], candidate.interests ?? []),
      availabilityFit: availabilityScore(candidate.availability, teamContext?.availability),
      roleFit: roleScore(candidate, requirements),
    }

    let numerator = 0
    let denominator = 0
    for (const [key, weight] of Object.entries(WEIGHTS) as [keyof MatchFactors, number][]) {
      const value = factors[key]
      if (value === null) continue
      numerator += value * weight
      denominator += weight
    }

    const explanations: string[] = []
    const candidateSkills = candidate.skills ?? []
    if (candidateSkills.length > 0 && requirements.length > 0) {
      const skillMap = new Map(candidateSkills.map(skill => [normalize(skill.skill_name), skill.proficiency]))
      const required = requirements.filter(item => item.importance === 'required')
      const preferred = requirements.filter(item => item.importance === 'preferred')
      const coveredCount = (items: TeamSkillRequirement[]) => items.filter(item =>
        (skillMap.get(normalize(item.skill_name)) ?? 0) >= item.min_proficiency
      ).length
      if (required.length > 0) explanations.push(`Required skill coverage: ${coveredCount(required)} of ${required.length} at the requested level.`)
      if (preferred.length > 0) explanations.push(`Preferred skill coverage: ${coveredCount(preferred)} of ${preferred.length} at the requested level.`)
      const gaps = requirements.filter(item => (skillMap.get(normalize(item.skill_name)) ?? 0) < item.min_proficiency)
      if (gaps.length > 0) explanations.push(`Potential development areas: ${gaps.map(item => item.skill_name).slice(0, 4).join(', ')}.`)
    } else {
      explanations.push('Add skills to this profile to evaluate skill coverage.')
    }
    if (factors.interestFit !== null) explanations.push('Shared interests align with this project.')
    if (factors.availabilityFit !== null) explanations.push('Availability can be compared with the team schedule.')
    if (factors.roleFit === 1) explanations.push('Preferred roles align with the team requirements.')
    if (explanations.length === 0) explanations.push('Add profile and team details to improve this recommendation.')

    return {
      candidate,
      score: denominator > 0 ? Math.round((numerator / denominator) * 100) : 0,
      factors,
      explanations,
      contributingFactors: [factors.skillFit, factors.interestFit, factors.availabilityFit, factors.roleFit].filter(value => value !== null).length,
    }
  }).sort((a, b) => b.score - a.score || a.candidate.display_name.localeCompare(b.candidate.display_name))
}

export type { MatchCandidate, SkillGap, TeamSkillRequirement } from './matchingTypes'


/**
 * Keep skill coverage scoped to the viewer's own skills and profiles explicitly
 * marked discoverable. Missing profile rows are treated as private/unknown.
 */
export function filterSkillsVisibleToViewer<T extends { user_id: string }>(
  skills: T[],
  discoverableUserIds: Iterable<string>,
  viewerUserId: string,
): T[] {
  const discoverable = new Set(discoverableUserIds);
  return skills.filter(skill => skill.user_id === viewerUserId || discoverable.has(skill.user_id));
}
