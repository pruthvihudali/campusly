import { useEffect, useState } from 'react'
import { AuthProvider, useAuth } from './context/AuthContext'
import { MobileShell } from './components/MobileShell'
import { LoginScreen } from './components/LoginScreen'
import { AppTopBar } from './components/AppTopBar'
import { BottomDock } from './components/BottomDock'
import { TeacherDashboardView } from './components/TeacherDashboardView'
import { FacultyView } from './components/FacultyView'
import { HodView } from './components/HodView'
import { PrincipalView } from './components/PrincipalView'
import { StaffConnectView } from './components/StaffConnectView'
import { ProfileView } from './components/ProfileView'
import { CampuslyLogo } from './components/CampuslyLogo'

function AuthenticatedWorkspace() {
  const { staffProfile } = useAuth()
  const [dockTab, setDockTab] = useState('dashboard')
  const [preselectedSubjectCode, setPreselectedSubjectCode] = useState('')
  const [pendingShare, setPendingShare] = useState(null)

  useEffect(() => {
    setDockTab('dashboard')
    setPreselectedSubjectCode('')
    setPendingShare(null)
  }, [staffProfile?.role, staffProfile?.staff_id])

  const activeMode =
    (staffProfile?.role === 'hod' || staffProfile?.role === 'principal') &&
    dockTab === 'dashboard'
      ? 'Admin'
      : 'Classes'

  const handleModeChange = (mode) => {
    if (staffProfile?.role === 'hod' || staffProfile?.role === 'principal') {
      setDockTab(mode === 'Admin' ? 'dashboard' : 'classes')
    }
  }

  const handleStartAttendance = (subjectCode) => {
    setPreselectedSubjectCode(subjectCode)
    setDockTab('classes')
  }

  const handleShareSession = (reportPayload) => {
    setPendingShare(reportPayload)
    setDockTab('connect')
  }

  const renderScreen = () => {
    if (dockTab === 'profile') {
      return <ProfileView />
    }
    if (dockTab === 'connect') {
      return (
        <StaffConnectView
          pendingShare={pendingShare}
          onClearPendingShare={() => setPendingShare(null)}
        />
      )
    }
    if (dockTab === 'classes') {
      return (
        <FacultyView
          initialSubjectCode={preselectedSubjectCode}
          onShareSession={handleShareSession}
        />
      )
    }
    if (staffProfile?.role === 'hod') {
      return <HodView />
    }
    if (staffProfile?.role === 'principal') {
      return <PrincipalView />
    }
    return (
      <TeacherDashboardView
        onStartAttendance={handleStartAttendance}
        onShareSession={handleShareSession}
      />
    )
  }

  return (
    <>
      <AppTopBar
        staffProfile={staffProfile}
        activeMode={activeMode}
        onModeChange={handleModeChange}
      />
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
        {renderScreen()}
      </main>
      <BottomDock activeTab={dockTab} onSelectTab={setDockTab} />
    </>
  )
}

function AppRouter() {
  const { staffProfile, loading } = useAuth()

  if (loading) {
    return (
      <MobileShell>
        <div className="h-full w-full flex flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="animate-pulse">
            <CampuslyLogo iconOnly size="lg" />
          </div>
          <p className="font-mono text-mono-sm text-light-outline">
            Connecting Campusly v2...
          </p>
        </div>
      </MobileShell>
    )
  }

  return (
    <MobileShell>
      {staffProfile ? <AuthenticatedWorkspace /> : <LoginScreen />}
    </MobileShell>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  )
}
