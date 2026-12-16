import type { HackathonRecord } from '../types/hackathon'
import { isRegistrationClosedForDisplay } from './hackathonValidation'

export type ProfileSkill = { skill_name: string; proficiency: number }
export type CompatibilityProfile = {
  branch: string | null
  semester: number | null
  country: string | null
  interests: string[] | null
  skills: ProfileSkill[]
}
export type CompatibilitySignal = {
  key: 'skills' | 'interests' | 'eligibility' | 'location'
  label: string
  weight: number
  score: number | null
  explanation: string
}
export type CompatibilityResult = {
  score: number | null
  confidence: number
  status: 'eligible' | 'not_eligible' | 'unknown'
  registration: 'open' | 'upcoming' | 'closed' | 'cancelled' | 'unknown'
  eventSkills: string[]
  sharedSkills: string[]
  missingSkills: string[]
  sharedInterests: string[]
  signals: CompatibilitySignal[]
}

export function normalizeMatchTerm(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').replace(/\s+/g, ' ')
}

// Curated aliases only: do not treat loosely similar branch names as equivalent.
function canonicalBranch(value: string): string {
  const normalized = normalizeMatchTerm(value)
  const aliases: Record<string, string> = {
    cse: 'cse',
    'computer science': 'cse',
    'computer science engineering': 'cse',
    'computer science and engineering': 'cse',
    ece: 'ece',
    'electronics and communication': 'ece',
    'electronics communication': 'ece',
    'electronics and communication engineering': 'ece',
    'electronics communication engineering': 'ece',
    eee: 'eee',
    'electrical and electronics': 'eee',
    'electrical and electronics engineering': 'eee',
    me: 'me',
    mechanical: 'me',
    'mechanical engineering': 'me',
    ise: 'ise',
    'information science': 'ise',
    'information science and engineering': 'ise',
    it: 'it',
    'information technology': 'it',
    aiml: 'aiml',
    'ai ml': 'aiml',
    'artificial intelligence and machine learning': 'aiml',
    aids: 'aids',
    'ai ds': 'aids',
    'artificial intelligence and data science': 'aids',
  }
  return aliases[normalized] ?? normalized
}

function uniqueTerms(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>()
  return values.map(value => value?.trim() ?? '').filter(Boolean).filter(value => {
    const normalized = normalizeMatchTerm(value)
    if (!normalized || seen.has(normalized)) return false
    seen.add(normalized)
    return true
  })
}

function yearNumber(value: string): number | null {
  const normalized = value.trim().toLocaleLowerCase()
  const digit = normalized.match(/\b([1-6])(?:st|nd|rd|th)?\b/)
  if (digit) return Number(digit[1])
  const names: Record<string, number> = {
    first: 1, freshman: 1, second: 2, sophomore: 2,
    third: 3, junior: 3, fourth: 4, senior: 4,
  }
  const word = Object.keys(names).find(key => new RegExp('\\b' + key + '\\b').test(normalized))
  return word ? names[word] : null
}

function registrationState(record: HackathonRecord, now: number): CompatibilityResult['registration'] {
  if (record.is_cancelled === true) return 'cancelled'
  const deadline = record.registration_deadline ? Date.parse(record.registration_deadline) : Number.NaN
  if (Number.isFinite(deadline) && isRegistrationClosedForDisplay(record.registration_deadline, new Date(now))) return 'closed'
  if (record.registration_deadline && !Number.isFinite(deadline)) return 'unknown'
  if (record.registration_start_at) {
    const start = Date.parse(record.registration_start_at)
    if (Number.isFinite(start) && start > now) return 'upcoming'
  }
  return Number.isFinite(deadline) ? 'open' : 'unknown'
}

