import { Schema, model } from 'mongoose';
import type { Types } from 'mongoose';

export const BRIEFING_SECTIONS = ['weather', 'holiday', 'news'] as const;
export type BriefingSection = (typeof BRIEFING_SECTIONS)[number];

export interface BriefingSettings {
  city: string;
  country: string;
  sections: BriefingSection[];
}

export interface BriefingSectionResult {
  data?: string;
  error?: string;
  unavailable?: boolean;
}

export interface BriefingStoredResult {
  sections: Partial<Record<BriefingSection, BriefingSectionResult>>;
  summary?: string;
}

interface BriefingFields extends BriefingSettings {
  userId: Types.ObjectId;
  settingsKey: string;
  resultKey?: string;
  result?: BriefingStoredResult;
  resultUpdatedAt?: Date;
  lastFetchAt?: Date;
}

const briefingSchema = new Schema<BriefingFields>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    city: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    country: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    sections: {
      type: [String],
      enum: BRIEFING_SECTIONS,
      required: true,
      validate: { validator: (sections: string[]) => sections.length > 0, message: 'Choose at least one section' },
    },
    settingsKey: { type: String, required: true },
    resultKey: { type: String, select: false },
    result: { type: Schema.Types.Mixed, select: false },
    resultUpdatedAt: { type: Date, select: false },
    lastFetchAt: { type: Date, select: false },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, record) => {
        const { _id, __v, userId, settingsKey, resultKey, result, resultUpdatedAt, lastFetchAt, ...data } = record;
        void __v;
        void userId;
        void settingsKey;
        void resultKey;
        void result;
        void resultUpdatedAt;
        void lastFetchAt;
        return { ...data, id: _id.toString() };
      },
    },
  },
);

/** Mongoose model for a user's private briefing settings and cached result. */
export const BriefingModel = model('Briefing', briefingSchema);
