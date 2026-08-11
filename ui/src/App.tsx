import { Navigate, Route, Routes } from 'react-router-dom'
import OrgOnboardingPage from './features/onboarding/OrgOnboardingPage'
import WorkspacePlaceholder from './features/workspace/WorkspacePlaceholder'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<OrgOnboardingPage />} />

      {/* Everything for one organization hangs off /o/:organizationId — the
          scheme docs/api.md suggests so the login form can pre-fill it. The
          dashboard app replaces WorkspacePlaceholder here when it exists. */}
      <Route path="/o/:organizationId/*" element={<WorkspacePlaceholder />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
