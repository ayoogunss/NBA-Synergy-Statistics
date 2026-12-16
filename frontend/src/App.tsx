import { Shell } from './components/Shell';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Compare } from './pages/Compare';
import { Leaderboard } from './pages/Leaderboard';
import { TeamsList } from './pages/TeamsList';
import { lazy, Suspense } from 'react';

const TeamDetail = lazy(() => import('./pages/TeamDetail').then(module => ({ default: module.TeamDetail })));

function App() {
  return (
    <BrowserRouter>
      <Shell />
      <Routes>
        <Route path="/" element={<TeamsList />} />
        <Route path="/compare" element={<Compare />} />
        <Route path="/leaderboard" element={<Leaderboard />} />
        <Route path="/teams/:teamId" element={<Suspense fallback={<p>Loading team…</p>}><TeamDetail /></Suspense>} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;