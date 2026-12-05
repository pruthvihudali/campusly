import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [student, setStudent] = useState(null)
  const [loading, setLoading] = useState(true)

  const fetchStudentProfile = useCallback(async (userId) => {
    if (!userId) {
      setStudent(null)
      return null
    }

    const { data, error } = await supabase
      .from('students')
      .select('usn, auth_user_id, name, branch, semester, batch, email, rfid_uid, is_deleted')
      .eq('auth_user_id', userId)
      .eq('is_deleted', false)
      .maybeSingle()

    if (error) {
      console.error('Error fetching student profile:', error)
      setStudent(null)
      return null
    }

    setStudent(data || null)
    return data || null
  }, [])

  const refreshStudent = useCallback(async () => {
    const {
      data: { session: currentSession },
    } = await supabase.auth.getSession()
    setSession(currentSession || null)
    if (currentSession?.user?.id) {
      return await fetchStudentProfile(currentSession.user.id)
    }
    setStudent(null)
    return null
  }, [fetchStudentProfile])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setSession(null)
    setStudent(null)
  }, [])

  useEffect(() => {
    let mounted = true

    const init = async () => {
      try {
        const {
          data: { session: initialSession },
        } = await supabase.auth.getSession()

        if (!mounted) return
        setSession(initialSession || null)

        if (initialSession?.user?.id) {
          await fetchStudentProfile(initialSession.user.id)
        } else {
          setStudent(null)
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }

    init()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!mounted) return
      setSession(nextSession || null)
      if (nextSession?.user?.id) {
        await fetchStudentProfile(nextSession.user.id)
      } else {
        setStudent(null)
      }
    })

    return () => {
      mounted = false
      subscription?.unsubscribe()
    }
  }, [fetchStudentProfile])

  return (
    <AuthContext.Provider value={{ session, student, loading, refreshStudent, signOut }}>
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
