// Mock data only. No real people. Phone numbers start with 000 so they are obviously fake.
// National ID numbers use the CamDX sandbox format (DOC-0184). Families 1-5 and 26 ARE the sandbox demo families (same name,
// Khmer name, date of birth, ID number, card status, spouse and IDPoor status as the organizer's v1.0 dataset, 2026-12-02), so the
// demo looks the same with DATA_SOURCE=local or when the sandbox is down. Every other family gets DOC-1001 upwards,
// a range the sandbox does not use (its refs stop at DOC-0245).
import { seedUuid } from './crypto.ts';
import type { Geo } from './geo.ts';

export type IdPoor = 'poor' | 'vulnerable' | 'none';
/** certificate: a marriage record exists. traditional: married by custom, no marriage record. none: not married. */
export type Marriage = 'certificate' | 'traditional' | 'none';

type FamilySpec = {
  mother: string; mother_kh: string; father: string | null; father_kh?: string | null; dob: string; slot: 0 | 1 | 2; village: number;
  idpoor?: IdPoor; marriage?: Marriage; acknowledged?: boolean; residence?: 'digital' | 'paper'; id?: string; father_id?: string;
  /** Status of the national ID card. NONE: the Ministry has no record of this number at all. */
  idStatus?: IdStatus;
};

export type IdStatus = 'VALID' | 'EXPIRED' | 'LOST' | 'NONE';

