import '@fontsource/kantumruy-pro/300.css';
import '@fontsource/kantumruy-pro/400.css';
import '@fontsource/kantumruy-pro/500.css';
import '@fontsource/kantumruy-pro/600.css';
import '@fontsource/kantumruy-pro/700.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import './index.css';
import { I18nProvider } from './lib/i18n/index.tsx';
import Commune from './pages/Commune.tsx';
import Dashboard from './pages/Dashboard.tsx';
import Exchange from './pages/Exchange.tsx';
import Faq from './pages/Faq.tsx';
import Health from './pages/Health.tsx';
import Home from './pages/Home.tsx';
import Hospital from './pages/Hospital.tsx';
import HowItWorks from './pages/HowItWorks.tsx';
import Nsaf from './pages/Nsaf.tsx';
import Parent from './pages/Parent.tsx';
import Sources from './pages/Sources.tsx';
import Verify from './pages/Verify.tsx';

function AnimatedRoutes() {
  const { pathname } = useLocation();
  return (
    <div key={pathname} className="page-enter">
      <Routes>
        <Route path="/hospital" element={<Hospital />} />
        <Route path="/commune" element={<Commune />} />
        <Route path="/nsaf" element={<Nsaf />} />
        <Route path="/health" element={<Health />} />
        <Route path="/parent" element={<Parent />} />
        <Route path="/verify" element={<Verify />} />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/faq" element={<Faq />} />
        <Route path="/sources" element={<Sources />} />
        <Route path="/exchange" element={<Exchange />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <BrowserRouter>
        <AnimatedRoutes />
      </BrowserRouter>
    </I18nProvider>
  </StrictMode>,
);
