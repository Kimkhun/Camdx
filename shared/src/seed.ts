// Mock data only. No real people. IDs start with 000 so they are obviously fake.
import { seedUuid } from './crypto.ts';
import type { Geo } from './geo.ts';

export type IdPoor = 'poor' | 'vulnerable' | 'none';

type FamilySpec = { mother: string; father: string | null; dob: string; slot: 0 | 1 | 2; village: number; idpoor?: IdPoor; married?: boolean; idValid?: boolean; id?: string };

// Families 1-7 have no birth yet: use them for live demos. Families 8-20 already have births.
const FAMILIES: FamilySpec[] = [
  { mother: 'Chan Sreymom', father: 'Sok Vibol', dob: '1998-03-14', slot: 0, village: 0, idpoor: 'poor', id: '000100004521' },
  { mother: 'Keo Bopha', father: 'Ly Sambath', dob: '1995-07-02', slot: 0, village: 1 },
  { mother: 'Lim Sreyneang', father: 'Chhun Piseth', dob: '2000-11-23', slot: 1, village: 0 },
  { mother: 'Ouk Chantrea', father: null, dob: '1999-01-09', slot: 0, village: 2, married: false },
  { mother: 'Nhem Pisey', father: 'Roeun Makara', dob: '1993-05-30', slot: 1, village: 1 },
  { mother: 'Sar Kunthea', father: 'Mech Sophea', dob: '1997-09-18', slot: 2, village: 0 },
  { mother: 'Meas Rachana', father: 'Vann Kosal', dob: '1996-12-05', slot: 0, village: 0 },
  { mother: 'Heng Sophal', father: 'Heng Chenda', dob: '1994-02-11', slot: 0, village: 1 },
  { mother: 'Pich Sovanna', father: 'Noun Bunthoeun', dob: '1992-08-19', slot: 0, village: 2, idpoor: 'poor' },
  { mother: 'Kong Sreypov', father: 'Chea Vuthy', dob: '2001-04-27', slot: 0, village: 0, idpoor: 'vulnerable' },
  { mother: 'Ros Maly', father: 'Seng Ratanak', dob: '1990-10-03', slot: 0, village: 1 },
  { mother: 'Tep Sokunthea', father: 'Khun Dararith', dob: '1998-06-16', slot: 0, village: 2, idpoor: 'poor' },
  { mother: 'Yim Channary', father: 'Phan Sokha', dob: '1999-03-08', slot: 0, village: 0 },
  { mother: 'Mao Sreyleak', father: 'Un Chamroeun', dob: '2002-01-21', slot: 0, village: 1 },
  { mother: 'Chhim Davy', father: null, dob: '2000-07-29', slot: 0, village: 2, married: false },
  { mother: 'Ung Theary', father: 'Ngin Sopheak', dob: '1995-11-12', slot: 0, village: 0 },
  { mother: 'Seng Vanny', father: 'Long Narith', dob: '1997-04-04', slot: 0, village: 1, idValid: false, id: '000100009999' },
  { mother: 'Khiev Dalin', father: 'Sam Oudom', dob: '1991-09-25', slot: 1, village: 0 },
  { mother: 'Em Socheata', father: 'Touch Veasna', dob: '1996-02-17', slot: 1, village: 2 },
  { mother: 'Prak Nary', father: 'Hout Samnang', dob: '1994-12-30', slot: 2, village: 1 },
];

export type RegState = 'new' | 'registered' | 'waiting_for_name' | 'needs_documents';

type BirthSpec = { key: string; family: number; name: string | null; sex: 'F' | 'M'; daysAgo: number; hoursAgo?: number; weight: number; state: RegState; registeredAfter?: number; paid?: boolean };

