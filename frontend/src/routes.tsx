import { Route, Routes } from 'react-router'
import Layout from './components/Layout'
import AccessibilityPage from './pages/AccessibilityPage'
import AccessibilityPageHe from './pages/AccessibilityPageHe'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import NotFoundPage from './pages/NotFoundPage'
import PrivacyPage from './pages/PrivacyPage'
import SignupPage from './pages/SignupPage'
import StyleGuidePage from './pages/StyleGuidePage'
import TermsPage from './pages/TermsPage'

/** The one route tree of the app. Declarative Mode only (ADR-0001). */
export function AppRoutes() {
  return (
    <Routes>
      {/* Every page renders inside the shared layout. */}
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
    </Routes>
  )
}
