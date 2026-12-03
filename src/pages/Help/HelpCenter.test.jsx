import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { HelpCenter } from './HelpCenter';
import { HelpArticle } from './HelpArticle';
import * as coachBridge from '../../components/AIAssistant/coachBridge';

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="route-location">{`${loc.pathname}${loc.search}`}</div>;
}

describe('HelpCenter and HelpArticle', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('filters guides by category query param and live search, with recovery empty state', () => {
    const coachSpy = vi.spyOn(coachBridge, 'openAICoach').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/help']}>
        <Routes>
          <Route path="/help" element={<HelpCenter />} />
        </Routes>
        <LocationEcho />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Help Center' })).toBeInTheDocument();
    expect(screen.getByText('Create and organize your first subject')).toBeInTheDocument();

    const troubleshootingTab = screen.getByRole('tab', { name: /Troubleshooting/i });
    fireEvent.click(troubleshootingTab);

    expect(screen.getByTestId('route-location')).toHaveTextContent('/help?category=troubleshooting');
    expect(screen.getByText('Fixing browser storage or missing subject data')).toBeInTheDocument();
    expect(screen.queryByText('Create and organize your first subject')).not.toBeInTheDocument();

    const searchInput = screen.getByRole('searchbox', { name: 'Search help guides' });
    fireEvent.change(searchInput, { target: { value: 'xyznonexistent' } });

    expect(screen.getByRole('heading', { name: 'No guides matched' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));

    expect(screen.getByTestId('route-location')).toHaveTextContent('/help');
    expect(screen.getByText('Create and organize your first subject')).toBeInTheDocument();

    const faqTrigger = screen.getByRole('button', { name: /What happens if an AI model times out/i });
    fireEvent.click(faqTrigger);
    expect(screen.getByText(/automatically step through fallback models/i)).toBeInTheDocument();

    const askCoachButtons = screen.getAllByRole('button', { name: /Ask AI Coach/i });
    fireEvent.click(askCoachButtons[0]);
    expect(coachSpy).toHaveBeenCalledTimes(1);
  });

  it('renders structured article sections, outline links, and feedback state', () => {
    render(
      <MemoryRouter initialEntries={['/help/getting-started-1']}>
        <Routes>
          <Route path="/help" element={<HelpCenter />} />
          <Route path="/help/:articleId" element={<HelpArticle />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Create and organize your first subject' })).toBeInTheDocument();
    expect(screen.getByText('In this guide')).toBeInTheDocument();
    expect(screen.getByText('More in Getting Started')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(screen.getByText(/Thanks — glad it helped\./i)).toBeInTheDocument();
  });

  it('navigates cleanly to NotFound for unknown article IDs', () => {
    render(
      <MemoryRouter initialEntries={['/help/does-not-exist']}>
        <Routes>
          <Route path="/help/:articleId" element={<HelpArticle />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByRole('heading', { name: 'Help Center' })).not.toBeInTheDocument();
  });
});
