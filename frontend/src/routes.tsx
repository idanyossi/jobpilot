import { Navigate, Route, Routes } from 'react-router'
import AppHeader from './components/AppHeader'
import Layout from './components/Layout'
import AccessibilityPage from './pages/AccessibilityPage'
import AccessibilityPageHe from './pages/AccessibilityPageHe'
import DocumentFormPage from './pages/app/experience/DocumentFormPage'
import DocumentPage from './pages/app/experience/DocumentPage'
import ExperiencePage from './pages/app/ExperiencePage'
import PostingFormPage from './pages/app/postings/PostingFormPage'
import PostingPage from './pages/app/postings/PostingPage'
import PostingsPage from './pages/app/PostingsPage'
import SettingsPage from './pages/app/SettingsPage'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import NotFoundPage from './pages/NotFoundPage'
import PrivacyPage from './pages/PrivacyPage'
import SignupPage from './pages/SignupPage'
import StyleGuidePage from './pages/StyleGuidePage'
import TermsPage from './pages/TermsPage'
import RequireSession from './session/RequireSession'
import { APP_HOME } from './session/session'

/** The one route tree of the app. Declarative Mode only (ADR-0001). */
export function AppRoutes() {
  return (
    <Routes>
      {/* Every public page renders inside the shared layout. */}
      <Route element={<Layout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/accessibility" element={<AccessibilityPage />} />
        <Route path="/he/accessibility" element={<AccessibilityPageHe />} />
        {/* Development only: Vite replaces DEV with false in production builds,
            which removes the route and drops the page from the bundle. */}
        {import.meta.env.DEV && <Route path="/style-guide" element={<StyleGuidePage />} />}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      {/* Outside the layout, so the redirect happens before any page mounts
          (the guard still applies at the page it leads to). */}
      <Route path="/app" element={<Navigate to={APP_HOME} replace />} />
      {/* The signed-in app: its own header, and only for a signed-in user. */}
      <Route
        element={
          <RequireSession>
            <Layout header={<AppHeader />} />
          </RequireSession>
        }
      >
        <Route path="/app/experience" element={<ExperiencePage />} />
        <Route path="/app/experience/new" element={<DocumentFormPage mode="add" />} />
        <Route path="/app/experience/:id" element={<DocumentPage />} />
        <Route path="/app/experience/:id/replace" element={<DocumentFormPage mode="replace" />} />
        <Route path="/app/postings" element={<PostingsPage />} />
        <Route path="/app/postings/new" element={<PostingFormPage mode="add" />} />
        <Route path="/app/postings/:id" element={<PostingPage />} />
        <Route path="/app/postings/:id/edit" element={<PostingFormPage mode="edit" />} />
        <Route path="/app/settings" element={<SettingsPage />} />
        <Route path="/app/*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
