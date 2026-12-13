export interface ProfileCompletionInput {
  displayName?: string | null;
  college?: string | null;
  branch?: string | null;
  semester?: number | null;
  bio?: string | null;
  skillCount: number;
  interestCount: number;
  preferredRoleCount: number;
  availabilityCount: number;
  githubUrl?: string | null;
  linkedInUrl?: string | null;
}

export interface ProfileCompletionItem {
  key: string;
  label: string;
  complete: boolean;
}

export function getProfileCompletionItems(input: ProfileCompletionInput): ProfileCompletionItem[] {
  return [
    { key: 'display-name', label: 'Add your display name', complete: Boolean(input.displayName?.trim()) },
    { key: 'college', label: 'Add your college', complete: Boolean(input.college?.trim()) },
    { key: 'branch', label: 'Add your branch', complete: Boolean(input.branch?.trim()) },
    { key: 'semester', label: 'Select your semester', complete: input.semester != null },
    { key: 'bio', label: 'Write a short bio', complete: Boolean(input.bio?.trim()) },
    { key: 'skills', label: 'Add at least one skill', complete: input.skillCount > 0 },
    { key: 'interests', label: 'Choose your interests', complete: input.interestCount > 0 },
    { key: 'roles', label: 'Choose your preferred team roles', complete: input.preferredRoleCount > 0 },
    { key: 'availability', label: 'Add your availability', complete: input.availabilityCount > 0 },
  ]
}

export function getProfileCompletionPercentage(items: ProfileCompletionItem[]): number {
  if (items.length === 0) return 0
  return Math.round((items.filter((item) => item.complete).length / items.length) * 100)
}
