import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { getSupabaseClient } from '../../lib/supabase'
import { isSupabaseConfigured } from '../../lib/env'

type AuthState = 'loading' | 'signed-in' | 'signed-out'

function RequireAuth() {
  const location = useLocation()
  const [authState, setAuthState] = useState<AuthState>(() =>
    isSupabaseConfigured() ? 'loading' : 'signed-out',
  )

  useEffect(() => {
    const supabase = getSupabaseClient()
    if (!supabase) return

    let active = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setAuthState(session ? 'signed-in' : 'signed-out')
    })

    void supabase.auth.getSession().then(({ data }) => {
      if (active) setAuthState(data.session ? 'signed-in' : 'signed-out')
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  if (authState === 'loading') {
    return (
      <div className="mx-auto flex min-h-[45vh] w-full max-w-3xl items-center justify-center px-4">
        <p role="status" className="text-sm font-medium text-[#65738B]">Checking your session…</p>
      </div>
    )
  }

  if (authState === 'signed-out') {
    const next = `${location.pathname}${location.search}`
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />
  }

  return <Outlet />
}

export default RequireAuth