export function calculateHackathonCompatibility(
  record: HackathonRecord,
  profile: CompatibilityProfile,
  now = Date.now(),
): CompatibilityResult {
  const eventSkills = uniqueTerms([...(record.skills ?? []), ...(record.technologies ?? [])])
  const profileSkillMap = new Map(profile.skills.map(skill => [normalizeMatchTerm(skill.skill_name), skill.proficiency]))
  const sharedSkills = eventSkills.filter(skill => profileSkillMap.has(normalizeMatchTerm(skill)))
  const missingSkills = eventSkills.filter(skill => !profileSkillMap.has(normalizeMatchTerm(skill)))
  const skillScore = eventSkills.length > 0 && profileSkillMap.size > 0
    ? Math.round(eventSkills.reduce((total, skill) => {
        const proficiency = profileSkillMap.get(normalizeMatchTerm(skill))
        if (proficiency === undefined) return total
        const selfReportedLevel = Math.max(1, Math.min(5, proficiency))
        return total + selfReportedLevel / 5
      }, 0) / eventSkills.length * 100)
    : null

  const eventInterests = uniqueTerms([...(record.themes ?? [])])
  const profileInterests = new Set((profile.interests ?? []).map(normalizeMatchTerm).filter(Boolean))
  const sharedInterests = eventInterests.filter(value => profileInterests.has(normalizeMatchTerm(value)))
  const interestScore = eventInterests.length > 0 && profileInterests.size > 0
    ? Math.round(sharedInterests.length / eventInterests.length * 100)
    : null

  const branchRules = uniqueTerms(record.eligible_branches ?? [])
  const yearRules = uniqueTerms(record.eligible_years ?? [])
  const branch = profile.branch ? normalizeMatchTerm(profile.branch) : ''
  const year = profile.semester && profile.semester > 0 ? Math.ceil(profile.semester / 2) : null
  const branchUnrestricted = branchRules.some(rule => ['all', 'all branches', 'any branch', 'any'].includes(normalizeMatchTerm(rule)))
  const yearUnrestricted = yearRules.some(rule => ['all', 'all years', 'any year', 'any'].includes(normalizeMatchTerm(rule)))
  const branchKnown = branchRules.length === 0 || branchUnrestricted || Boolean(branch)
  const yearKnown = yearRules.length === 0 || yearUnrestricted || year !== null
  const branchPass = branchRules.length === 0 || branchRules.some(rule => {
    const normalizedRule = normalizeMatchTerm(rule)
    return ['all', 'all branches', 'any branch', 'any'].includes(normalizedRule)
      || canonicalBranch(normalizedRule) === canonicalBranch(branch)
      || normalizedRule.includes(branch) || branch.includes(normalizedRule)
  })
  const yearPass = yearRules.length === 0 || yearRules.some(rule => {
    const normalizedRule = normalizeMatchTerm(rule)
    return ['all', 'all years', 'any year', 'any'].includes(normalizedRule) || yearNumber(rule) === year
  })
  const hasStructuredEligibility = branchRules.length > 0 || yearRules.length > 0
  const eligibilityScore = !hasStructuredEligibility || !branchKnown || !yearKnown
    ? null
    : branchPass && yearPass ? 100 : 0
  const status: CompatibilityResult['status'] = eligibilityScore === null
    ? 'unknown'
    : eligibilityScore === 100 ? 'eligible' : 'not_eligible'

  const mode = (record.mode ?? 'unknown').toLocaleLowerCase().replace(/[-\\s]+/g, '_')
  const profileCountry = normalizeMatchTerm(profile.country ?? '')
  const eventCountry = normalizeMatchTerm(record.country ?? '')
  let locationScore: number | null = null
  let locationExplanation = 'Location compatibility is not known from your profile and this listing.'
  if (mode === 'online') {
    locationScore = 100
    locationExplanation = 'Online participation does not require a location match.'
  } else if (mode === 'in_person' && profileCountry && eventCountry) {
    locationScore = profileCountry === eventCountry ? 100 : 0
    locationExplanation = locationScore === 100
      ? 'Your profile country matches the in-person event country.'
      : 'The in-person event is in a different country from your profile.'
  } else if (mode === 'hybrid') {
    locationExplanation = 'Hybrid participation may depend on the venue; confirm whether remote participation is available.'
  } else if ((mode === 'in_person' || mode === 'in-person') && (!profileCountry || !eventCountry)) {
    locationExplanation = 'Add your country and check the event venue to assess travel compatibility.'
  }

  const signals: CompatibilitySignal[] = [
    { key: 'skills', label: 'Skills and technologies', weight: 45, score: skillScore,
      explanation: skillScore === null
        ? 'Add skills to your profile and check whether this listing includes skill tags.'
        : sharedSkills.length
          ? 'Your listed skills and self-reported proficiency levels contribute to this estimate: ' + sharedSkills.slice(0, 5).join(', ') + (sharedSkills.length > 5 ? ' and more.' : '.')
          : 'No overlap is confirmed between your listed skills and the event tags.' },
    { key: 'interests', label: 'Interests and themes', weight: 25, score: interestScore,
      explanation: interestScore === null
        ? 'Interest fit cannot be assessed until both your profile and the listing include interests or themes.'
        : sharedInterests.length
          ? 'Shared themes: ' + sharedInterests.slice(0, 5).join(', ') + '.'
          : 'No shared theme is currently listed in your profile and the event listing.' },
    { key: 'eligibility', label: 'Branch and year eligibility', weight: 20, score: eligibilityScore,
      explanation: !hasStructuredEligibility
        ? 'The listing does not provide structured branch/year eligibility. Check its written rules manually.'
        : eligibilityScore === null
          ? 'Add your branch and semester to check the event’s structured eligibility rules.'
          : eligibilityScore === 100
            ? 'Your branch and semester match the structured eligibility fields.'
            : 'Your branch or current study year does not match a structured eligibility requirement.' },
    { key: 'location', label: 'Format and location', weight: 10, score: locationScore, explanation: locationExplanation },
  ]
  const known = signals.filter(signal => signal.score !== null)
  const weightTotal = known.reduce((sum, signal) => sum + signal.weight, 0)
  // A profile-fit score needs at least one direct profile-to-event signal.
  // Online format or eligibility alone must never create a false 100% match.
  const hasProfileMatchEvidence = skillScore !== null || interestScore !== null
  // Keep every signal's original weight. Unknown data contributes no points;
  // confidence separately communicates how much of the evidence was available.
  // Do not renormalize the denominator: doing so can reward incomplete profiles.
  const score = hasProfileMatchEvidence
    ? Math.round(known.reduce((sum, signal) => sum + (signal.score ?? 0) * signal.weight, 0) / 100)
    : null
  const registration = registrationState(record, now)

  return {
    score,
    confidence: Math.round(weightTotal / 100 * 100),
    status,
    registration,
    eventSkills,
    sharedSkills,
    missingSkills,
    sharedInterests,
    signals,
  }
}

export type CompatibilityRecommendation = 'insufficient' | 'provisional' | 'confident'

/**
 * Recommendation certainty is separate from the compatibility score.
 * Low evidence or a low fit must never be presented as a definitive match.
 */
export function getCompatibilityRecommendation(result: CompatibilityResult): CompatibilityRecommendation {
  if (result.score === null || result.confidence < 35) return 'insufficient'
  if (result.confidence < 50 || result.score < 50) return 'provisional'
  return 'confident'
}

export function isRecommendedCandidate(result: CompatibilityResult): boolean {
  return getCompatibilityRecommendation(result) !== 'insufficient'
    && result.status !== 'not_eligible'
    && result.registration !== 'closed'
    && result.registration !== 'cancelled'
}
