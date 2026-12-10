// Province / district / commune / village codes. Loaded from data/dataef_admin_codes.csv.
// If that file is missing we use a small, obviously fake DEMO- set. We never invent real-looking codes.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { log } from './mask.ts';

export type Village = {
  province_code: string;
  province_name: string;
  district_code: string;
  district_name: string;
  commune_code: string;
  commune_name: string;
  village_code: string;
  village_name: string;
  province_name_kh?: string;
  district_name_kh?: string;
  commune_name_kh?: string;
  village_name_kh?: string;
};

export type Geo = {
  source: 'dataef' | 'demo';
  villages: Village[];
  village(code: string): Village | undefined;
  communeName(code: string, lang?: 'km'): string;
  provinceName(code: string, lang?: 'km'): string;
  /** Three communes used by the mock data: two in one province, one preferably in another. */
  demoCommunes: [Village[], Village[], Village[]];
};

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (c === '\n') {
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else if (c !== '\r') cell += c;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

const COLUMNS = ['province_code', 'province_name', 'district_code', 'district_name', 'commune_code', 'commune_name', 'village_code', 'village_name'] as const;

function demoVillages(): Village[] {
  const communes = [
    ['DEMO-P01', 'Demo Province One', 'DEMO-D01', 'Demo District One', 'DEMO-C01', 'Demo Sangkat A'],
    ['DEMO-P01', 'Demo Province One', 'DEMO-D01', 'Demo District One', 'DEMO-C02', 'Demo Sangkat B'],
    ['DEMO-P02', 'Demo Province Two', 'DEMO-D02', 'Demo District Two', 'DEMO-C03', 'Demo Khum C'],
  ];
  return communes.flatMap(([province_code, province_name, district_code, district_name, commune_code, commune_name]) =>
    [1, 2, 3].map((n) => ({
      province_code,
      province_name,
      district_code,
      district_name,
      commune_code,
      commune_name,
      village_code: `${commune_code}-V0${n}`,
      village_name: `Demo Village ${commune_code.slice(-1)}${n}`,
    })),
  );
}

export function loadGeo(dataDir: string, service: string): Geo {
  const file = join(dataDir, 'dataef_admin_codes.csv');
  let villages: Village[] = [];
  let source: Geo['source'] = 'demo';

  if (existsSync(file)) {
    const [header, ...rows] = parseCsv(readFileSync(file, 'utf8').replace(/^﻿/, ''));
    const index = COLUMNS.map((name) => {
      const i = header.findIndex((h) => h.toLowerCase() === name || h.toLowerCase() === `${name}_en`);
      if (i < 0) throw new Error(`${file}: missing column "${name}". Expected: ${COLUMNS.join(', ')}`);
      return i;
    });
    const khColumns = ['province_name_kh', 'district_name_kh', 'commune_name_kh', 'village_name_kh'] as const;
    const khIndex = khColumns.map((name) => header.findIndex((h) => h.toLowerCase() === name));
    villages = rows.map((r) => Object.fromEntries([
      ...COLUMNS.map((name, n) => [name, r[index[n]]]),
      ...khColumns.map((name, n) => [name, r[khIndex[n]]]),
    ]) as Village);
    // A code that means two places would put a baby in the wrong village. Refuse rather than guess.
    const seen = new Set<string>();
    for (const v of villages) {
      if (seen.has(v.village_code)) throw new Error(`${file}: village code ${v.village_code} appears more than once. Use npm run dataef, which leaves ambiguous codes out.`);
      seen.add(v.village_code);
    }
    source = 'dataef';
    log(service, `admin codes: ${villages.length} villages from DataEF`);
  } else {
    log(service, `WARNING: ${file} not found. Using fake DEMO- admin codes. Add the DataEF CSV for real codes.`);
    villages = demoVillages();
  }

  const byVillage = new Map(villages.map((v) => [v.village_code, v]));
  const communes = new Map<string, Village[]>();
  for (const v of villages) communes.set(v.commune_code, [...(communes.get(v.commune_code) ?? []), v]);

  const all = [...communes.values()];
  const chosen = (process.env.DEMO_COMMUNES ?? '')
    .split(',')
    .map((c) => communes.get(c.trim()))
    .filter((c): c is Village[] => !!c);
  if (chosen.length !== 3) {
    const first = all[0];
    const sameProvince = all.find((c) => c !== first && c[0].province_code === first[0].province_code) ?? all[1];
    const otherProvince = all.find((c) => c[0].province_code !== first[0].province_code) ?? all.find((c) => c !== first && c !== sameProvince);
    chosen.splice(0, chosen.length, first, sameProvince, otherProvince!);
  }
  if (chosen.some((c) => !c)) throw new Error('admin codes need at least three communes');

  return {
    source,
    villages,
    village: (code) => byVillage.get(code),
    communeName: (code, lang) => {
      const v = communes.get(code)?.[0];
      return (lang === 'km' ? v?.commune_name_kh : '') || v?.commune_name || code;
    },
    provinceName: (code, lang) => {
      const v = villages.find((v) => v.province_code === code);
      return (lang === 'km' ? v?.province_name_kh : '') || v?.province_name || code;
    },
    demoCommunes: chosen as Geo['demoCommunes'],
  };
}
