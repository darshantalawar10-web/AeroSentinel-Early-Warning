import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { DashboardSkeleton } from '@/src/components/ui/Skeleton';

const OverviewDashboard = lazy(() =>
  import('@/src/pages/OverviewDashboard').then((m) => ({ default: m.OverviewDashboard }))
);
const RiskIntelligencePage = lazy(() =>
  import('@/src/pages/RiskIntelligencePage').then((m) => ({ default: m.RiskIntelligencePage }))
);
const RiskDetailPage = lazy(() =>
  import('@/src/pages/RiskDetailPage').then((m) => ({ default: m.RiskDetailPage }))
);
const FlightNetworkPage = lazy(() =>
  import('@/src/pages/FlightNetworkPage').then((m) => ({ default: m.FlightNetworkPage }))
);
const FlightDetailPage = lazy(() =>
  import('@/src/pages/FlightDetailPage').then((m) => ({ default: m.FlightDetailPage }))
);
const GateManagementPage = lazy(() =>
  import('@/src/pages/GateManagementPage').then((m) => ({ default: m.GateManagementPage }))
);
const WeatherMonitoringPage = lazy(() =>
  import('@/src/pages/WeatherMonitoringPage').then((m) => ({ default: m.WeatherMonitoringPage }))
);
const EventCorrelationPage = lazy(() =>
  import('@/src/pages/EventCorrelationPage').then((m) => ({ default: m.EventCorrelationPage }))
);
const ImpactAnalysisPage = lazy(() =>
  import('@/src/pages/ImpactAnalysisPage').then((m) => ({ default: m.ImpactAnalysisPage }))
);
const AnalyticsReportsPage = lazy(() =>
  import('@/src/pages/AnalyticsReportsPage').then((m) => ({ default: m.AnalyticsReportsPage }))
);
const SettingsPage = lazy(() =>
  import('@/src/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

export const AppRoutes: React.FC = () => (
  <Suspense fallback={<DashboardSkeleton />}>
    <Routes>
      <Route path="/" element={<OverviewDashboard />} />
      <Route path="/risks" element={<RiskIntelligencePage />} />
      <Route path="/risks/:id" element={<RiskDetailPage />} />
      <Route path="/flights" element={<FlightNetworkPage />} />
      <Route path="/flights/:id" element={<FlightDetailPage />} />
      <Route path="/gates" element={<GateManagementPage />} />
      <Route path="/weather" element={<WeatherMonitoringPage />} />
      <Route path="/correlation" element={<EventCorrelationPage />} />
      <Route path="/impact" element={<ImpactAnalysisPage />} />
      <Route path="/analytics" element={<AnalyticsReportsPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </Suspense>
);
