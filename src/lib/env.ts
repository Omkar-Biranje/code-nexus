export interface SupabaseEnv {
  url: string
  anonKey: string
}

function readEnvValue(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const trimmed = value.trim()
  if (!trimmed || trimmed === 'https://your-project-ref.supabase.co' || trimmed === 'your-anon-public-key') {
    return null
  }

  return trimmed
}

export function getSupabaseEnv(): SupabaseEnv | null {
  const url = readEnvValue(import.meta.env.VITE_SUPABASE_URL)
  const anonKey = readEnvValue(import.meta.env.VITE_SUPABASE_ANON_KEY)

  if (!url || !anonKey) {
    return null
  }

  return { url, anonKey }
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseEnv() !== null
}

export const supabaseConfigMessage =
  'This service is temporarily unavailable. Please try again later.'