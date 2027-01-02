import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { config } from '../config/env.js';
import type { BriefingService } from '../services/briefing.service.js';

function accessToken(userId: string): string {
  return jwt.sign({ sub: userId }, config.jwtAccessSecret, { expiresIn: '1h' });
}

describe('briefing routes', () => {
  it('validates the client timezone on the server', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const service = { get: vi.fn(), saveSettings: vi.fn() } as unknown as BriefingService;
    const app = createApp({ briefingService: service });

    const response = await request(app)
      .get('/api/briefing?timezone=not-a-real-time-zone')
      .set('Authorization', `Bearer ${accessToken(userId)}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(service.get).not.toHaveBeenCalled();
  });

  it('uses the authenticated owner and validated timezone to load settings and data', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const service = {
      get: vi.fn().mockResolvedValue({ configured: false }),
      saveSettings: vi.fn().mockResolvedValue(undefined),
    } as unknown as BriefingService;
    const app = createApp({ briefingService: service });

    await request(app)
      .get('/api/briefing?timezone=Asia%2FKolkata')
      .set('Authorization', `Bearer ${accessToken(userId)}`)
      .expect(200);

    expect(service.get).toHaveBeenCalledWith(userId, 'Asia/Kolkata', {
      refresh: false,
      retry: undefined,
    });
  });

  it('validates and stores settings only for the authenticated user', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const service = {
      get: vi.fn(),
      saveSettings: vi.fn().mockResolvedValue(undefined),
    } as unknown as BriefingService;
    const app = createApp({ briefingService: service });

    await request(app)
      .put('/api/briefing')
      .set('Authorization', `Bearer ${accessToken(userId)}`)
      .send({ city: ' Pune ', country: 'IN', sections: ['weather', 'holiday'] })
      .expect(200);

    expect(service.saveSettings).toHaveBeenCalledWith(userId, {
      city: 'Pune',
      country: 'IN',
      sections: ['weather', 'holiday'],
    });
  });
});
