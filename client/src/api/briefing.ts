import { request } from './client.ts';

export type BriefingSection = 'weather' | 'holiday' | 'news';

export type BriefingSettings = {
  city: string;
  country: string;
  sections: BriefingSection[];
};

export type BriefingSectionResult = {
  data?: string;
  error?: string;
  unavailable?: boolean;
};

export type BriefingResponse = {
  configured: boolean;
  settings?: BriefingSettings;
  date?: string;
  greeting?: string;
  sections?: Partial<Record<BriefingSection, BriefingSectionResult>>;
  summary?: string;
  cached?: boolean;
  rateLimited?: boolean;
};

function clientTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

/** Retrieves the user's briefing for the validated client timezone. */
export async function getBriefing(options: { refresh?: boolean; retry?: BriefingSection } = {}): Promise<BriefingResponse> {
  const params = new URLSearchParams({ timezone: clientTimezone() });
  if (options.refresh) params.set('refresh', 'true');
  if (options.retry) params.set('retry', options.retry);
  return request<BriefingResponse>(`/briefing?${params.toString()}`);
}

/** Saves the user's private location and section preferences. */
export async function saveBriefingSettings(settings: BriefingSettings): Promise<void> {
  await request<{ settings: BriefingSettings }>('/briefing', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}
