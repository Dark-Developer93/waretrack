import { Component, useEffect } from 'react';
import type { ReactNode } from 'react';
import { world, useUI } from '@/state/store';
import Scene from '@/scene/Scene';
import { TopBar } from '@/ui/TopBar';
import { Kpis, CamControls, Tracking, Docks } from '@/ui/Cards';
import { Detail } from '@/ui/Detail';
import { Goals, Dispatch, Incidents, Toasts, Confetti } from '@/ui/Game';
import { Rail, Shop } from '@/ui/Rail';
import { Challenges, RunCard, RunResult, RunBriefing } from '@/ui/Challenges';
import { Settings } from '@/ui/Settings';
import { Story, Career } from '@/ui/Career';
import { Lab } from '@/ui/Lab';
import { Plan } from '@/ui/Plan';
import { Schedule } from '@/ui/Schedule';
import { Crew } from '@/ui/Crew';
import { Insights, Timeline } from '@/ui/Insights';
import { Assistant } from '@/ui/Assistant';
import { Tour, TourInvite } from '@/ui/Tour';
import { foldEverything } from '@/ui/Fold';
import { t } from '@/i18n';

// If the browser can't give us WebGL, the cards still work: same data, no 3D.
class StageBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export default function App() {
  const site = world.sites[useUI((s) => s.siteIdx)] ?? world.sites[0];
  const tool = useUI((s) => s.tool);
  useUI((s) => s.epoch); // re-read `world` when it is replaced
  // H puts every card on screen away, or brings them all back (not while typing, behind a dialog or during the tour)
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key.toLowerCase() !== 'h' || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('[aria-modal="true"]') || useUI.getState().tour != null) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      foldEverything();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  return (
    <div className="app">
      <div className="stage" role="region" aria-label={t('{name} 3D yard', { name: site.name })}>
        <StageBoundary fallback={<p className="stage__fallback">{t('This browser could not start the 3D view. The cards still show the live data.')}</p>}>
          <Scene />
          <CamControls />
        </StageBoundary>
      </div>
      <TopBar />
      <main className="hud">
        <Kpis site={site} />
        <Rail site={site} />
        <div className="left">
          {tool === 'play' && (
            <>
              <RunCard />
              <Incidents site={site} />
              <Dispatch site={site} />
              <Story />
              <Goals />
            </>
          )}
          {tool === 'shop' && <Shop site={site} />}
          {tool === 'plan' && <Plan site={site} />}
          {tool === 'crew' && <Crew site={site} />}
          {tool === 'challenges' && <Challenges />}
          {tool === 'career' && <Career />}
          {tool === 'insights' && <Insights site={site} />}
          {tool === 'lab' && <Lab key={site.id} site={site} />}
          {tool === 'ask' && <Assistant site={site} />}
          {tool === 'settings' && <Settings />}
        </div>
        <TourInvite />
        <Detail site={site} />
        {tool === 'insights' ? <Timeline /> : tool === 'plan' ? <Schedule key={site.id} site={site} /> : <Tracking site={site} />}
        <Docks site={site} />
      </main>
      <Toasts />
      <RunBriefing />
      <RunResult />
      <Tour />
      <Confetti />
    </div>
  );
}
