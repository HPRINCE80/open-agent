import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BriefingModel } from '../models/briefing.model.js';
import type { BriefingSettings } from '../models/briefing.model.js';
import { BriefingDAO } from './briefing.dao.js';

let mongoServer: MongoMemoryServer;
const dao = new BriefingDAO();

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await BriefingModel.deleteMany({});
});

describe('BriefingDAO', () => {
  it('keeps saved settings and cached results isolated by user and clears the cache after a settings update', async () => {
    const userA = new Types.ObjectId().toString();
    const userB = new Types.ObjectId().toString();
    const settingsA: BriefingSettings = { city: 'Pune', country: 'IN', sections: ['weather'] };
    const settingsB: BriefingSettings = { city: 'Delhi', country: 'IN', sections: ['news'] };
    await dao.saveSettings(userA, settingsA, 'a-settings');
    await dao.saveSettings(userB, settingsB, 'b-settings');

    await dao.saveResult(
      userA,
      'a-settings',
      'a-result',
      { sections: { weather: { data: 'Sunny' } }, summary: 'A weather summary.' },
      new Date('2027-01-02T08:00:00.000Z'),
    );

    expect((await dao.findByUser(userA))?.result?.sections.weather?.data).toBe('Sunny');
    expect((await dao.findByUser(userB))?.city).toBe('Delhi');
    expect((await dao.findByUser(userB))?.result).toBeUndefined();

    await dao.saveSettings(userA, { ...settingsA, city: 'Mumbai' }, 'a-new-settings');
    const updated = await dao.findByUser(userA);
    expect(updated?.city).toBe('Mumbai');
    expect(updated?.result).toBeUndefined();
    expect(updated?.resultKey).toBeUndefined();
  });

  it('allows only one refresh claim per minute for the same user', async () => {
    const userId = new Types.ObjectId().toString();
    const settings: BriefingSettings = { city: 'Pune', country: 'IN', sections: ['weather'] };
    await dao.saveSettings(userId, settings, 'settings');
    const now = new Date('2027-01-02T08:00:00.000Z');

    const claims = await Promise.all([
      dao.claimFetch(userId, 'settings', now),
      dao.claimFetch(userId, 'settings', now),
    ]);

    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await dao.claimFetch(userId, 'settings', new Date(now.getTime() + 60_001))).toBe(true);
  });
});
