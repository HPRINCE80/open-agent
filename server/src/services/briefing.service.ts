import { tools } from '../agent/toolRegistry.js';
import { buildBriefingAgent, generateBriefingSummary } from '../agent/briefingAgent.js';
import { briefingDAO } from '../DAO/briefing.dao.js';
import type { BriefingDAO } from '../DAO/briefing.dao.js';
import type {
  BriefingSection,
  BriefingSectionResult,
  BriefingSettings,
  BriefingStoredResult,
} from '../models/briefing.model.js';
import { AppError } from '../utils/AppError.js';

const SECTION_TIMEOUT_MS = 10_000;
const RESULT_CACHE_MS = 30 * 60_000;
const BRIEFING_TOOLS = {
  weather: 'get_current_weather',
  holiday: 'public_holidays',
  news: 'hacker_news_top_stories',
} as const;

type ToolName = (typeof BRIEFING_TOOLS)[BriefingSection];
type ToolInput = Record<string, string | number>;
export type BriefingToolInvoker = (name: ToolName, input: ToolInput, signal: AbortSignal) => Promise<string>;
export type BriefingSummaryWriter = (
  sections: Partial<Record<BriefingSection, BriefingSectionResult>>,
  signal: AbortSignal,
) => Promise<string>;

export interface BriefingResponse {
  configured: boolean;
  settings?: BriefingSettings;
  date?: string;
  greeting?: string;
  sections?: Partial<Record<BriefingSection, BriefingSectionResult>>;
  summary?: string;
  cached?: boolean;
  rateLimited?: boolean;
}

interface BriefingOptions {
  refresh?: boolean;
  retry?: BriefingSection;
}

class SectionTimeoutError extends Error {
  constructor() {
    super('Briefing section timed out');
    this.name = 'SectionTimeoutError';
  }
}

function toolResultText(result: unknown): string {
  if (typeof result === 'string') return result;
  if (Array.isArray(result)) {
    const text = result.find((part): part is string => typeof part === 'string');
    if (text) return text;
  }
  if (typeof result === 'object' && result !== null && 'content' in result) {
    const content = result.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content
        .map((part) =>
          typeof part === 'object' && part !== null && 'text' in part && typeof part.text === 'string'
            ? part.text
            : '',
        )
        .join('');
    }
  }
  const serialized = JSON.stringify(result);
  if (serialized === undefined) throw new Error('The briefing tool returned no content');
  return serialized;
}

/** Calls a tool by its registered name; briefing data never uses copied API logic. */
export const invokeBriefingTool: BriefingToolInvoker = async (name, input, signal) => {
  const registeredTool = tools.find((candidate) => candidate.name === name);
  if (!registeredTool) throw new Error(`Briefing tool "${name}" is not registered`);
  const result: unknown = await registeredTool.invoke(input, { signal });
  return toolResultText(result);
};

function settingsKey(settings: BriefingSettings): string {
  return JSON.stringify({
    city: settings.city.trim(),
    country: settings.country.trim().toUpperCase(),
    sections: [...settings.sections].sort(),
  });
}

function resultKey(settingsHash: string, timezone: string): string {
  return JSON.stringify({ settingsHash, timezone });
}

function localDateAndHour(now: Date, timezone: string): { date: string; hour: number } {
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const dateValues = Object.fromEntries(dateParts.map((part) => [part.type, part.value]));
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(now),
  );
  return { date: `${dateValues.year}-${dateValues.month}-${dateValues.day}`, hour };
}

function greetingFor(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function errorResult(message: string): BriefingSectionResult {
  return { error: message };
}

function emptySections(sections: readonly BriefingSection[], message: string) {
  return Object.fromEntries(sections.map((section) => [section, errorResult(message)])) as Partial<
    Record<BriefingSection, BriefingSectionResult>
  >;
}

function isHolidayKeyMissing(error: unknown): boolean {
  return error instanceof Error && error.message.includes('Set CALENDARIFIC_API_KEY');
}

function isSectionTimeout(error: unknown): boolean {
  return error instanceof SectionTimeoutError;
}

function holidayForDate(data: string, date: string): string | undefined {
  return data
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^\d{4}-\d{2}-\d{2}\s+-\s+.+/.test(line))
    .filter((line) => line.slice(0, 10) >= date)
    .sort((left, right) => left.slice(0, 10).localeCompare(right.slice(0, 10)))[0];
}

