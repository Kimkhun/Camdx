import type { Lang } from '../core.ts';
import { commonEn, commonKm } from './common.ts';
import { communeEn, communeKm } from './commune.ts';
import { dashboardEn, dashboardKm } from './dashboard.ts';
import { exchangeEn, exchangeKm } from './exchange.ts';
import { healthEn, healthKm } from './health.ts';
import { homeEn, homeKm } from './home.ts';
import { hospitalEn, hospitalKm } from './hospital.ts';
import { infoEn, infoKm } from './info.ts';
import { legalEn, legalKm } from './legal.ts';
import { nsafEn, nsafKm } from './nsaf.ts';
import { parentEn, parentKm } from './parent.ts';
import { verifyEn, verifyKm } from './verify.ts';

export const en = {
  ...commonEn,
  ...homeEn,
  ...infoEn,
  ...verifyEn,
  ...hospitalEn,
  ...communeEn,
  ...nsafEn,
  ...healthEn,
  ...exchangeEn,
  ...parentEn,
  ...dashboardEn,
  ...legalEn,
} as const;

export type TranslationKey = keyof typeof en;

export const km: Record<TranslationKey, string> = {
  ...commonKm,
  ...homeKm,
  ...infoKm,
  ...verifyKm,
  ...hospitalKm,
  ...communeKm,
  ...nsafKm,
  ...healthKm,
  ...exchangeKm,
  ...parentKm,
  ...dashboardKm,
  ...legalKm,
};

export const DICTIONARIES: Record<Lang, Record<TranslationKey, string>> = { en, km };
