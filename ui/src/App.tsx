import { Navigate, Route, Routes } from 'react-router-dom'
import LoginPage from './features/auth/LoginPage'
import DashboardLayout from './features/dashboard/DashboardLayout'
import OrgOnboardingPage from './features/onboarding/OrgOnboardingPage'
import UsersPage from './features/users/UsersPage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<OrgOnboardingPage />} />

      {/* Both forms of the login route render the same page — the /o/ form
          pre-fills the organization id and is the shareable one. */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/o/:organizationId/login" element={<LoginPage />} />

      {/* Everything for one organization hangs off /o/:organizationId.
          Further dashboard pages become child routes here. */}
      <Route path="/o/:organizationId" element={<DashboardLayout />}>
        <Route index element={<Navigate to="users" replace />} />
        <Route path="users" element={<UsersPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
