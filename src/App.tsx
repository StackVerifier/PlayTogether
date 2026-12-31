import { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { LibraryPage } from './components/LibraryPage';
import { Navbar, type AppRoute } from './components/Navbar';
import { WordGamePage } from './components/word-game/WordGamePage';

export function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [libraryQuery, setLibraryQuery] = useState('');

  const handleNavigate = (nextRoute: AppRoute, searchQuery?: string) => {
    if (typeof searchQuery === 'string') {
      setLibraryQuery(searchQuery);
    } else if (nextRoute !== 'library') {
      setLibraryQuery('');
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <ErrorBoundary>
      <div className="app-shell">
        <Navbar route={route} onNavigate={handleNavigate} />

        {route === 'home' && <HomePage onNavigate={handleNavigate} />}
        {route === 'library' && (
          <LibraryPage initialQuery={libraryQuery} onNavigate={handleNavigate} />
        )}
        {route === 'word-game' && <WordGamePage onBack={() => handleNavigate('library')} />}

        <Footer onNavigate={handleNavigate} />
      </div>
    </ErrorBoundary>
  );
}

export default App;
