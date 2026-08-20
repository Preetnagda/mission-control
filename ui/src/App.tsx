import { Navigate, Route, Routes } from 'react-router-dom'
import LoginPage from './features/auth/LoginPage'
import DashboardLayout, { DashboardIndexRedirect } from './features/dashboard/DashboardLayout'
import OrgOnboardingPage from './features/onboarding/OrgOnboardingPage'
import MissionDetailPage from './features/missions/MissionDetailPage'
import AssignmentsPage from './features/assignments/AssignmentsPage'
import CrewPage from './features/missions/CrewPage'
import EditMissionPage from './features/missions/EditMissionPage'
import FindCrewPage from './features/missions/FindCrewPage'
import MissionsPage from './features/missions/MissionsPage'
import NewMissionPage from './features/missions/NewMissionPage'
import ProfilePage from './features/profile/ProfilePage'
import SkillsPage from './features/skills/SkillsPage'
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
        <Route index element={<DashboardIndexRedirect />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="missions" element={<MissionsPage />} />
        {/* Declared before the dynamic segment so "new" is never read as an id. */}
        <Route path="missions/new" element={<NewMissionPage />} />
        <Route path="missions/:missionId" element={<MissionDetailPage />} />
        <Route path="missions/:missionId/edit" element={<EditMissionPage />} />
        <Route path="missions/:missionId/crew" element={<CrewPage />} />
        <Route path="missions/:missionId/find-crew" element={<FindCrewPage />} />
        <Route path="assignments" element={<AssignmentsPage />} />
        <Route path="skills" element={<SkillsPage />} />
        <Route path="profile" element={<ProfilePage />} />
        {/* Own skills moved onto the profile page. */}
        <Route path="my-skills" element={<Navigate to="../profile" replace />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