/** Collects and caches a private morning briefing using only registered tools. */
export class BriefingService {
  constructor(
    private readonly briefings: BriefingDAO = briefingDAO,
    private readonly invokeTool: BriefingToolInvoker = invokeBriefingTool,
    private readonly writeSummary: BriefingSummaryWriter = async (sections, signal) =>
      generateBriefingSummary(buildBriefingAgent(), sections, signal),
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Saves a user's settings and invalidates the settings-scoped cached result. */
  async saveSettings(userId: string, settings: BriefingSettings): Promise<void> {
    await this.briefings.saveSettings(userId, settings, settingsKey(settings));
  }

  /** Loads settings, serves an unexpired result, or fetches the requested sections. */
  async get(userId: string, timezone: string, options: BriefingOptions = {}): Promise<BriefingResponse> {
    const record = await this.briefings.findByUser(userId);
    if (!record) return { configured: false };

    const settings: BriefingSettings = {
      city: record.city,
      country: record.country,
      sections: record.sections,
    };
    const key = resultKey(record.settingsKey, timezone);
    const now = this.now();
    const hasMatchingResult = record.resultKey === key && Boolean(record.result);
    const cachedAt = record.resultUpdatedAt?.getTime() ?? 0;
    const isFresh = hasMatchingResult && now.getTime() - cachedAt < RESULT_CACHE_MS;
    const isNewRequest = Boolean(options.refresh || options.retry);

    if (isFresh && !isNewRequest) {
      return this.response(settings, timezone, record.result!, true);
    }

    if (options.retry && !settings.sections.includes(options.retry)) {
      throw new AppError(400, 'INVALID_BRIEFING_SECTION', 'That section is not enabled in your briefing');
    }

    const retryExisting = Boolean(options.retry && hasMatchingResult);
    const claimed = await this.briefings.claimFetch(userId, record.settingsKey, now);
    if (!claimed) {
      if (hasMatchingResult) {
        return this.response(settings, timezone, record.result!, true, true);
      }
      return this.response(
        settings,
        timezone,
        { sections: emptySections(settings.sections, 'Please wait before refreshing your briefing.') },
        false,
        true,
      );
    }

    const sections = retryExisting
      ? { ...(record.result?.sections ?? {}) }
      : emptySections(settings.sections, 'This section has not loaded yet.');
    const targets = retryExisting && options.retry ? [options.retry] : [...settings.sections];
    const results = await Promise.allSettled(
      targets.map(async (section) => [section, await this.fetchSection(section, settings, timezone)] as const),
    );
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        sections[result.value[0]] = result.value[1];
      } else {
        const section = targets[index];
        if (!section) return;
        sections[section] = errorResult('Unable to load this section. Please try again.');
      }
    });

    let summary: string | undefined;
    if (Object.values(sections).some((section) => typeof section?.data === 'string')) {
      try {
        summary = await this.summarize(sections);
      } catch {
        summary = undefined;
      }
    }

    const stored: BriefingStoredResult = { sections, ...(summary ? { summary } : {}) };
    const saved = await this.briefings.saveResult(userId, record.settingsKey, key, stored, this.now());
    if (!saved) throw new AppError(409, 'BRIEFING_SETTINGS_CHANGED', 'Briefing settings changed while loading');
    return this.response(settings, timezone, stored, false);
  }

  private async fetchSection(
    section: BriefingSection,
    settings: BriefingSettings,
    timezone: string,
  ): Promise<BriefingSectionResult> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new SectionTimeoutError());
      }, SECTION_TIMEOUT_MS);
    });

    try {
      const request = this.fetchSectionData(section, settings, timezone, controller.signal);
      return await Promise.race([request, timeout]).then((data) => ({ data }));
    } catch (error) {
      if (section === 'holiday' && isHolidayKeyMissing(error)) {
        return { data: 'not available', unavailable: true };
      }
      if (isSectionTimeout(error)) {
        return errorResult('This section took longer than 10 seconds. Try again.');
      }
      return errorResult(`Unable to load ${section}. Please try again.`);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async fetchSectionData(
    section: BriefingSection,
    settings: BriefingSettings,
    timezone: string,
    signal: AbortSignal,
  ): Promise<string> {
    if (section === 'weather') {
      return this.invokeTool(BRIEFING_TOOLS.weather, { place: `${settings.city}, ${settings.country}` }, signal);
    }
    if (section === 'news') {
      return this.invokeTool(BRIEFING_TOOLS.news, { limit: 5 }, signal);
    }

    const { date } = localDateAndHour(this.now(), timezone);
    const year = Number(date.slice(0, 4));
    const currentYear = await this.invokeTool(
      BRIEFING_TOOLS.holiday,
      { country: settings.country.toUpperCase(), year },
      signal,
    );
    const upcoming = holidayForDate(currentYear, date);
    if (upcoming) return upcoming;
    const nextYear = await this.invokeTool(
      BRIEFING_TOOLS.holiday,
      { country: settings.country.toUpperCase(), year: year + 1 },
      signal,
    );
    return holidayForDate(nextYear, `${year + 1}-01-01`) ?? 'No upcoming public holidays were found.';
  }

  private async summarize(
    sections: Partial<Record<BriefingSection, BriefingSectionResult>>,
  ): Promise<string> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new SectionTimeoutError());
      }, SECTION_TIMEOUT_MS);
    });
    try {
      return await Promise.race([this.writeSummary(sections, controller.signal), timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private response(
    settings: BriefingSettings,
    timezone: string,
    result: BriefingStoredResult,
    cached: boolean,
    rateLimited = false,
  ): BriefingResponse {
    const { date, hour } = localDateAndHour(this.now(), timezone);
    return {
      configured: true,
      settings,
      date,
      greeting: greetingFor(hour),
      sections: result.sections,
      ...(result.summary ? { summary: result.summary } : {}),
      cached,
      ...(rateLimited ? { rateLimited: true } : {}),
    };
  }
}
