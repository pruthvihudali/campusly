import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext(null)

export const ROLE_PRESETS = {
  faculty: {
    role: 'faculty',
    label: 'Faculty',
    badge: 'FACULTY',
    placeholderEmail: 'faculty.ece@campusly.edu',
  },
  hod: {
    role: 'hod',
    label: 'HOD',
    badge: 'HOD',
    placeholderEmail: 'hod.ece@campusly.edu',
  },
  principal: {
    role: 'principal',
    label: 'Principal',
    badge: 'PRINCIPAL',
    placeholderEmail: 'principal@campusly.edu',
  },
}

export function normalizeRoleKey(rawRole) {
  const val = String(rawRole || '').trim().toLowerCase()
  if (val === 'hod' || val === 'principal' || val === 'faculty') return val
  return 'faculty'
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [staffProfile, setStaffProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [preferredRole, setPreferredRole] = useState(() => {
    return normalizeRoleKey(localStorage.getItem('campusly_preferred_role') || 'faculty')
  })

  const verifyingLoginRef = useRef(false)

  const lookupStaffDirectory = useCallback(async (user) => {
    if (!user?.id) {
      return { staffRow: null, error: null }
    }

    const filterClause = user.email
      ? `staff_id.eq.${user.id},email.eq.${user.email}`
      : `staff_id.eq.${user.id}`

    const { data: staffRow, error } = await supabase
      .from('staff_users')
      .select('staff_id, name, email, role, branch')
      .or(filterClause)
      .limit(1)
      .maybeSingle()

    if (error) {
      return { staffRow: null, error }
    }

    if (!staffRow) {
      return { staffRow: null, error: null }
    }

    return {
      staffRow: {
        staff_id: staffRow.staff_id,
        name: staffRow.name,
        email: staffRow.email,
        role: normalizeRoleKey(staffRow.role),
        branch: staffRow.branch,
      },
      error: null,
    }
  }, [])

  const syncExistingSession = useCallback(
    async (nextSession) => {
      if (!nextSession?.user) {
        setSession(null)
        setStaffProfile(null)
        setLoading(false)
        return
      }

      const { staffRow, error } = await lookupStaffDirectory(nextSession.user)

      if (error) {
        await supabase.auth.signOut()
        setSession(null)
        setStaffProfile(null)
        setAuthError(`Directory Error (${error.code || 'DB'}): ${error.message}`)
        setLoading(false)
        return
      }

      if (!staffRow) {
        await supabase.auth.signOut()
        setSession(null)
        setStaffProfile(null)
        setAuthError('Access Denied: Account not found in staff_users directory.')
        setLoading(false)
        return
      }

      setSession(nextSession)
      setStaffProfile(staffRow)
      setLoading(false)
    },
    [lookupStaffDirectory]
  )

  useEffect(() => {
    let mounted = true

    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      if (!mounted) return
      syncExistingSession(initialSession)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted || verifyingLoginRef.current) return
      syncExistingSession(nextSession)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [syncExistingSession])

  const signInWithRole = async ({ email, password, role }) => {
    const selectedRole = normalizeRoleKey(role)
    setAuthError('')
    localStorage.setItem('campusly_preferred_role', selectedRole)
    setPreferredRole(selectedRole)

    verifyingLoginRef.current = true
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })

      if (error) {
        setAuthError(error.message)
        return { error }
      }

      const { staffRow, error: dirError } = await lookupStaffDirectory(data.user)

      if (dirError) {
        await supabase.auth.signOut()
        setSession(null)
        setStaffProfile(null)
        const msg = `Directory Error (${dirError.code || 'DB'}): ${dirError.message}`
        setAuthError(msg)
        return { error: { message: msg } }
      }

      if (!staffRow) {
        await supabase.auth.signOut()
        setSession(null)
        setStaffProfile(null)
        const msg = 'Access Denied: Account not found in staff_users directory.'
        setAuthError(msg)
        return { error: { message: msg } }
      }

      if (staffRow.role !== selectedRole) {
        await supabase.auth.signOut()
        setSession(null)
        setStaffProfile(null)
        const msg = `Role Mismatch: Registered as ${staffRow.role.toUpperCase()}, not ${selectedRole.toUpperCase()}.`
        setAuthError(msg)
        return { error: { message: msg } }
      }

      setSession(data.session)
      setStaffProfile(staffRow)
      return { data, error: null }
    } finally {
      verifyingLoginRef.current = false
    }
  }

  const sendPasswordReset = async (email) => {
    const cleanEmail = email.trim()
    if (!cleanEmail) {
      return { error: { message: 'Enter your institutional email first to reset password.' } }
    }
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail)
    return { error }
  }

  const signOut = async () => {
    setAuthError('')
    await supabase.auth.signOut()
    setSession(null)
    setStaffProfile(null)
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        staffProfile,
        loading,
        authError,
        setAuthError,
        preferredRole,
        setPreferredRole,
        signInWithRole,
        sendPasswordReset,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}
