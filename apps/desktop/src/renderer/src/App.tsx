import { QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  type Location,
} from 'react-router-dom';
import { BrandProvider } from './hooks/brand';
import { createQueryClient } from './hooks/query-client';
import { AppShell } from './layout/AppShell';
import { CalendarioScreen } from './screens/Calendario/CalendarioScreen';
import { CodaScreen } from './screens/Coda/CodaScreen';
import { DashboardScreen } from './screens/Dashboard/DashboardScreen';
import { IdeeScreen } from './screens/Idee/IdeeScreen';
import { SettingsDialog } from './screens/Impostazioni/SettingsDialog';
import { StudioScreen } from './screens/Studio/StudioScreen';
import { CaroselloScreen } from './screens/Carosello/CaroselloScreen';
import { AnalyticsScreen } from './screens/Analytics/AnalyticsScreen';
import { RecordScreen } from './screens/Registra/RecordScreen';
import { VideoScreen } from './screens/Video/VideoScreen';
import { NewsScreen } from './screens/Notizie/NewsScreen';
import { TrendScreen } from './screens/Trend/TrendScreen';
import { PianoScreen } from './screens/Piano/PianoScreen';
import { CompetitorsScreen } from './screens/Concorrenti/CompetitorsScreen';
import { TemplateScreen } from './screens/Template/TemplateScreen';
import { settingsCategoryFromPath } from './services/settings-nav';
import { ThemeProvider } from './theme/theme';

/** HashRouter: funziona sia caricando i file da disco in Electron sia dal server di Vite. */
export function App() {
  const [queryClient] = useState(createQueryClient);
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <BrandProvider>
          <HashRouter>
            <AppRoutes />
          </HashRouter>
        </BrandProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

/**
 * Le Impostazioni (`/impostazioni/<categoria>`) sono una finestra: sotto resta montata la schermata
 * da cui si è partiti, e chiudendo si torna lì.
 */
function AppRoutes() {
  const location = useLocation();
  const navigate = useNavigate();
  const category = settingsCategoryFromPath(location.pathname);
  const [screen, setScreen] = useState<Location | string>(category === undefined ? location : '/');
  if (category === undefined && screen !== location) setScreen(location);
  return (
    <Routes location={screen}>
      <Route
        element={
          <AppShell
            settings={
              category !== undefined && (
                <SettingsDialog requested={category} onClose={() => void navigate(screen)} />
              )
            }
          />
        }
      >
        <Route index element={<DashboardScreen />} />
        <Route path="idee" element={<IdeeScreen />} />
        <Route path="studio" element={<StudioScreen />} />
        <Route path="studio/:contentId" element={<StudioScreen />} />
        <Route path="calendario" element={<CalendarioScreen />} />
        <Route path="piano" element={<PianoScreen />} />
        <Route path="coda" element={<CodaScreen />} />
        <Route path="carosello" element={<CaroselloScreen />} />
        <Route path="carosello/:contentId/:variantId" element={<CaroselloScreen />} />
        <Route path="video" element={<VideoScreen />} />
        <Route path="video/:projectId" element={<VideoScreen />} />
        <Route path="registra" element={<RecordScreen />} />
        <Route path="template" element={<TemplateScreen />} />
        <Route path="analytics" element={<AnalyticsScreen />} />
        <Route path="trend" element={<TrendScreen />} />
        <Route path="notizie" element={<NewsScreen />} />
        <Route path="concorrenti" element={<CompetitorsScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
