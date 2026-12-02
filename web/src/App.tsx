import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext';
import { Layout } from './components/Layout';
import { StartPage } from './pages/StartPage';
import { AgencyWindow, AgencyAdDetail } from './pages/AgencyWindow';
import { OfficialWindow } from './pages/OfficialWindow';
import { VerifyPage } from './pages/VerifyPage';
import { RoadmapPage } from './pages/RoadmapPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false },
  },
});

/** Old links (from earlier versions / bookmarks) keep working. */
function LegacyRedirect({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
}

function LegacyAdRedirect() {
  const { id } = useParams();
  return <Navigate to={`/agency/ads/${id}`} replace />;
}

function AppRoutes() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<StartPage />} />

        {/* Window 1: agencies */}
        <Route path="/agency" element={<AgencyWindow />} />
        <Route path="/agency/ads/:id" element={<AgencyAdDetail />} />

        {/* Window 2: officials */}
        <Route path="/official" element={<OfficialWindow />} />
        <Route path="/official/:section" element={<OfficialWindow />} />

        {/* Public */}
        <Route path="/verify" element={<VerifyPage />} />
        <Route path="/roadmap" element={<RoadmapPage />} />

        {/* Legacy paths */}
        <Route path="/login" element={<LegacyRedirect to="/" />} />
        <Route path="/agency/submit" element={<LegacyRedirect to="/agency" />} />
        <Route path="/agency/submissions" element={<LegacyRedirect to="/agency" />} />
        <Route path="/agency/submissions/:id" element={<LegacyAdRedirect />} />
        <Route path="/official/failed-registry" element={<LegacyRedirect to="/official/failed" />} />
        <Route path="/official/live-monitor" element={<LegacyRedirect to="/official/live" />} />
        <Route path="/official/dashboard" element={<LegacyRedirect to="/official/head" />} />
        <Route path="/admin/*" element={<LegacyRedirect to="/official/settings" />} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
