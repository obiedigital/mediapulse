import { useEffect, useRef } from 'react';
import { Layout } from './components/Layout';
import { useData } from './state/DataContext';
import { ExecutiveSummary } from './pages/ExecutiveSummary';
import { MarketShare } from './pages/MarketShare';
import { Competitors } from './pages/Competitors';
import { Trends } from './pages/Trends';
import { DataQuality } from './pages/DataQuality';
import { Managers } from './pages/Managers';
import { Scorecard } from './pages/Scorecard';
import { Learn } from './pages/Learn';
import { History } from './pages/History';
import { OrangePortfolio } from './pages/OrangePortfolio';
import { NAV } from './components/Layout';
import { AdGallery } from './pages/AdGallery';

const PAGES = {
  summary: ExecutiveSummary,
  history: History,
  orange: OrangePortfolio,
  ads: AdGallery,
  market: MarketShare,
  competitors: Competitors,
  trends: Trends,
  quality: DataQuality,
  managers: Managers,
  scorecard: Scorecard,
  learn: Learn,
};

export function App() {
  const { url } = useData();
  const Page = PAGES[url.page];
  useEffect(() => {
    const label = NAV.find((n) => n.id === url.page)?.label ?? '';
    document.title = `${label} · Orange Botswana Media Insights`;
  }, [url.page]);
  const first = useRef(true);
  useEffect(() => {
    // Move focus to the content after navigation (not on first load) so screen readers announce the new page.
    if (first.current) { first.current = false; return; }
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [url.page]);
  return (
    <Layout>
      <Page />
    </Layout>
  );
}