const BIRTHS: BirthSpec[] = [
  { key: 'b01', family: 8, name: 'Heng Visal', sex: 'M', daysAgo: 24, weight: 3200, state: 'registered', registeredAfter: 5 },
  { key: 'b02', family: 9, name: 'Noun Sreynich', sex: 'F', daysAgo: 20, weight: 2950, state: 'registered', registeredAfter: 3, paid: true },
  { key: 'b03', family: 10, name: 'Chea Rithy', sex: 'M', daysAgo: 9, weight: 3100, state: 'registered', registeredAfter: 2 },
  { key: 'b04', family: 11, name: 'Seng Kalyan', sex: 'F', daysAgo: 52, weight: 3350, state: 'registered', registeredAfter: 38 },
  { key: 'b05', family: 12, name: 'Khun Sovath', sex: 'M', daysAgo: 0, hoursAgo: 5, weight: 2700, state: 'new' },
  { key: 'b06', family: 13, name: 'Phan Sreyka', sex: 'F', daysAgo: 0, hoursAgo: 4, weight: 3050, state: 'new' },
  { key: 'b07', family: 14, name: null, sex: 'F', daysAgo: 2, weight: 2900, state: 'waiting_for_name' },
  { key: 'b08', family: 15, name: 'Chhim Panha', sex: 'M', daysAgo: 3, weight: 3000, state: 'needs_documents' },
  { key: 'b09', family: 16, name: 'Ngin Sokha', sex: 'F', daysAgo: 0, hoursAgo: 3, weight: 2300, state: 'new' },
  { key: 'b10', family: 16, name: 'Ngin Sokhom', sex: 'F', daysAgo: 0, hoursAgo: 3, weight: 2250, state: 'new' },
  { key: 'b11', family: 17, name: 'Long Vicheka', sex: 'M', daysAgo: 0, hoursAgo: 2, weight: 3150, state: 'new' },
  { key: 'b12', family: 18, name: 'Sam Monyrath', sex: 'M', daysAgo: 15, weight: 3400, state: 'registered', registeredAfter: 4 },
  { key: 'b13', family: 19, name: 'Touch Leakena', sex: 'F', daysAgo: 1, weight: 3000, state: 'new' },
  { key: 'b14', family: 20, name: 'Hout Piseth', sex: 'M', daysAgo: 12, weight: 3250, state: 'registered', registeredAfter: 6 },
];

/** Calendar date in Cambodia (UTC+7). */
export const khDate = (iso: string | number | Date): string => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10);

export const newBabyRef = (birthEventId: string): string => `BR-${birthEventId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

export function buildSeed(geo: Geo, now = Date.now()) {
  const [a, b, c] = geo.demoCommunes;
  const facilities = [
    { code: 'DEMO-HF-01', name: 'Demo Referral Hospital One', province_code: a[0].province_code },
    { code: 'DEMO-HF-02', name: 'Demo Health Centre Two', province_code: c[0].province_code },
  ];

  const families = FAMILIES.map((f, i) => {
    const villages = geo.demoCommunes[f.slot];
    const village = villages[f.village % villages.length];
    return {
      national_id: f.id ?? `00010000${String(1001 + i)}`,
      mother_name: f.mother,
      mother_dob: f.dob,
      father_name: f.father,
      idpoor: f.idpoor ?? ('none' as IdPoor),
      married: f.married ?? true,
      id_valid: f.idValid ?? true,
      slot: f.slot,
      village,
    };
  });

  const births = BIRTHS.map((spec) => {
    const family = families[spec.family - 1];
    const birthEventId = seedUuid(spec.key);
    // twins (b09/b10) share the same birth time
    const bornAt = new Date(now - spec.daysAgo * 86_400_000 - (spec.hoursAgo ?? 6) * 3600_000).toISOString();
    const registeredAt = spec.registeredAfter === undefined ? null : new Date(new Date(bornAt).getTime() + spec.registeredAfter * 86_400_000).toISOString();
    const facility = facilities[family.slot === 2 ? 1 : 0];
    return {
      birth_event_id: birthEventId,
      baby_ref: newBabyRef(birthEventId),
      baby_name: spec.name,
      baby_sex: spec.sex,
      born_at: bornAt,
      dob: khDate(bornAt),
      weight_grams: spec.weight,
      state: spec.state,
      registered_at: registeredAt,
      paid: spec.paid ?? false,
      facility,
      family,
      recorded_at: new Date(new Date(bornAt).getTime() + 30 * 60_000).toISOString(),
    };
  });

  return { facilities, families, births };
}

export type Seed = ReturnType<typeof buildSeed>;
