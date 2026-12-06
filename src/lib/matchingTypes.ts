export type MatchSkill = {
  skill_name: string
  proficiency: number
}

export type MatchCandidate = {
  user_id: string
  display_name: string
  interests?: string[] | null
  preferred_roles?: string[] | null
  availability?: Record<string, unknown> | null
  skills?: MatchSkill[] | null
}

export type TeamSkillRequirement = {
  skill_name: string
  min_proficiency: number
  importance: 'required' | 'preferred'
  role_name?: string | null
}

export type MatchFactors = {
  skillFit: number | null
  interestFit: number | null
  availabilityFit: number | null
  roleFit: number | null
}

export type StudentMatchResult = {
  candidate: MatchCandidate
  score: number
  factors: MatchFactors
  explanations: string[]
  contributingFactors: number
}

export type SkillGap = {
  skillName: string
  minimumProficiency: number
  importance: 'required' | 'preferred'
  bestTeamProficiency: number | null
  covered: boolean
  suggestedRoles: string[]
}
