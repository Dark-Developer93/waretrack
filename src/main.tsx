import { Component } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { startLoop } from '@/state/store';
import { t } from '@/i18n';
import { offerTour } from '@/state/tour';
import { unlockSound } from '@/audio/sound';
import { usePrefs, language } from '@/state/prefs';
import './styles.css';

// If anything in the page throws while rendering, say so instead of leaving a blank screen.
class Guard extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash" role="alert">
        <h1>{t('Something went wrong')}</h1>
        <p>{t('The page hit an error and stopped. Your progress is saved; reloading usually fixes it.')}</p>
        <button type="button" className="btn btn--primary" onClick={() => location.reload()}>{t('Reload')}</button>
      </div>
    );
  }
}

startLoop();
offerTour();
unlockSound();
if (import.meta.env.VITE_DEBUG) void import('./debug'); // a handle for the console and for scripted checks
// Changing the language rebuilds the whole interface, so nothing keeps text in the old one.
function Root() {
  usePrefs((p) => p.lang);
  return <Guard key={language()}><App /></Guard>;
}

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root to draw the page in');
createRoot(root).render(<Root />);