// Families 1-7 and 26 have no pre-seeded birth: use them for live demos. Families 8-25 already have births.
const FAMILIES: FamilySpec[] = [
  // The five primary sandbox demo mothers (see shared/src/sandbox/demo.ts DEMO_MOTHER_IDS).
  { mother: 'TEP Socheata', mother_kh: 'ទេព សុជាតា', father: 'MEAS Sopheak', father_kh: 'មាស សុភ័ក្ត្រ', dob: '1984-06-27', slot: 0, village: 0, idpoor: 'poor', id: 'DOC-0184', father_id: 'DOC-0185' }, // PERSON-0064
  { mother: 'PICH Socheata', mother_kh: 'ពេជ្រ សុជាតា', father: null, dob: '1985-07-11', slot: 0, village: 1, idpoor: 'poor', marriage: 'none', id: 'DOC-0194' }, // PERSON-0079
  { mother: 'KEO Sophea', mother_kh: 'កែវ សុភា', father: null, dob: '1981-01-01', slot: 1, village: 0, marriage: 'none', id: 'DOC-0002' }, // PERSON-0002
  { mother: 'SENG Raksmey', mother_kh: 'សេង រស្មី', father: 'MEAS Visal', father_kh: 'មាស វិសាល', dob: '1986-12-31', slot: 0, village: 2, idpoor: 'poor', idStatus: 'EXPIRED', id: 'DOC-0182', father_id: 'DOC-0183' }, // PERSON-0061
  { mother: 'MAO Socheata', mother_kh: 'ម៉ៅ សុជាតា', father: 'YIM Dara', father_kh: 'យឹម ដារ៉ា', dob: '1980-01-01', slot: 1, village: 1, idpoor: 'poor', idStatus: 'LOST', id: 'DOC-0001' }, // PERSON-0001
  { mother: 'Sar Kunthea', mother_kh: 'សារ គន្ធា', father: 'Mech Sophea', father_kh: 'ម៉ិច សុភា', dob: '1997-09-18', slot: 2, village: 0 },
  { mother: 'Meas Rachana', mother_kh: 'មាស រចនា', father: 'Vann Kosal', father_kh: 'វ៉ាន់ កុសល', dob: '1996-12-05', slot: 0, village: 0 },
  { mother: 'Heng Sophal', mother_kh: 'ហេង សុផល', father: 'Heng Chenda', father_kh: 'ហេង ចិន្តា', dob: '1994-02-11', slot: 0, village: 1 },
  { mother: 'Pich Sovanna', mother_kh: 'ពេជ្រ សុវណ្ណា', father: 'Noun Bunthoeun', father_kh: 'នួន ប៊ុនធឿន', dob: '1992-08-19', slot: 0, village: 2, idpoor: 'poor' },
  { mother: 'Kong Sreypov', mother_kh: 'គង់ ស្រីពៅ', father: 'Chea Vuthy', father_kh: 'ជា វុទ្ធី', dob: '2001-04-27', slot: 0, village: 0, idpoor: 'vulnerable' },
  { mother: 'Ros Maly', mother_kh: 'រស់ ម៉ាលី', father: 'Seng Ratanak', father_kh: 'សេង រតនៈ', dob: '1990-10-03', slot: 0, village: 1 },
  { mother: 'Tep Sokunthea', mother_kh: 'ទេព សុគន្ធា', father: 'Khun Dararith', father_kh: 'ឃុន ដារ៉ារិទ្ធ', dob: '1998-06-16', slot: 0, village: 2, idpoor: 'poor' },
  { mother: 'Yim Channary', mother_kh: 'យឹម ចាន់ណារី', father: 'Phan Sokha', father_kh: 'ផាន សុខា', dob: '1999-03-08', slot: 0, village: 0 },
  { mother: 'Mao Sreyleak', mother_kh: 'ម៉ៅ ស្រីលក្ខណ៍', father: 'Un Chamroeun', father_kh: 'អ៊ុន ចំរើន', dob: '2002-01-21', slot: 0, village: 1 },
  // Scenario: unmarried, father not recorded. Must not block registration.
  { mother: 'Chhim Davy', mother_kh: 'ឈឹម ដាវី', father: null, dob: '2000-07-29', slot: 0, village: 2, marriage: 'none' },
  // Scenario: twins.
  { mother: 'Ung Theary', mother_kh: 'អ៊ឹង ធារី', father: 'Ngin Sopheak', father_kh: 'ងិន សុភ័ក្ត្រ', dob: '1995-11-12', slot: 0, village: 0 },
  { mother: 'Seng Vanny', mother_kh: 'សេង វណ្ណី', father: 'Long Narith', father_kh: 'ឡុង ណារិទ្ធ', dob: '1997-04-04', slot: 0, village: 1, idStatus: 'NONE', id: 'DOC-9999' },
  { mother: 'Khiev Dalin', mother_kh: 'ខៀវ ដាលីន', father: 'Sam Oudom', father_kh: 'សំ ឧត្តម', dob: '1991-09-25', slot: 1, village: 0 },
  { mother: 'Em Socheata', mother_kh: 'អែម សុជាតា', father: 'Touch Veasna', father_kh: 'ទូច វាសនា', dob: '1996-02-17', slot: 1, village: 2 },
  { mother: 'Prak Nary', mother_kh: 'ប្រាក់ ណារី', father: 'Hout Samnang', father_kh: 'ហ៊ុត សំណាង', dob: '1994-12-30', slot: 2, village: 1 },
  // Scenario: not married, both parents confirmed the father at the hospital.
  { mother: 'Mean Sopheap', mother_kh: 'មាន សុភាព', father: 'Chhoeun Rotha', father_kh: 'ឈឿន រដ្ឋា', dob: '2001-08-08', slot: 0, village: 0, marriage: 'none', acknowledged: true },
  // Scenario: traditional wedding, no marriage record.
  { mother: 'Nuon Kanha', mother_kh: 'នួន កញ្ញា', father: 'Sorn Vichet', father_kh: 'សន វិចិត្រ', dob: '1999-10-21', slot: 0, village: 1, marriage: 'traditional' },
  // Scenario: paper-only family book. The parent uploads a photo of it.
  { mother: 'Oeun Sreypich', mother_kh: 'អឿន ស្រីពេជ្រ', father: 'Pov Sambo', father_kh: 'ពៅ សម្បូរ', dob: '1997-02-26', slot: 0, village: 2, residence: 'paper' },
  // Scenario: home birth.
  { mother: 'Hem Leakhena', mother_kh: 'ហែម លក្ខិណា', father: 'Moeun Visoth', father_kh: 'មឿន វិសុទ្ធ', dob: '1995-05-13', slot: 0, village: 0, idpoor: 'vulnerable' },
  // Scenario: 45 days old, not registered yet (grace period).
  { mother: 'Kim Sreyroth', mother_kh: 'គឹម ស្រីរ័ត្ន', father: 'Ouk Rithy', father_kh: 'អ៊ុក រិទ្ធី', dob: '1998-12-01', slot: 0, village: 1 },
  // Sandbox married couple where BOTH parents hold VALID National IDs (PERSON-0068 + PERSON-0067, CERT-3002).
  { mother: 'LY Socheata', mother_kh: 'លី សុជាតា', father: 'CHAN Vichet', father_kh: 'ចាន់ វិចិត្រ', dob: '1990-05-08', slot: 0, village: 0, id: 'DOC-0187', father_id: 'DOC-0186' },
];

