import { describe, expect, it } from 'vitest'
import { getProfileCompletionItems, getProfileCompletionPercentage } from '../profileCompleteness'

const completeProfile = {
  displayName: 'Student',
  college: 'Engineering College',
  branch: 'CSE',
  semester: 1,
  bio: 'Learning and building useful things.',
  skillCount: 2,
  interestCount: 2,
  preferredRoleCount: 1,
  availabilityCount: 1,
}

describe('profile completion', () => {
  it('reaches 100% when all required profile details are complete', () => {
    expect(getProfileCompletionPercentage(getProfileCompletionItems(completeProfile))).toBe(100)
  })

  it('does not count GitHub or LinkedIn as required profile details', () => {
    const withoutSocialLinks = getProfileCompletionItems({
      ...completeProfile,
      githubUrl: null,
      linkedInUrl: null,
    })
    const withSocialLinks = getProfileCompletionItems({
      ...completeProfile,
      githubUrl: 'https://github.com/student',
      linkedInUrl: 'https://www.linkedin.com/in/student',
    })
    expect(withSocialLinks).toEqual(withoutSocialLinks)
    expect(getProfileCompletionPercentage(withoutSocialLinks)).toBe(100)
  })

  it('shows the required fields that remain incomplete without counting social links', () => {
    const items = getProfileCompletionItems({
      ...completeProfile,
      college: '',
      skillCount: 0,
      githubUrl: 'https://github.com/student',
    })
    expect(items.filter((item) => !item.complete).map((item) => item.key)).toEqual(['college', 'skills'])
    expect(getProfileCompletionPercentage(items)).toBe(78)
  })
})
