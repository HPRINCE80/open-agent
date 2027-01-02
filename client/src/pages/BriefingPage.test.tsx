import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getBriefing, saveBriefingSettings } from '../api/briefing.ts';
import type { BriefingResponse } from '../api/briefing.ts';
import { ThemeProvider } from '../theme/ThemeProvider.tsx';
import { BriefingPage } from './BriefingPage.tsx';

vi.mock('../api/briefing.ts', () => ({
  getBriefing: vi.fn(),
  saveBriefingSettings: vi.fn(),
}));

function renderPage() {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <BriefingPage />
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const successfulBriefing: BriefingResponse = {
  configured: true,
  settings: { city: 'Pune', country: 'IN', sections: ['weather', 'holiday', 'news'] },
  date: '2027-01-02',
  greeting: 'Good morning',
  summary: 'Take an umbrella and enjoy your day.',
  cached: false,
  sections: {
    weather: { data: 'Clear sky, 24°C' },
    holiday: { data: '2027-01-03 - Local Holiday' },
    news: { data: 'A new TypeScript release' },
  },
};

describe('BriefingPage', () => {
  beforeEach(() => {
    vi.mocked(getBriefing).mockReset();
    vi.mocked(saveBriefingSettings).mockReset();
    vi.mocked(getBriefing).mockResolvedValue({ configured: false });
    vi.mocked(saveBriefingSettings).mockResolvedValue();
  });

  it('shows loading before settings are known and asks for settings when none exist', async () => {
    let finishRequest: ((value: BriefingResponse) => void) | undefined;
    vi.mocked(getBriefing).mockReturnValue(
      new Promise<BriefingResponse>((resolve) => {
        finishRequest = resolve;
      }),
    );
    renderPage();

    expect(screen.getByRole('status')).toHaveTextContent('Loading your briefing');
    finishRequest?.({ configured: false });

    expect(await screen.findByRole('heading', { name: 'Set up your briefing' })).toBeInTheDocument();
    expect(screen.getByLabelText('City')).toBeInTheDocument();
    expect(screen.getByLabelText('Country')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Weather' })).toBeChecked();
  });

  it("saves chosen settings and loads the user's briefing", async () => {
    const user = userEvent.setup();
    vi.mocked(getBriefing)
      .mockResolvedValueOnce({ configured: false })
      .mockResolvedValueOnce(successfulBriefing);
    renderPage();

    await screen.findByRole('heading', { name: 'Set up your briefing' });
    await user.type(screen.getByLabelText('City'), 'Pune');
    await user.type(screen.getByLabelText('Country'), 'IN');
    await user.click(screen.getByRole('checkbox', { name: 'Next public holiday' }));
    await user.click(screen.getByRole('checkbox', { name: 'Developer news' }));
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));

    expect(saveBriefingSettings).toHaveBeenCalledWith({
      city: 'Pune',
      country: 'IN',
      sections: ['weather'],
    });
    expect(await screen.findByText('Clear sky, 24°C')).toBeInTheDocument();
  });

  it('shows the server greeting, date, summary, all selected sections, and cached state', async () => {
    vi.mocked(getBriefing).mockResolvedValue({ ...successfulBriefing, cached: true });
    renderPage();

    expect(await screen.findByText('Good morning')).toBeInTheDocument();
    expect(screen.getByText('2027-01-02')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Briefing summary' })).toHaveTextContent(
      'Take an umbrella and enjoy your day.',
    );
    expect(screen.getByText('2027-01-03 - Local Holiday')).toBeInTheDocument();
    expect(screen.getByText('A new TypeScript release')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('saved briefing');
  });

  it('shows a per-section error and retries only that failed section', async () => {
    const user = userEvent.setup();
    vi.mocked(getBriefing)
      .mockResolvedValueOnce({
        ...successfulBriefing,
        sections: {
          ...successfulBriefing.sections,
          news: { error: 'Unable to load news. Please try again.' },
        },
      })
      .mockResolvedValueOnce(successfulBriefing);
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load news');
    expect(screen.getByText('Clear sky, 24°C')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry developer news' }));

    expect(getBriefing).toHaveBeenLastCalledWith({ retry: 'news' });
    expect(await screen.findByText('A new TypeScript release')).toBeInTheDocument();
  });

  it('shows an independent retry button for every failed section', async () => {
    vi.mocked(getBriefing).mockResolvedValue({
      ...successfulBriefing,
      sections: {
        weather: { error: 'Unable to load weather. Please try again.' },
        holiday: { error: 'Unable to load holiday. Please try again.' },
        news: { error: 'Unable to load news. Please try again.' },
      },
    });
    renderPage();

    const sectionList = await screen.findByRole('region', { name: 'Briefing sections' });
    expect(within(sectionList).getAllByRole('button', { name: /^Retry / })).toHaveLength(3);
    expect(within(sectionList).getAllByRole('alert')).toHaveLength(3);
  });

  it('renders no summary when none was returned and shows missing holiday data as not available', async () => {
    vi.mocked(getBriefing).mockResolvedValue({
      ...successfulBriefing,
      summary: undefined,
      sections: {
        weather: { data: 'Cloudy' },
        holiday: { data: 'not available', unavailable: true },
        news: { data: 'A useful story' },
      },
    });
    renderPage();

    expect(await screen.findByText('not available')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Briefing summary' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry next public holiday' })).not.toBeInTheDocument();
  });

  it('offers another load attempt after the briefing request fails', async () => {
    const user = userEvent.setup();
    vi.mocked(getBriefing)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(successfulBriefing);
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load your briefing');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Clear sky, 24°C')).toBeInTheDocument();
  });

  it('explains when a refresh is rate limited', async () => {
    const user = userEvent.setup();
    vi.mocked(getBriefing)
      .mockResolvedValueOnce(successfulBriefing)
      .mockResolvedValueOnce({ ...successfulBriefing, cached: true, rateLimited: true });
    renderPage();
    await screen.findByText('Clear sky, 24°C');

    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText('Please wait a minute before fetching this briefing again.')).toBeInTheDocument();
  });

  it('keeps the settings form open and shows an error when saving fails', async () => {
    const user = userEvent.setup();
    vi.mocked(saveBriefingSettings).mockRejectedValueOnce(new Error('offline'));
    renderPage();
    await screen.findByRole('heading', { name: 'Set up your briefing' });

    await user.type(screen.getByLabelText('City'), 'Pune');
    await user.type(screen.getByLabelText('Country'), 'IN');
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save your briefing settings');
    expect(screen.getByRole('heading', { name: 'Set up your briefing' })).toBeInTheDocument();
  });

  it('requires at least one selected section before saving', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Set up your briefing' });
    await user.type(screen.getByLabelText('City'), 'Pune');
    await user.type(screen.getByLabelText('Country'), 'IN');
    await user.click(screen.getByRole('checkbox', { name: 'Weather' }));
    await user.click(screen.getByRole('checkbox', { name: 'Next public holiday' }));
    await user.click(screen.getByRole('checkbox', { name: 'Developer news' }));
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Choose at least one section');
    expect(saveBriefingSettings).not.toHaveBeenCalled();
  });
});
