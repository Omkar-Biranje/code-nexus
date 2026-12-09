import { describe, expect, it } from 'vitest'
import { analyseSkillGaps, matchCandidates, type MatchCandidate, type TeamSkillRequirement } from '../matching'

const requirements: TeamSkillRequirement[] = [
  { skill_name: 'React', min_proficiency: 3, importance: 'required', role_name: 'Frontend developer' },
  { skill_name: 'Python', min_proficiency: 2, importance: 'required', role_name: 'AI developer' },
  { skill_name: 'Figma', min_proficiency: 2, importance: 'preferred', role_name: 'Designer' },
]

describe('skill gap analysis', () => {
  it('reports uncovered and under-covered requirements with the best known proficiency', () => {
    const result = analyseSkillGaps(requirements, [
      [{ skill_name: 'React', proficiency: 4 }],
      [{ skill_name: 'Python', proficiency: 1 }, { skill_name: 'Figma', proficiency: 3 }],
    ])
    expect(result).toEqual([
      { skillName: 'Python', minimumProficiency: 2, importance: 'required', bestTeamProficiency: 1, covered: false, suggestedRoles: ['AI developer'] },
      { skillName: 'React', minimumProficiency: 3, importance: 'required', bestTeamProficiency: 4, covered: true, suggestedRoles: ['Frontend developer'] },
      { skillName: 'Figma', minimumProficiency: 2, importance: 'preferred', bestTeamProficiency: 3, covered: true, suggestedRoles: ['Designer'] },
    ])
  })

  it('marks unknown skills as uncovered rather than pretending the team has them', () => {
    const result = analyseSkillGaps(requirements, [])
    expect(result.every(item => item.bestTeamProficiency === null && !item.covered)).toBe(true)
  })


  it('marks an undeclared requirement as a zero-level gap once the team has shared skill evidence', () => {
    const result = analyseSkillGaps(
      [{ skill_name: 'Python', min_proficiency: 2, importance: 'required' }],
      [[{ skill_name: 'React', proficiency: 3 }], []],
    )
    expect(result[0]).toMatchObject({
      skillName: 'Python',
      bestTeamProficiency: 0,
      covered: false,
    })
  })

  it('keeps coverage unknown when no teammate has shared any skill evidence', () => {
    const result = analyseSkillGaps(
      [{ skill_name: 'Python', min_proficiency: 2, importance: 'required' }],
      [[], []],
    )
    expect(result[0]).toMatchObject({
      bestTeamProficiency: null,
      covered: false,
    })
  })

  it('merges duplicate skill requirements and preserves all suggested roles', () => {
    const result = analyseSkillGaps([
      ...requirements,
      { skill_name: 'react', min_proficiency: 5, importance: 'preferred', role_name: 'UI engineer' },
    ], [[{ skill_name: 'React', proficiency: 4 }]])

    const reactGap = result.find(item => item.skillName.toLowerCase() === 'react')
    expect(reactGap?.minimumProficiency).toBe(5)
    expect(reactGap?.importance).toBe('required')
    expect(reactGap?.suggestedRoles).toEqual(['Frontend developer', 'UI engineer'])
  })
})

describe('explainable teammate matching', () => {
  it('uses skill fit and returns a breakdown rather than only a score', () => {
    const candidate: MatchCandidate = {
      user_id: 'student-1',
      display_name: 'A Student',
      preferred_roles: ['Frontend developer'],
      skills: [{ skill_name: 'React', proficiency: 4 }, { skill_name: 'Figma', proficiency: 2 }],
      interests: ['AI', 'Accessibility'],
      availability: { weekdays: ['evenings'] },
    }
    const result = matchCandidates([candidate], requirements, {
      interests: ['AI', 'Accessibility'],
      availability: { weekdays: ['evenings'] },
    })[0]

    expect(result.score).toBeGreaterThan(0)
    expect(result.factors.skillFit).not.toBeNull()
    expect(result.factors.interestFit).toBe(1)
    expect(result.factors.availabilityFit).toBe(1)
    expect(result.factors.roleFit).toBe(1)
    expect(result.explanations.length).toBeGreaterThan(0)
    expect(result.explanations.every(line => !/\d+%/.test(line))).toBe(true)
    expect(result.explanations.some(line => line.includes('Required skill coverage'))).toBe(true)
    expect(result.contributingFactors).toBe(4)
  })

  it('counts unlisted skills as coverage gaps while excluding unknown non-skill dimensions', () => {
    const candidate: MatchCandidate = {
      user_id: 'student-2',
      display_name: 'B Student',
      skills: [{ skill_name: 'React', proficiency: 3 }],
    }
    const result = matchCandidates([candidate], requirements)[0]

    expect(result.factors.skillFit).not.toBeNull()
    expect(result.factors.interestFit).toBeNull()
    expect(result.factors.availabilityFit).toBeNull()
    expect(result.factors.roleFit).toBeNull()
    expect(result.score).toBe(40)
    expect(result.explanations.length).toBeGreaterThan(0)
    expect(result.explanations.every(line => !/\d+%/.test(line))).toBe(true)
    expect(result.contributingFactors).toBe(1)
  })

  it('does not penalize missing dimensions when no useful values exist', () => {
    const candidate: MatchCandidate = { user_id: 'student-3', display_name: 'New learner' }
    const result = matchCandidates([candidate], [], undefined)[0]
    expect(result.score).toBe(0)
    expect(result.contributingFactors).toBe(0)
    expect(result.explanations[0]).toContain('Add skills to this profile')
  })

  it('excludes empty team availability preferences instead of treating them as a mismatch', () => {
    const candidate: MatchCandidate = {
      user_id: 'student-4',
      display_name: 'Available student',
      availability: { slots: ['weekends'] },
    }
    const result = matchCandidates([candidate], [], { availability: { slots: [] } })[0]
    expect(result.factors.availabilityFit).toBeNull()
    expect(result.contributingFactors).toBe(0)
  })

  it('scores an explicit availability conflict as zero', () => {
    const candidate: MatchCandidate = {
      user_id: 'student-5',
      display_name: 'Weekday student',
      availability: { slots: ['weekdays'] },
    }
    const result = matchCandidates([candidate], [], { availability: { slots: ['weekends'] } })[0]
    expect(result.factors.availabilityFit).toBe(0)
    expect(result.score).toBe(0)
    expect(result.contributingFactors).toBe(1)
  })

  it('matches case-insensitively and sorts candidates deterministically', () => {
    const candidates: MatchCandidate[] = [
      { user_id: '2', display_name: 'Zara', skills: [{ skill_name: 'react', proficiency: 2 }] },
      { user_id: '1', display_name: 'Amir', skills: [{ skill_name: 'REACT', proficiency: 3 }] },
    ]
    const result = matchCandidates(candidates, [requirements[0]])
    expect(result.map(item => item.candidate.display_name)).toEqual(['Amir', 'Zara'])
  })
})
