import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar.jsx';
import AddGear1Modal from './components/AddGear1Modal.jsx';
import TodayQueue from './pages/TodayQueue.jsx';
import Roadmap from './pages/Roadmap.jsx';
import HistoryRevisions from './pages/HistoryRevisions.jsx';
import MistakeBlogs from './pages/MistakeBlogs.jsx';
import WeeklyReview from './pages/WeeklyReview.jsx';
import { getPatternsList } from './api/client.js';

export default function App() {
  const [showAddGear1, setShowAddGear1] = useState(false);
  const [patternsList, setPatternsList] = useState([]);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const loadPatterns = async () => {
    try {
      const data = await getPatternsList();
      setPatternsList(data?.patterns || []);
    } catch {
      // Non-blocking for navbar modal autocomplete
    }
  };

  useEffect(() => {
    loadPatterns();
  }, [refreshTrigger]);

  const handleDataUpdated = () => {
    setRefreshTrigger((n) => n + 1);
  };

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-slate-950 text-slate-100">
        <Navbar onOpenAddGear1={() => setShowAddGear1(true)} />

        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <Routes>
            <Route
              path="/"
              element={
                <TodayQueue
                  refreshTrigger={refreshTrigger}
                  onPatternsUpdated={handleDataUpdated}
                />
              }
            />
            <Route
              path="/roadmap"
              element={
                <Roadmap
                  refreshTrigger={refreshTrigger}
                  onPatternsUpdated={handleDataUpdated}
                />
              }
            />
            <Route
              path="/history"
              element={
                <HistoryRevisions
                  refreshTrigger={refreshTrigger}
                  onDataUpdated={handleDataUpdated}
                />
              }
            />
            <Route
              path="/blogs"
              element={<MistakeBlogs refreshTrigger={refreshTrigger} />}
            />
            <Route
              path="/weekly"
              element={
                <WeeklyReview
                  refreshTrigger={refreshTrigger}
                  onDataUpdated={handleDataUpdated}
                />
              }
            />
          </Routes>
        </main>

        {showAddGear1 && (
          <AddGear1Modal
            patternsList={patternsList}
            onClose={() => setShowAddGear1(false)}
            onSuccess={handleDataUpdated}
          />
        )}
      </div>
    </BrowserRouter>
  );
}