export type RegState = 'new' | 'registered' | 'waiting_for_name';

type BirthSpec = {
  key: string; family: number; name: string | null; name_kh: string | null; sex: 'F' | 'M'; daysAgo: number; hoursAgo?: number; weight: number;
  state: RegState; registeredAfter?: number; paid?: boolean; place?: 'facility' | 'home'; attendant?: 'surgeon' | 'doctor' | 'midwife' | 'other';
};

const BIRTHS: BirthSpec[] = [
  { key: 'b01', family: 8, name: 'Heng Visal', name_kh: 'ហេង វិសាល', sex: 'M', daysAgo: 24, weight: 3200, state: 'registered', registeredAfter: 5 },
  { key: 'b02', family: 9, name: 'Noun Sreynich', name_kh: 'នួន ស្រីនិច', sex: 'F', daysAgo: 20, weight: 2950, state: 'registered', registeredAfter: 3, paid: true },
  { key: 'b03', family: 10, name: 'Chea Rithy', name_kh: 'ជា រិទ្ធី', sex: 'M', daysAgo: 9, weight: 3100, state: 'registered', registeredAfter: 2 },
  { key: 'b04', family: 11, name: 'Seng Kalyan', name_kh: 'សេង កល្យាណ', sex: 'F', daysAgo: 52, weight: 3350, state: 'registered', registeredAfter: 38 },
  { key: 'b05', family: 12, name: 'Khun Sovath', name_kh: 'ឃុន សុវត្ថិ', sex: 'M', daysAgo: 0, hoursAgo: 5, weight: 2700, state: 'new', attendant: 'doctor' },
  { key: 'b06', family: 13, name: 'Phan Sreyka', name_kh: 'ផាន ស្រីកា', sex: 'F', daysAgo: 0, hoursAgo: 4, weight: 3050, state: 'new' },
  { key: 'b07', family: 14, name: null, name_kh: null, sex: 'F', daysAgo: 2, weight: 2900, state: 'waiting_for_name' },
  { key: 'b08', family: 15, name: 'Chhim Panha', name_kh: 'ឈឹម បញ្ញា', sex: 'M', daysAgo: 3, weight: 3000, state: 'new' },
  { key: 'b09', family: 16, name: 'Ngin Sokha', name_kh: 'ងិន សុខា', sex: 'F', daysAgo: 0, hoursAgo: 3, weight: 2300, state: 'new', attendant: 'surgeon' },
  { key: 'b10', family: 16, name: 'Ngin Sokhom', name_kh: 'ងិន សុខុម', sex: 'F', daysAgo: 0, hoursAgo: 3, weight: 2250, state: 'new', attendant: 'surgeon' },
  { key: 'b11', family: 17, name: 'Long Vicheka', name_kh: 'ឡុង វិច្ឆិកា', sex: 'M', daysAgo: 0, hoursAgo: 2, weight: 3150, state: 'new' },
  { key: 'b12', family: 18, name: 'Sam Monyrath', name_kh: 'សំ មុនីរ័ត្ន', sex: 'M', daysAgo: 15, weight: 3400, state: 'registered', registeredAfter: 4 },
  { key: 'b13', family: 19, name: 'Touch Leakena', name_kh: 'ទូច លក្ខិណា', sex: 'F', daysAgo: 1, weight: 3000, state: 'new' },
  { key: 'b14', family: 20, name: 'Hout Piseth', name_kh: 'ហ៊ុត ពិសិដ្ឋ', sex: 'M', daysAgo: 12, weight: 3250, state: 'registered', registeredAfter: 6 },
  { key: 'b15', family: 21, name: 'Chhoeun Sovanmony', name_kh: 'ឈឿន សុវណ្ណមុនី', sex: 'F', daysAgo: 1, weight: 3080, state: 'new' },
  { key: 'b16', family: 22, name: 'Sorn Reaksa', name_kh: 'សន រក្សា', sex: 'M', daysAgo: 2, weight: 3310, state: 'new' },
  { key: 'b17', family: 23, name: 'Pov Sreyneath', name_kh: 'ពៅ ស្រីនាថ', sex: 'F', daysAgo: 3, weight: 2870, state: 'new' },
  { key: 'b18', family: 24, name: 'Moeun Chanrith', name_kh: 'មឿន ចាន់រិទ្ធ', sex: 'M', daysAgo: 1, weight: 3150, state: 'new', place: 'home', attendant: 'midwife' },
  { key: 'b19', family: 25, name: 'Ouk Bormey', name_kh: 'អ៊ុក បូរមី', sex: 'F', daysAgo: 45, weight: 3020, state: 'new' },
  { key: 'b20', family: 9, name: 'Noun Virak', name_kh: 'នួន វិរៈ', sex: 'M', daysAgo: 185, weight: 3240, state: 'registered', registeredAfter: 4 },
];

