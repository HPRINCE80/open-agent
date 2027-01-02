import { BriefingModel } from '../models/briefing.model.js';
import type {
  BriefingSettings,
  BriefingStoredResult,
} from '../models/briefing.model.js';

const MINUTE_MS = 60_000;

export interface BriefingRecord extends BriefingSettings {
  userId: { toString(): string };
  settingsKey: string;
  resultKey?: string;
  result?: BriefingStoredResult;
  resultUpdatedAt?: Date;
  lastFetchAt?: Date;
}

/** Provides owner-scoped persistence for briefing settings, results, and refresh limits. */
export class BriefingDAO {
  /** Retrieves only the signed-in user's settings and private cache fields. */
  async findByUser(userId: string): Promise<BriefingRecord | null> {
    return BriefingModel.findOne({ userId })
      .select('+resultKey +result +resultUpdatedAt +lastFetchAt')
      .lean()
      .exec() as Promise<BriefingRecord | null>;
  }

  /** Saves settings and atomically invalidates all cached content. */
  async saveSettings(userId: string, settings: BriefingSettings, settingsKey: string): Promise<void> {
    await BriefingModel.findOneAndUpdate(
      { userId },
      {
        $set: { ...settings, settingsKey },
        $unset: { resultKey: 1, result: 1, resultUpdatedAt: 1 },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).exec();
  }

  /**
   * Reserves one fresh fetch per user and settings at most once per minute.
   */
  async claimFetch(
    userId: string,
    settingsKey: string,
    now: Date,
  ): Promise<boolean> {
    const cutoff = new Date(now.getTime() - MINUTE_MS);
    const saved = await BriefingModel.findOneAndUpdate(
      {
        userId,
        settingsKey,
        $or: [{ lastFetchAt: { $exists: false } }, { lastFetchAt: { $lte: cutoff } }],
      },
      { $set: { lastFetchAt: now } },
      { new: true },
    )
      .select('_id')
      .lean()
      .exec();
    return saved !== null;
  }

  /** Stores results only if the settings have not changed during the fetch. */
  async saveResult(
    userId: string,
    settingsKey: string,
    resultKey: string,
    result: BriefingStoredResult,
    updatedAt: Date,
  ): Promise<boolean> {
    const saved = await BriefingModel.updateOne(
      { userId, settingsKey },
      { $set: { resultKey, result, resultUpdatedAt: updatedAt } },
    ).exec();
    return saved.modifiedCount > 0;
  }
}

/** Shared briefing persistence adapter. */
export const briefingDAO = new BriefingDAO();
