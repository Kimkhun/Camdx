import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadGeo } from '../shared/src/geo.ts';
import { buildSeed } from '../shared/src/seed.ts';

const withDir = (csv: string | null, run: (dir: string) => void) => {
  const dir = mkdtempSync(join(tmpdir(), 'br-geo-'));
  try {
    if (csv !== null) writeFileSync(join(dir, 'dataef_admin_codes.csv'), csv);
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const real = join(import.meta.dirname, '..', 'data');
test('the downloaded DataEF file is clean: unique 8-digit codes, each inside its commune, district and province', { skip: !existsSync(join(real, 'dataef_admin_codes.csv')) && 'run npm run dataef first' }, () => {
  const geo = loadGeo(real, 'test');
  assert.equal(geo.source, 'dataef');
  assert.ok(geo.villages.length > 14000, `only ${geo.villages.length} villages`);
  for (const v of geo.villages) {
    assert.match(v.village_code, /^\d{8}$/);
    assert.ok(v.village_code.startsWith(v.commune_code) && v.commune_code.startsWith(v.district_code) && v.district_code.startsWith(v.province_code), v.village_code);
    assert.ok(v.province_name && v.district_name && v.commune_name && v.village_name, `${v.village_code} has a blank name`);
  }
  assert.equal(new Set(geo.villages.map((v) => v.village_code)).size, geo.villages.length);
  assert.equal(buildSeed(geo).births.length, 63);
  const first = geo.villages[0];
  assert.match(first.village_name_kh ?? '', /[\u1780-\u17FF]/);
  assert.match(geo.communeName(first.commune_code, 'km'), /[\u1780-\u17FF]/);
  assert.match(geo.provinceName(first.province_code, 'km'), /[\u1780-\u17FF]/);
});

test('a CSV that uses one village code twice is refused', () => {
  const csv = 'province_code,province_name,district_code,district_name,commune_code,commune_name,village_code,village_name\nP1,P,D1,D,C1,C,V1,One\nP1,P,D1,D,C1,C,V1,Two\n';
  withDir(csv, (dir) => assert.throws(() => loadGeo(dir, 'test'), /appears more than once/));
});

test('without the CSV, every code is clearly fake', () => {
  withDir(null, (dir) => {
    const geo = loadGeo(dir, 'test');
    assert.equal(geo.source, 'demo');
    assert.equal(geo.villages.every((v) => v.village_code.startsWith('DEMO-') && v.commune_code.startsWith('DEMO-')), true);
  });
});

test('a CSV with the documented columns is loaded and drives the mock data', () => {
  // Placeholder values for the test only; these are not real codes.
  const rows = ['﻿province_code,province_name_en,district_code,district_name_en,commune_code,commune_name_en,village_code,village_name_en'];
  for (const [p, c] of [['P1', 'C1'], ['P1', 'C2'], ['P2', 'C3']]) rows.push(`${p},"Province, ${p}",D-${p},District,${c},Commune ${c},${c}-V1,Village`);
  withDir(rows.join('\r\n'), (dir) => {
    const geo = loadGeo(dir, 'test');
    assert.equal(geo.source, 'dataef');
    assert.equal(geo.communeName('C2'), 'Commune C2');
    assert.equal(geo.communeName('C2', 'km'), 'Commune C2');
    assert.equal(geo.village('C3-V1')?.province_name, 'Province, P2');
    assert.deepEqual(geo.demoCommunes.map((c) => c[0].commune_code), ['C1', 'C2', 'C3']);
    assert.equal(buildSeed(geo).births.length, 63);
  });
});

test('a CSV with a missing column fails loudly', () => {
  withDir('a,b\n1,2', (dir) => assert.throws(() => loadGeo(dir, 'test'), /missing column/));
});