// Older, already registered births so the statistics page has numbers. Synthetic names built from common name parts.
const SURNAMES = ['Sok', 'Chan', 'Keo', 'Lim', 'Heng', 'Pich', 'Kong', 'Ros', 'Tep', 'Yim', 'Mao', 'Ung', 'Seng', 'Vong', 'Chhay', 'Nget', 'Phal', 'Soy', 'Sun', 'Prum', 'Chea'];
const SURNAMES_KH = ['សុខ', 'ចាន់', 'កែវ', 'លឹម', 'ហេង', 'ពេជ្រ', 'គង់', 'រស់', 'ទេព', 'យឹម', 'ម៉ៅ', 'អ៊ឹង', 'សេង', 'វង្ស', 'ឆាយ', 'ង៉ែត', 'ផល', 'ស៊យ', 'ស៊ុន', 'ព្រំ', 'ជា'];
const FEMALE = ['Sreyneath', 'Bopha', 'Kanika', 'Sophea', 'Raksmey', 'Chenda', 'Malis', 'Nita', 'Pisey', 'Sreyoun', 'Vanna', 'Sokha'];
const FEMALE_KH = ['ស្រីនាថ', 'បុប្ផា', 'កន្និកា', 'សុភា', 'រស្មី', 'ចិន្តា', 'ម៉ាលីស', 'នីតា', 'ពិសី', 'ស្រីអូន', 'វណ្ណា', 'សុខា'];
const MALE = ['Dara', 'Rithy', 'Sovann', 'Vuthy', 'Kosal', 'Rathana', 'Sambath', 'Visal', 'Bunna', 'Makara', 'Chanthy', 'Samnang'];
const MALE_KH = ['ដារ៉ា', 'រិទ្ធី', 'សុវណ្ណ', 'វុទ្ធី', 'កុសល', 'រតនា', 'សម្បត្តិ', 'វិសាល', 'ប៊ុនណា', 'មករា', 'ចន្ទី', 'សំណាង'];
const HISTORY = 43;

for (let i = 0; i < HISTORY; i++) {
  const married = i % 5 !== 3;
  const mIdx = i % SURNAMES.length;
  const fIdx = (i + 7) % SURNAMES.length;
  const fatherSurname = SURNAMES[fIdx];
  const fatherSurnameKh = SURNAMES_KH[fIdx];
  const mGivenIdx = i % FEMALE.length;
  const fGivenIdx = (i + 3) % MALE.length;
  FAMILIES.push({
    mother: `${SURNAMES[mIdx]} ${FEMALE[mGivenIdx]}`,
    mother_kh: `${SURNAMES_KH[mIdx]} ${FEMALE_KH[mGivenIdx]}`,
    father: married ? `${fatherSurname} ${MALE[fGivenIdx]}` : null,
    father_kh: married ? `${fatherSurnameKh} ${MALE_KH[fGivenIdx]}` : null,
    dob: `${1988 + (i % 15)}-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + ((i * 7) % 28)).padStart(2, '0')}`,
    slot: (i % 3) as 0 | 1 | 2,
    village: i % 4,
    idpoor: i % 4 === 0 ? 'poor' : i % 7 === 0 ? 'vulnerable' : 'none',
    marriage: married ? 'certificate' : 'none',
  });
  const daysAgo = 35 + ((i * 37) % 300);
  const late = i % 6 === 0;
  const sex = i % 2 ? 'M' : 'F';
  const cGivenIdx = (i + 5) % (sex === 'M' ? MALE.length : FEMALE.length);
  BIRTHS.push({
    key: `h${String(i).padStart(2, '0')}`,
    family: FAMILIES.length,
    name: `${married ? fatherSurname : SURNAMES[mIdx]} ${sex === 'M' ? MALE[cGivenIdx] : FEMALE[cGivenIdx]}`,
    name_kh: `${married ? fatherSurnameKh : SURNAMES_KH[mIdx]} ${sex === 'M' ? MALE_KH[cGivenIdx] : FEMALE_KH[cGivenIdx]}`,
    sex,
    daysAgo,
    weight: 2600 + ((i * 53) % 1200),
    state: 'registered',
    registeredAfter: late ? Math.min(45 + ((i * 13) % 200), daysAgo - 1) : 1 + ((i * 7) % 28),
    paid: i % 8 === 0, // these families are IDPoor "poor" (i % 4 === 0), so eligible
    place: i === 17 ? 'home' : 'facility',
    attendant: i % 9 === 0 ? 'doctor' : 'midwife',
  });
}

