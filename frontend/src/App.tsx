import { Routes, Route, Navigate } from 'react-router-dom';
import { AboutPage } from './routes/AboutPage';
import { ConnectionsPage } from './routes/ConnectionsPage';
import { ExplorerPage } from './routes/ExplorerPage';
import { HelpPage } from './routes/HelpPage';
import { RelationsPage } from './routes/RelationsPage';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<ConnectionsPage />} />
      {/* Relation graph for a specific (db, coll) — must be declared before the
          splat below so react-router picks it for /explorer/:host/:db/:coll/graph. */}
      <Route path="/explorer/:host/:db/:coll/graph" element={<RelationsPage />} />
      {/* Host-based shareable URL — credentials never appear in the path. */}
      <Route path="/explorer/:host/*" element={<ExplorerPage />} />
      <Route path="/help" element={<HelpPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
