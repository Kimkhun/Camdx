import '@fontsource/noto-sans-khmer/khmer-400.css';
import '@fontsource/noto-sans-khmer/khmer-600.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import './index.css';
import Commune from './pages/Commune.tsx';
import Dashboard from './pages/Dashboard.tsx';
import Exchange from './pages/Exchange.tsx';
import Health from './pages/Health.tsx';
import Home from './pages/Home.tsx';
import Hospital from './pages/Hospital.tsx';
import Nsaf from './pages/Nsaf.tsx';
import Parent from './pages/Parent.tsx';
import Verify from './pages/Verify.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/hospital" element={<Hospital />} />
        <Route path="/commune" element={<Commune />} />
        <Route path="/nsaf" element={<Nsaf />} />
        <Route path="/health" element={<Health />} />
        <Route path="/parent" element={<Parent />} />
        <Route path="/verify" element={<Verify />} />
        <Route path="/exchange" element={<Exchange />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
