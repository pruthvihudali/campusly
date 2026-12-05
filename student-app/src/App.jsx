import React from 'react'
import { Loader2 } from 'lucide-react'
import CampuslyStudentLogo from './assets/CampuslyStudentLogo'
import LoginScreen from './components/LoginScreen'
import MobileShell from './components/MobileShell'
import { AuthProvider, useAuth } from './context/AuthContext'

function AppContent() {
  const { session, student, loading } = useAuth()

  if (loading) {
    return (
      <div className="h-dvh w-screen overflow-hidden bg-[#F4F7FB] text-[#0F172A] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-4">
          <CampuslyStudentLogo size={42} />
          <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[#64748B]">
            <Loader2 className="w-4 h-4 animate-spin text-[#0284C7]" />
            <span>Loading student workspace...</span>
          </div>
        </div>
      </div>
    )
  }

  if (session && student) {
    return <MobileShell />
  }

  return <LoginScreen />
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  )
}
