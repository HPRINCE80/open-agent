import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/client.ts';
import {
  getBriefing,
  saveBriefingSettings,
  type BriefingResponse,
  type BriefingSection,
  type BriefingSettings,
} from '../api/briefing.ts';
import { ThemeToggle } from '../components/ThemeToggle.tsx';

const cardClass = 'rounded-panel bg-surface p-6';
const sectionLabels: Record<BriefingSection, string> = {
  weather: 'Weather',
  holiday: 'Next public holiday',
  news: 'Developer news',
};
const sectionChoices: BriefingSection[] = ['weather', 'holiday', 'news'];

function requestError(
  reason: unknown,
  fallback = 'Unable to load your briefing. Please try again.',
): string {
  return reason instanceof ApiError ? reason.message : fallback;
}

export function BriefingPage() {
  const [briefing, setBriefing] = useState<BriefingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [sections, setSections] = useState<BriefingSection[]>(['weather', 'holiday', 'news']);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [actionError, setActionError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [retrying, setRetrying] = useState<BriefingSection | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');

    void getBriefing()
      .then((result) => {
        if (cancelled) return;
        setBriefing(result);
        if (result.settings) {
          setCity(result.settings.city);
          setCountry(result.settings.country);
          setSections(result.settings.sections);
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setLoadError(requestError(reason));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  function toggleSection(section: BriefingSection) {
    setSections((current) =>
      current.includes(section) ? current.filter((entry) => entry !== section) : [...current, section],
    );
    setSettingsError('');
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSettingsError('');
    if (sections.length === 0) {
      setSettingsError('Choose at least one section.');
      return;
    }
    if (sections.includes('holiday') && !/^[a-z]{2}$/i.test(country.trim())) {
      setSettingsError('Enter the two-letter country code for holiday lookups, such as IN.');
      return;
    }

    const settings: BriefingSettings = {
      city: city.trim(),
      country: country.trim(),
      sections,
    };
    setSaving(true);
    setBriefing(null);
    setActionError('');
    try {
      await saveBriefingSettings(settings);
      setEditing(false);
      setLoadAttempt((attempt) => attempt + 1);
    } catch (reason) {
      setSettingsError(requestError(reason, 'Unable to save your briefing settings. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function refreshBriefing() {
    setRefreshing(true);
    setActionError('');
    try {
      setBriefing(await getBriefing({ refresh: true }));
    } catch (reason) {
      setActionError(requestError(reason));
    } finally {
      setRefreshing(false);
    }
  }

  async function retrySection(section: BriefingSection) {
    setRetrying(section);
    setActionError('');
    try {
      setBriefing(await getBriefing({ retry: section }));
    } catch (reason) {
      setActionError(requestError(reason));
    } finally {
      setRetrying(null);
    }
  }

  const showSetup = !loading && !loadError && (!briefing?.configured || editing);

  return (
    <div className="min-h-dvh bg-background px-6 pb-16">
      <header className="mx-auto flex max-w-4xl items-center justify-between py-6">
        <Link to="/chats" className="font-medium text-accent hover:underline">
          Back to chats
        </Link>
        <ThemeToggle />
      </header>

      <main className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="font-display text-[32px] leading-tight">Your morning briefing</h1>
          <p className="mt-2 text-sm text-muted">Weather, holidays and developer stories, together.</p>
        </div>

        {loading && (
          <p role="status" className={`${cardClass} text-center text-muted`}>
            Loading your briefing…
          </p>
        )}

        {!loading && loadError && (
          <div className={`${cardClass} text-center`}>
            <p role="alert" className="text-danger">{loadError}</p>
            <button
              type="button"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              className="mt-4 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-accent-text hover:bg-accent-hover"
            >
              Try again
            </button>
          </div>
        )}

        {showSetup && (
          <form onSubmit={saveSettings} className={`${cardClass} space-y-5`}>
            <div>
              <h2 className="font-display text-xl">{briefing?.configured ? 'Change your settings' : 'Set up your briefing'}</h2>
              <p className="mt-1 text-sm text-muted">Choose a location and the updates you want to see.</p>
            </div>

            <div>
              <label htmlFor="briefing-city" className="mb-2 block text-sm font-medium">City</label>
              <input
                id="briefing-city"
                required
                maxLength={80}
                value={city}
                onChange={(event) => setCity(event.target.value)}
                className="h-12 w-full rounded-card bg-field px-4"
                placeholder="Pune"
              />
            </div>

            <div>
              <label htmlFor="briefing-country" className="mb-2 block text-sm font-medium">Country</label>
              <input
                id="briefing-country"
                required
                maxLength={80}
                value={country}
                onChange={(event) => setCountry(event.target.value)}
                className="h-12 w-full rounded-card bg-field px-4"
                placeholder="IN"
                aria-describedby="briefing-country-help"
              />
              <p id="briefing-country-help" className="mt-2 text-xs text-muted">
                Use a two-letter country code (for example, IN) if you select public holidays.
              </p>
            </div>

            <fieldset>
              <legend className="mb-3 text-sm font-medium">Sections</legend>
              <div className="flex flex-wrap gap-4">
                {sectionChoices.map((section) => (
                  <label key={section} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={sections.includes(section)}
                      onChange={() => toggleSection(section)}
                      className="size-4 accent-accent"
                    />
                    {sectionLabels[section]}
                  </label>
                ))}
              </div>
            </fieldset>

            {settingsError && <p role="alert" className="text-sm text-danger">{settingsError}</p>}
            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-accent px-6 py-3 text-sm font-medium text-accent-text hover:bg-accent-hover disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save and continue'}
              </button>
              {briefing?.configured && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setEditing(false)}
                  className="rounded-full px-5 py-3 text-sm text-muted hover:bg-hover"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        )}

        {!loading && !loadError && briefing?.configured && !editing && (
          <>
            <section className={`${cardClass} flex flex-wrap items-start justify-between gap-4`}>
              <div>
                <p className="text-sm font-medium text-accent">{briefing.greeting}</p>
                <h2 className="mt-1 font-display text-2xl">{briefing.settings?.city}, {briefing.settings?.country}</h2>
                <p className="mt-1 text-sm text-muted">{briefing.date}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void refreshBriefing()}
                  disabled={refreshing || retrying !== null}
                  className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-accent-text hover:bg-accent-hover disabled:opacity-60"
                >
                  {refreshing ? 'Refreshing…' : 'Refresh'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="rounded-full px-4 py-2.5 text-sm text-muted hover:bg-hover"
                >
                  Change settings
                </button>
              </div>
            </section>

            {briefing.cached && <p role="status" className="text-sm text-muted">Showing your saved briefing.</p>}
            {briefing.rateLimited && (
              <p role="status" className="text-sm text-muted">Please wait a minute before fetching this briefing again.</p>
            )}
            {actionError && <p role="alert" className="text-sm text-danger">{actionError}</p>}

            {briefing.summary && (
              <section className={cardClass} aria-label="Briefing summary">
                <h2 className="font-display text-xl">A note for your day</h2>
                <p className="mt-3 leading-relaxed">{briefing.summary}</p>
              </section>
            )}

            <section aria-label="Briefing sections" className="grid gap-4 md:grid-cols-2">
              {(briefing.settings?.sections ?? []).map((section) => {
                const result = briefing.sections?.[section];
                return (
                  <article key={section} className={`${cardClass} min-w-0`}>
                    <h2 className="font-display text-xl">{sectionLabels[section]}</h2>
                    {result?.error ? (
                      <>
                        <p role="alert" className="mt-3 text-sm text-danger">{result.error}</p>
                        <button
                          type="button"
                          onClick={() => void retrySection(section)}
                          disabled={refreshing || retrying !== null}
                          className="mt-4 rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-text hover:bg-accent-hover disabled:opacity-60"
                        >
                          {retrying === section ? 'Retrying…' : `Retry ${sectionLabels[section].toLowerCase()}`}
                        </button>
                      </>
                    ) : (
                      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">
                        {result?.data ?? 'No data available.'}
                      </p>
                    )}
                  </article>
                );
              })}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