/** Calendar date in Cambodia (UTC+7). */
export const khDate = (iso: string | number | Date): string => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10);

export const newBabyRef = (birthEventId: string): string => `BR-${birthEventId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

/**
 * Tracking number of the notice of live birth (Inter-Ministerial Prakas 4772, Praka 6 and Annex 1). The real format is
 * set by the Ministry of Health's digital health database; this one is clearly a demo number.
 */
export const newTrackingNumber = (birthEventId: string, bornAt: string | Date): string =>
  `DEMO-LBN-${khDate(bornAt).replace(/-/g, '')}-${birthEventId.replace(/-/g, '').slice(8, 14).toUpperCase()}`;

const fakePhone = (n: number) => `000 000 ${String(n).padStart(3, '0')}`;

export function buildSeed(geo: Geo, now = Date.now()) {
  const [a, , c] = geo.demoCommunes;
  // Both demo facilities are public (Prakas 4772, Praka 3). Their codes are not real facility codes.
  const facilities = [
    { code: 'DEMO-HF-01', name: 'Demo Referral Hospital One', type: 'public', province_code: a[0].province_code, village_code: a[0].village_code },
    { code: 'DEMO-HF-02', name: 'Demo Health Centre Two', type: 'public', province_code: c[0].province_code, village_code: c[0].village_code },
  ];

  const families = FAMILIES.map((f, i) => {
    const villages = geo.demoCommunes[f.slot];
    const village = villages[f.village % villages.length];
    const marriage: Marriage = f.marriage ?? (f.father ? 'certificate' : 'none');
    return {
      national_id: f.id ?? `DOC-${1001 + i}`,
      mother_name: f.mother,
      mother_name_kh: f.mother_kh,
      mother_dob: f.dob,
      mother_phone: fakePhone(100 + i),
      father_name: f.father,
      father_name_kh: f.father_kh ?? null,
      father_national_id: f.father_id ?? null,
      father_phone: f.father ? fakePhone(500 + i) : null,
      idpoor: f.idpoor ?? ('none' as IdPoor),
      marriage,
      /** A marriage record exists in the civil registry. */
      married: marriage === 'certificate',
      acknowledged: f.acknowledged ?? false,
      residence: f.residence ?? 'digital',
      id_status: f.idStatus ?? ('VALID' as IdStatus),
      /** The card can prove identity: the Ministry has it and it is VALID. */
      id_valid: (f.idStatus ?? 'VALID') === 'VALID',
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
    const siblings = BIRTHS.filter((s) => s.family === spec.family && s.daysAgo === spec.daysAgo && s.hoursAgo === spec.hoursAgo).length;
    const place = spec.place ?? 'facility';
    return {
      birth_event_id: birthEventId,
      baby_ref: newBabyRef(birthEventId),
      tracking_number: newTrackingNumber(birthEventId, bornAt),
      baby_name: spec.name,
      baby_name_kh: spec.name_kh,
      baby_sex: spec.sex,
      born_at: bornAt,
      dob: khDate(bornAt),
      weight_grams: spec.weight,
      birth_type: siblings === 2 ? 'twin' : siblings === 3 ? 'triplet' : 'single',
      place_of_birth_type: place,
      place_village_code: place === 'facility' ? facility.village_code : family.village.village_code,
      attendant_type: spec.attendant ?? 'midwife',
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
