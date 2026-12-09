// Downloads Cambodia's official administrative codes from DataEF (data.mef.gov.kh, Ministry of Economy and Finance)
// and writes data/dataef_admin_codes.csv in the format shared/src/geo.ts reads.
//   npm run dataef
// Public open data, no key needed. Nothing about the user or the project is sent: only the dataset id and page number.
import { writeFileSync } from 'node:fs';

const API = process.env.DATAEF_API ?? 'https://data.mef.gov.kh/api/v1/public-datasets';
const DATASETS = {
  provinces: 'pd_66a8603700604c000123e144', // Cambodia Province List 2025
  districts: 'pd_66a8603800604c000123e145', // Cambodia District List 2025
  communes: 'pd_66a8603900604c000123e146', // Cambodia Commune List 2025
  villages: 'pd_66a8603a00604c000123e147', // Cambodia Villages List 2025
};
const PAGE_SIZE = 200; // the API's maximum
const OUT = new URL('../data/dataef_admin_codes.csv', import.meta.url);

type Row = Record<string, string>;

async function page(id: string, n: number): Promise<{ items: Row[]; total_pages: number; total_items: number }> {
  for (let attempt = 1; ; attempt++) {
    let wait = attempt * 1000;
    try {
      const res = await fetch(`${API}/${id}/json?page=${n}&page_size=${PAGE_SIZE}`, { signal: AbortSignal.timeout(30_000) });
      if (res.status === 429) wait = Number(res.headers.get('retry-after')) * 1000 || attempt * 5000; // the portal rate-limits
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (attempt >= 10) throw new Error(`${id} page ${n}: ${(e as Error).message}`);
      await sleep(wait);
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function all(name: keyof typeof DATASETS): Promise<Row[]> {
  const first = await page(DATASETS[name], 1);
  const rest: Row[][] = [];
  const pages = Array.from({ length: first.total_pages - 1 }, (_, i) => i + 2);
  for (const n of pages) {
    await sleep(400); // one page at a time, gently
    rest.push((await page(DATASETS[name], n)).items);
    if (n % 20 === 0) console.log(`  ${name}: page ${n} of ${first.total_pages}`);
  }
  const rows = [...first.items, ...rest.flat()];
  if (rows.length !== first.total_items) throw new Error(`${name}: got ${rows.length} rows, expected ${first.total_items}`);
  console.log(`${name}: ${rows.length}`);
  return rows;
}

const [provinces, districts, communes, villages] = [await all('provinces'), await all('districts'), await all('communes'), await all('villages')];
const byCode = (rows: Row[], key: string) => new Map(rows.map((r) => [r[key], r]));
const P = byCode(provinces, 'province_code');
const D = byCode(districts, 'district_code');
const C = byCode(communes, 'commune_code');

const cell = (v: string | undefined) => {
  const s = (v ?? '').trim();
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
// A registration system must never guess which village a code means, so ambiguous rows are left out
// and listed with the reason in data/dataef_excluded.csv (a data-quality report for the data owner).
const uses = new Map<string, number>();
for (const v of villages) uses.set(v.village_code, (uses.get(v.village_code) ?? 0) + 1);
const problem = (v: Row) => {
  if (!/^\d{8}$/.test(v.village_code)) return 'village code is not 8 digits';
  if ((uses.get(v.village_code) ?? 0) > 1) return `village code used by ${uses.get(v.village_code)} different villages`;
  if (!v.village_code.startsWith(v.commune_code) || !v.commune_code.startsWith(v.district_code) || !v.district_code.startsWith(v.province_code)) return 'code does not sit inside its parent code';
  if (!P.get(v.province_code)) return 'province missing from the province list';
  if (!D.get(v.district_code)) return 'district missing from the district list';
  if (!C.get(v.commune_code)) return 'commune missing from the commune list';
  return '';
};

const columns = ['province_code', 'province_name', 'district_code', 'district_name', 'commune_code', 'commune_name', 'village_code', 'village_name', 'province_name_kh', 'district_name_kh', 'commune_name_kh', 'village_name_kh'];
const line = (v: Row) => {
  const p = P.get(v.province_code), d = D.get(v.district_code), c = C.get(v.commune_code);
  return [v.province_code, p?.province_en, v.district_code, d?.district_en, v.commune_code, c?.commune_en, v.village_code, v.village_en, p?.province_kh, d?.district_kh, c?.commune_kh, v.village_kh].map(cell).join(',');
};
const sorted = [...villages].sort((a, b) => a.village_code.localeCompare(b.village_code) || a.village_en.localeCompare(b.village_en));
const good = sorted.filter((v) => !problem(v));
const bad = sorted.filter((v) => problem(v));

writeFileSync(OUT, `${columns.join(',')}\n${good.map(line).join('\n')}\n`, 'utf8');
writeFileSync(new URL('../data/dataef_excluded.csv', import.meta.url), `reason,${columns.join(',')}\n${bad.map((v) => `${cell(problem(v))},${line(v)}`).join('\n')}\n`, 'utf8');
console.log(`wrote ${good.length} villages to data/dataef_admin_codes.csv`);
console.log(`left out ${bad.length} ambiguous villages, listed with reasons in data/dataef_excluded.csv`);
