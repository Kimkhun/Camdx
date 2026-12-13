// Ministry of Interior / commune civil registry: registrar portal, parent portal, public verifier.
// Every route checks the session and the scope on the server. The UI is never trusted.
import { randomInt, randomUUID } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { sessionKit, staffAuth } from '../../../shared/src/auth.ts';
import type { Session } from '../../../shared/src/auth.ts';
import { canonical, sha256 } from '../../../shared/src/crypto.ts';
import type { Db } from '../../../shared/src/db.ts';
import type { Geo } from '../../../shared/src/geo.ts';
import { HttpError, demoMode, limit, rateLimiter, uuidParam } from '../../../shared/src/http.ts';
import { readAccessLog, recordAccess } from '../../../shared/src/member.ts';
import type { CallOptions, CallResult } from '../../../shared/src/member.ts';
import { maskId } from '../../../shared/src/mask.ts';
import { decodeCertificate, encodeCertificate } from '../../../shared/src/qr.ts';
import { ACCEPTED, CATEGORIES, NATIONALITIES, PATERNITY_BASES, checklist, childNationality, defaultPaternity, paternityOptions, registrationType, workStatus } from '../../../shared/src/legal.ts';
import type { ChecklistInput, ChecklistRow, Nationality, RegistrationType } from '../../../shared/src/legal.ts';
import { khDate } from '../../../shared/src/seed.ts';
import { NATIONAL_ID_PATTERN } from '../../../shared/src/sandbox/mapping.ts';
import type { SandboxCache } from '../../../shared/src/sandbox/cache.ts';
import { demoParents } from '../../../shared/src/sandbox/demo.ts';
import { sandboxFacts } from '../../../shared/src/sandbox/facts.ts';
import { fullAreaAddress, resolveFamilyLinks } from '../../../shared/src/sandbox/family-links.ts';
import { birthRegistered } from '../../../shared/src/event.ts';
import { birthServiceRequirements, sandboxChecklist } from '../../../shared/src/sandbox/checklist.ts';
import type { CivilRecord, Residence } from '../../../shared/src/sandbox/types.ts';

export type RegistryDeps = {
  db: Db;
  geo: Geo;
  call: (service: string, payload: object, options: CallOptions) => Promise<CallResult>;
  certificateKey: KeyObject;
  certificatePublicKey: KeyObject;
  sandbox?: SandboxCache;
  /** This system's member id, for the source_id of its event envelopes. */
  memberId?: string;
};

export const REGISTRAR = 'Commune registrar';
/** How long the simulated district registrar takes to send back a UIC. */
const UIC_DELAY_MS = 600;

/** The facts the document checklist is worked out from (shared/src/legal.ts). */
/** The registry's view of the organizer's sandbox, set by registryRoutes(). Absent in unit tests and local mode. */
let sandboxRef: SandboxCache | undefined;

/** The sandbox's MOI facts for this mother (marriage, residence), or null when she is not in the sandbox. */
function moiFacts(nationalId: string) {
  if (!sandboxRef?.active()) return null;
  const doc = sandboxRef.nationalIdDocument(nationalId);
  return doc ? sandboxFacts(sandboxRef.data(), doc.person_id) : null;
}

export async function recordFacts(db: Db, r: any): Promise<ChecklistInput> {
  const has = async (table: string) => (await db.query(`SELECT 1 FROM ${table} WHERE mother_national_id=$1`, [r.mother_national_id])).rows.length > 0;
  // Our own registry first; otherwise the CamDX sandbox's MOI records, so both checklists agree.
  const moi = r.mother_national_id ? moiFacts(r.mother_national_id) : null;
  const marriageHere = await has('marriage_certificates');
  const residenceHere = await has('residence_records');
  const uploads = r.birth_event_id
    ? (await db.query('SELECT category, document_type, status FROM document_uploads WHERE birth_event_id=$1', [r.birth_event_id])).rows
    : [];
  return {
    facility_notice: true, // every record here arrived as a health facility's notice of live birth
    mother_id_verified: r.mother_id_verified,
    father_name: r.father_name ?? r.father_name_kh,
    marriage_record: marriageHere || !!moi?.marriage,
    paternity_acknowledged: !!r.paternity_acknowledged,
    residence_record: residenceHere || !!moi?.residence,
    paternity_basis: r.paternity_basis ?? null,
    uploads,
    ...(!marriageHere && moi?.marriage ? { marriage_source: 'moi_sandbox' as const } : {}),
    ...(!residenceHere && moi?.residence ? { residence_source: 'moi_sandbox' as const } : {}),
  };
}

const typeOf = (r: any): RegistrationType => r.registration_type ?? registrationType(r.born_at);

/**
 * Unique Identification Code of the person born (Prakas 3068, Praka 6). In the real process the commune registrar asks
 * the district registrar for it and registers only after receiving it (Praka 27(2) and 27(3)). Here the district step is
 * simulated and the code is clearly a demo value: its real format is not modelled.
 */
export const newUic = (birthEventId: string): string =>
  `DEMO-UIC-${(BigInt(`0x${birthEventId.replace(/-/g, '').slice(0, 12)}`) % 10n ** 12n).toString().padStart(12, '0')}`;

const iso = (v: Date | string | null | undefined): string | null => (v ? new Date(v).toISOString() : null);

/** When a ✅ or 📷 row was met, so the registrar sees the source and the time together. */
function rowTimes(r: any, rows: ChecklistRow[], uploads: { category: string; uploaded_at: Date; reviewed_at: Date | null }[]) {
  return rows.map((row) => {
    if (row.status !== 'verified' && row.status !== 'review') return { ...row, at: null };
    const mine = uploads.filter((u) => u.category === row.category);
    let at: string | null;
    switch (row.via) {
      // Both arrived with the hospital's notice: the ID was checked with the national ID service as the birth was sent.
      case 'facility_notice':
      case 'national_id_service':
        at = iso(r.received_at);
        break;
      // Looked up in the registry's own records when the record is opened (or when it was registered).
      case 'marriage_record':
      case 'residence_record':
      case 'moi_sandbox_marriage':
      case 'moi_sandbox_residence':
        at = iso(r.registered_at ?? new Date());
        break;
      case 'upload_accepted':
        at = iso(mine.map((u) => u.reviewed_at).filter(Boolean).sort().at(-1));
        break;
      case 'upload_pending':
        at = iso(mine.map((u) => u.uploaded_at).sort().at(-1));
        break;
      default:
        at = iso(r.registered_at);
    }
    return { ...row, at };
  });
}

async function legalView(db: Db, r: any) {
  const facts = await recordFacts(db, r);
  const type = typeOf(r);
  const uploads = (await db.query('SELECT category, uploaded_at, reviewed_at FROM document_uploads WHERE birth_event_id=$1', [r.birth_event_id])).rows;
  const rows = checklist(facts, type);
  // Praka 28: a parent's nationality is recorded from the documents attesting to it (Praka 25). A Khmer ID card checked
  // with the national ID service, or an accepted nationality document, shows the mother is Khmer.
  // TODO(legal-check): a parent with no nationality document is suggested as "Undetermined". Praka 28(B) says this for
  // foreign parents without documents; confirm it also applies to a parent whose nationality is simply not proven.
  const nationalityShown = rows.find((row) => row.category === 'nationality')?.status === 'verified';
  return {
    registration_type: type,
    days_since_birth: Math.floor(((r.registered_at ? new Date(r.registered_at) : new Date()).getTime() - new Date(r.born_at).getTime()) / 86_400_000),
    checklist: rowTimes(r, rows, uploads),
    paternity_options: paternityOptions(facts),
    paternity_default: defaultPaternity(facts),
    mother_nationality_default: (r.mother_nationality ?? (nationalityShown ? 'khmer' : 'undetermined')) as Nationality,
  };
}

/** Recompute a record's work status after something changed (a name, an upload, a review). */
async function refreshStatus(db: Db, birthEventId: string): Promise<void> {
  const { rows } = await db.query('SELECT * FROM registrations WHERE birth_event_id=$1', [birthEventId]);
  const r = rows[0];
  if (!r || r.status === 'registered') return;
  const next = workStatus(r.baby_name, checklist(await recordFacts(db, r), typeOf(r)));
  await db.query("UPDATE registrations SET status=$2, status_reason=$3 WHERE birth_event_id=$1 AND status <> 'registered'", [birthEventId, next.status, next.reason]);
}

const MAX_UPLOAD = 1_000_000; // bytes, after the browser has shrunk the photo
const IMAGE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

/**
 * Hides small counts. If only one part of a total were hidden, it could be worked out by subtraction,
 * so a second part is hidden with it (secondary suppression).
 */
export function suppress(births: number, parts: number[], minimum: number): { births: number | null; parts: (number | null)[] } {
  if (births < minimum) return { births: null, parts: parts.map(() => null) };
  const out: (number | null)[] = parts.map((n) => (n > 0 && n < minimum ? null : n));
  if (out.filter((n) => n === null).length === 1) {
    const visible = out.filter((n): n is number => n !== null);
    out[out.indexOf(Math.min(...visible))] = null;
  }
  return { births, parts: out };
}

export function registryRoutes(app: FastifyInstance, deps: RegistryDeps): void {
  const { db, geo, call } = deps;
  sandboxRef = deps.sandbox;

  const hasMarriage = async (nationalId: string) => (await db.query('SELECT 1 FROM marriage_certificates WHERE mother_national_id=$1', [nationalId])).rows.length > 0;
  const villageLabel = (code: string | null, lang: 'en' | 'km') => {
    const v = code ? geo.village(code) : undefined;
    if (!v) return null;
    return lang === 'km'
      ? [v.village_name_kh || v.village_name, v.commune_name_kh || v.commune_name, v.district_name_kh || v.district_name, v.province_name_kh || v.province_name].join(', ')
      : `${v.village_name}, ${v.commune_name}, ${v.district_name}, ${v.province_name}`;
  };
  const uploadList = async (id: string) =>
    (await db.query('SELECT upload_id AS id, category, document_type, status, uploaded_at FROM document_uploads WHERE birth_event_id=$1 ORDER BY uploaded_at', [id])).rows;

  // ───────────────────────── Commune registrar ─────────────────────────
  const staff = staffAuth(app, db, {
    prefix: '/api/registry/staff', role: 'registrar', kind: 'registrar',
    scopeLabelKm: (scope) => geo.communeName(scope, 'km'),
  });

  function familyBook(nationalId: string) {
    const sb = deps.sandbox;
    const person = sb?.nationalIdDocument(nationalId);
    if (!sb || !person) return null;
    const snapshot = sb.data();
    const household = resolveFamilyLinks(snapshot, nationalId, khDate(Date.now())).household;
    const members = new Set(household?.members.map((member) => member.person_id));
    const books = (snapshot.identityDocuments ?? []).filter((doc) => doc.document_type === 'FAMILY_BOOK'
      && (doc.household_id && household ? doc.household_id === household.household_id
        : doc.person_id === person.person_id || members.has(doc.person_id)));
    const book = books.find((doc) => doc.status === 'VALID') ?? books[0];
    if (!book) return null;
    return { book, household };
  }

  function familyBookDetails(nationalId: string) {
    const match = familyBook(nationalId);
    if (!match) return null;
    const { book, household } = match;
    const snapshot = deps.sandbox!.data();
    const linked = snapshot.households?.find((row) => row.household_id === household?.household_id
      && (!book.household_id || row.household_id === book.household_id));
    return {
      reference: book.document_ref, status: book.status, document_id: book.id,
      issued_on: book.issued_date ?? null, expires_on: book.expired_date ?? null,
      household: linked ? {
        id: linked.household_id, status: linked.status,
        ...fullAreaAddress(snapshot, linked.area_id),
        members: [...new Set(linked.member_ids)].map((id) => {
          const member = household?.members.find((row) => row.person_id === id);
          const person = deps.sandbox!.personById(id);
          return {
            id,
            name: member?.full_name ?? null, name_km: member?.full_name_kh ?? null,
            relationship: member?.relationship ?? null, authority_status: member?.authority_status ?? null,
            date_of_birth: member?.dob ?? null, sex: member?.gender ?? null,
            national_id_masked: member?.national_id_masked ?? null, id_status: member?.document_status ?? null,
            civil_registration_status: person?.civil_registration_status ?? null,
          };
        }),
      } : null,
    };
  }

  function parentReview(r: any) {
    const parentDetails = (role: 'mother' | 'father') => ({
      name: r[`${role}_name`] ?? null,
      name_km: r[`${role}_name_kh`] ?? null,
      id: r[`${role}_national_id`] ? maskId(r[`${role}_national_id`]) : null,
      dob: r[`${role}_dob`] ? khDate(r[`${role}_dob`]) : null,
      address: r[`${role}_id_address`] ?? (role === 'mother' ? r.mother_address : null),
      birth_place: r[`${role}_place_of_birth`] ?? null,
      phone: r[`${role}_phone`] ?? null,
      nationality: r[`${role}_nationality`] ?? null,
    });
    return {
      birth_event_id: r.birth_event_id,
      baby_name: r.baby_name, baby_name_km: r.baby_name_kh ?? null, sex: r.baby_sex,
      born_at: new Date(r.born_at).toISOString(), facility: r.facility_name,
      birth_place: r.place_of_birth_other ?? villageLabel(r.place_village_code ?? r.village_code, 'en'),
      birth_place_km: r.place_of_birth_other ?? villageLabel(r.place_village_code ?? r.village_code, 'km'),
      birth_type: r.birth_type ?? null, birth_type_other: r.birth_type_other ?? null,
      attendant_type: r.attendant_type ?? null, attendant_other: r.attendant_other ?? null,
      commune: geo.communeName(r.commune_code), commune_km: geo.communeName(r.commune_code, 'km'),
      tracking_number: r.tracking_number ?? null,
      mother: parentDetails('mother'), father: parentDetails('father'),
    };
  }

  function parentConfirmation(r: any, review: ReturnType<typeof parentReview>, hash = sha256(canonical(review))) {
    if (!r.parent_confirmed_at) return null;
    if (r.status !== 'registered' && r.parent_confirmation_hash !== hash) {
      // Parents who confirmed the earlier form also reviewed this birth information.
      const match = familyBook(r.mother_national_id);
      const previousBook = match && {
        reference: match.book.document_ref, status: match.book.status,
        issued_on: match.book.issued_date ?? null, expires_on: match.book.expired_date ?? null,
        area: match.household?.area_name ?? null, area_km: match.household?.area_name_kh ?? null,
      };
      if (r.parent_confirmation_hash !== sha256(canonical({ ...review, family_book: previousBook }))) return null;
    }
    return { at: r.parent_confirmed_at, by: r.parent_confirmed_by };
  }

  /** 404 if it does not exist, 403 if it belongs to another commune. */
  async function ownRecord(req: FastifyRequest): Promise<{ session: Session; record: any }> {
    const session = await staff.require(req);
    const { id } = uuidParam.parse(req.params);
    const { rows } = await db.query('SELECT * FROM registrations WHERE birth_event_id=$1', [id]);
    if (!rows[0]) throw new HttpError(404, 'no such record');
    if (rows[0].commune_code !== session.scope) throw new HttpError(403, 'this record belongs to another commune');
    return { session, record: rows[0] };
  }

  app.get('/api/registry/records', async (req) => {
    const session = await staff.require(req);
    const { rows } = await db.query(
      `SELECT birth_event_id AS id, baby_ref, baby_name, baby_name_kh, baby_sex, born_at, facility_name, status, status_reason,
              mother_name, mother_name_kh, mother_id_verified, certificate_number, revoked_at, received_at
       FROM registrations WHERE commune_code=$1
       ORDER BY (status='registered'), received_at DESC LIMIT 200`,
      [session.scope],
    );
    await recordAccess(db, rows.map((r) => r.id), { action: 'Saw it in the commune inbox', actor: REGISTRAR, purpose: 'CIVIL_REGISTRATION' });
    return { items: rows };
  });

  app.get('/api/registry/records/:id', async (req) => {
    const { record } = await ownRecord(req);
    const { parent_confirmation_hash, parent_confirmed_at, parent_confirmed_by, ...details } = record;
    const review = parentReview(record);
    const village = geo.village(record.village_code);
    const placeVillage = geo.village(record.place_village_code ?? record.village_code);
    await recordAccess(db, [record.birth_event_id], { action: 'Opened the birth record', actor: REGISTRAR, purpose: 'CIVIL_REGISTRATION' });
    return {
      ...details,
      family_book: familyBookDetails(record.mother_national_id),
      parent_confirmation: parentConfirmation(record, review),
      id: record.birth_event_id,
      // The full ID is needed only while checking the record. After approval the server masks it.
      mother_national_id: record.status === 'registered' ? maskId(record.mother_national_id) : record.mother_national_id,
      mother_national_id_masked: maskId(record.mother_national_id),
      father_national_id_masked: record.father_national_id ? maskId(record.father_national_id) : null,
      mother_id_address: record.mother_id_address ?? (record.mother_address ? `${record.mother_address}, Cambodia` : null),
      father_id_address: record.father_id_address ?? null,
      province_name: placeVillage?.province_name ?? village?.province_name ?? null,
      district_name: placeVillage?.district_name ?? village?.district_name ?? null,
      village_name: placeVillage?.village_name ?? village?.village_name ?? null,
      commune_name: geo.communeName(record.commune_code),
      commune_name_km: geo.communeName(record.commune_code, 'km'),
      mother_address_km: village && [village.village_name_kh || village.village_name,
        village.commune_name_kh || village.commune_name, village.district_name_kh || village.district_name,
        village.province_name_kh || village.province_name].join(', '),
      has_marriage_certificate: (await hasMarriage(record.mother_national_id)) || !!moiFacts(record.mother_national_id)?.marriage,
      place_of_birth: villageLabel(record.place_village_code ?? record.village_code, 'en'),
      place_of_birth_km: villageLabel(record.place_village_code ?? record.village_code, 'km'),
      ...(await legalView(db, record)),
      uploads: await uploadList(record.birth_event_id),
      replaced_certificates: (await db.query(
        'SELECT certificate_number, revoke_reason, correction_reason, replaced_at FROM certificate_history WHERE birth_event_id=$1 ORDER BY replaced_at DESC',
        [record.birth_event_id],
      )).rows,
    };
  });

  // Feature D: the document checklist from the organizer's sandbox (MOI). Shown next to our own legal checklist,
  // never replacing it. Sandbox people only: a mother from our own seed gets { available: false }.
  app.get('/api/registry/records/:id/sandbox-checks', async (req) => {
    const { record } = await ownRecord(req);
    const sb = deps.sandbox;
    const s = sb?.status();
    const source = { data_source: s?.data_source ?? 'local', offline: !!s?.requested && s?.data_source === 'local', snapshot_date: s?.snapshot_date ?? null };
    const doc = sb?.active() ? sb.nationalIdDocument(record.mother_national_id) : undefined;
    const mother = doc && sb!.personById(doc.person_id);
    if (!sb || !mother) return { ...source, available: false };
    const [residences, civilRecords] = await Promise.all([
      sb.personList<Residence>('residences', mother.id),
      sb.personList<CivilRecord>('civil-records', mother.id),
    ]);
    await recordAccess(db, [record.birth_event_id], { action: 'Checked documents in the Ministry of Interior records', actor: REGISTRAR, purpose: 'CIVIL_REGISTRATION' });
    return {
      ...source,
      available: true,
      mother: { person_id: mother.id, full_name: mother.full_name, full_name_kh: mother.full_name_kh ?? null },
      rows: sandboxChecklist({
        data: sb.data(), mother, residences, civilRecords,
        ourNotice: { tracking_number: record.tracking_number, received_at: record.received_at },
        sandboxNoticeId: record.sandbox_birth_notice_id, checkedAt: new Date().toISOString(),
      }),
      service_requirements: birthServiceRequirements(sb.data()),
    };
  });

  /**
   * Step by step: only once the commune has registered the birth (a certificate exists) are the benefit agencies told.
   * 1. IDPoor: it confirms the registration with us, checks the mother's household (live sandbox coverage for sandbox
   *    people) and adds the baby if the household is IDPoor. We keep no copy of its answer.
   * 2. NSAF: it gets the registered birth and asks IDPoor itself whether the household is poor (yes/no).
   * Both messages carry a STATUS_CHANGED envelope for the CivilRecord, with the birth's correlation_id.
   */
  async function notifyNsaf(record: any, userId: string): Promise<boolean> {
    const registeredOn = khDate(record.registered_at);
    const replaced = await db.query('SELECT count(*)::int AS n FROM certificate_history WHERE birth_event_id=$1', [record.birth_event_id]);
    const event = birthRegistered(record, deps.memberId ?? 'KH-DEMO/GOV/MOI/civil-registry', 1 + replaced.rows[0].n);
    await call('idpoor/birth-registered', {
      event, national_id: record.mother_national_id, birth_event_id: record.birth_event_id, baby_name: record.baby_name,
      baby_sex: record.baby_sex, date_of_birth: khDate(record.born_at), registered_on: registeredOn,
    }, { purpose: 'HOUSEHOLD_UPDATE', userId });
    const result = await call('nsaf/registration-confirmed', {
      event, birth_event_id: record.birth_event_id, registered_on: registeredOn, baby_ref: record.baby_ref,
      date_of_birth: khDate(record.born_at), commune_code: record.commune_code, mother_national_id: record.mother_national_id,
    }, { purpose: 'FAMILY_PACKAGE_ELIGIBILITY', userId });
    await db.query('UPDATE registrations SET nsaf_notified=$2 WHERE birth_event_id=$1', [record.birth_event_id, result.ok]);
    return result.ok;
  }

  // The registrar asks IDPoor live (through the exchange) whether the baby is on the household's card. Not polled:
  // the page asks once when the registered record opens.
  app.get('/api/registry/records/:id/idpoor', async (req) => {
    const { session, record } = await ownRecord(req);
    if (record.status !== 'registered') return { asked: false };
    const r = await call('idpoor/household-member/status', { birth_event_id: record.birth_event_id }, { purpose: 'HOUSEHOLD_UPDATE', userId: `registry:${session.subject}` });
    return r.ok ? { asked: true, ...r.data } : { asked: true, unavailable: true };
  });

  app.post('/api/registry/records/:id/approve', async (req) => {
    const { session, record } = await ownRecord(req);
    const input = z.strictObject({
      documents_confirmed: z.boolean().optional(),
      manual_id_check_confirmed: z.boolean().optional(),
      paternity_basis: z.enum(PATERNITY_BASES as [string, ...string[]]).optional(),
      late_reason: z.string().trim().max(300).optional(),
      witness_name: z.string().trim().max(60).optional(),
      witness_id_checked: z.boolean().optional(),
      // Live birth record (Prakas 3068, Praka 6). All optional: missing parent information never blocks (Law Art. 25(4)).
      mother_nationality: z.enum(NATIONALITIES as [Nationality, ...Nationality[]]).optional(),
      father_nationality: z.enum(NATIONALITIES as [Nationality, ...Nationality[]]).nullable().optional(),
      father_dob: z.iso.date().nullable().optional(),
      mother_place_of_birth: z.string().trim().max(100).nullable().optional(),
      father_place_of_birth: z.string().trim().max(100).nullable().optional(),
    }).parse(req.body);
    if (record.status === 'registered') throw new HttpError(409, 'already registered');
    // Minimum information: name, sex, date and place of birth (Law Art. 25(2)). Sex, date and place come with the notice.
    if (!record.baby_name) throw new HttpError(409, 'the baby has no name yet — the parents can add it in the parent portal');
    if (!parentConfirmation(record, parentReview(record))) throw new HttpError(409, 'a parent must confirm the current birth details before approval');

    const issued = new Date();
    const type = registrationType(record.born_at, issued);
    // Law Art. 38 and Prakas 3068 Praka 21.2: a reason, in writing or spoken. Art. 39 and Praka 21.3: also one adult witness.
    if (type !== 'on_time' && (input.late_reason ?? '').length < 3) throw new HttpError(409, 'record the reason the birth was not registered within 30 days');
    if (type === 'delayed' && ((input.witness_name ?? '').length < 2 || !input.witness_id_checked)) throw new HttpError(409, "record one adult witness and check the witness's identity document");

    const facts = await recordFacts(db, record);
    const basis = (input.paternity_basis ?? defaultPaternity(facts)) as ChecklistInput['paternity_basis'];
    if (!paternityOptions(facts).includes(basis!)) throw new HttpError(409, 'this paternity document is not on file');
    if ((record.father_name || record.father_name_kh) && basis === 'not_recorded' && !input.paternity_basis) {
      throw new HttpError(409, 'choose how to record the father or explicitly select Not recorded');
    }
    const rows = checklist({ ...facts, paternity_basis: basis }, type);
    // Nothing missing blocks registration (Law Art. 25(4) and 25(5)), but the registrar must say they looked.
    const open = rows.some((r) => r.status === 'review' || r.status === 'missing');
    if (open && !input.documents_confirmed && !input.manual_id_check_confirmed) throw new HttpError(409, 'confirm that you reviewed the documents');
    // "Not recorded" omits the father from the certificate. Keep the name received on the hospital notice.
    const fatherKept = basis !== 'not_recorded';
    if (fatherKept && input.father_dob && (input.father_dob > khDate(record.born_at) || input.father_dob < '1900-01-01')) {
      throw new HttpError(400, "the father's date of birth must be before the child's");
    }
    const motherNationality: Nationality = input.mother_nationality ?? (await legalView(db, record)).mother_nationality_default;
    // What the registrar confirmed, else what the family told the hospital (sent with the notice), else nothing.
    const fatherNationality: Nationality | null = fatherKept ? (input.father_nationality !== undefined ? input.father_nationality : record.father_nationality ?? null) : null;
    const fatherDob = fatherKept ? (input.father_dob !== undefined ? input.father_dob : record.father_dob ? khDate(record.father_dob) : null) : null;
    const motherPlace = input.mother_place_of_birth !== undefined ? input.mother_place_of_birth || null : record.mother_place_of_birth ?? null;
    const fatherPlace = fatherKept ? (input.father_place_of_birth !== undefined ? input.father_place_of_birth || null : record.father_place_of_birth ?? null) : null;
    const child = childNationality(motherNationality, fatherNationality);

    // Praka 27(2)-(3): the commune registrar asks the district registrar for the child's UIC, and registers only once
    // it is received. Simulated here: the district answers after a short pause.
    const uicRequested = new Date();
    await recordAccess(db, [record.birth_event_id], { action: 'Asked the district registrar for a UIC (simulated)', actor: REGISTRAR, purpose: 'CIVIL_REGISTRATION' });
    await new Promise((r) => setTimeout(r, UIC_DELAY_MS));
    const uic = newUic(record.birth_event_id);
    const uicReceived = new Date();
    await recordAccess(db, [record.birth_event_id], { action: 'Received the UIC from the district registrar (simulated)', actor: 'District registrar (simulated)', purpose: 'CIVIL_REGISTRATION' });

    const seq = await db.query("SELECT nextval('certificate_seq') AS n");
    const number = `DEMO-BC-${khDate(issued).slice(0, 4)}-${String(seq.rows[0].n).padStart(5, '0')}`;
    const qr = encodeCertificate({
      no: number, name: record.baby_name, ...(record.baby_name_kh ? { name_kh: record.baby_name_kh } : {}),
      dob: khDate(record.born_at), commune: record.commune_code, issued: khDate(issued),
    }, deps.certificateKey);
    const updated = await db.query(
      `UPDATE registrations SET status='registered', status_reason=NULL, certificate_number=$2, qr_payload=$3, registered_at=$4, registered_by=$5,
         paternity_basis=$6,
         registration_type=$7, late_reason=$8, witness_name=$9,
         child_nationality=$10, mother_nationality=$11, father_nationality=$12, father_dob=$13,
         mother_place_of_birth=$14, father_place_of_birth=$15, uic=$16, uic_requested_at=$17, uic_received_at=$18
       WHERE birth_event_id=$1 AND certificate_number IS NULL AND status <> 'registered' AND parent_confirmation_hash=$19 RETURNING *`,
      [record.birth_event_id, number, qr, issued.toISOString(), session.subject, basis, type,
        type === 'on_time' ? null : input.late_reason, type === 'delayed' ? input.witness_name : null,
        child, motherNationality, fatherNationality, fatherDob,
        motherPlace, fatherPlace,
        uic, uicRequested.toISOString(), uicReceived.toISOString(), record.parent_confirmation_hash],
    );
    if (!updated.rows[0]) throw new HttpError(409, 'the registration or parent confirmation changed; refresh the birth record');
    // Registering with the photos still pending means the registrar accepted them.
    await db.query("UPDATE document_uploads SET status='accepted', reviewed_at=now(), reviewed_by=$2 WHERE birth_event_id=$1 AND status='pending'", [record.birth_event_id, session.subject]);
    const nsaf = await notifyNsaf(updated.rows[0], `registry:${session.subject}`);
    return {
      certificate_number: number, nsaf_notified: nsaf, registration_type: type, paternity_basis: basis,
      child_nationality: child, uic, uic_requested_at: uicRequested.toISOString(), uic_received_at: uicReceived.toISOString(),
    };
  });

  app.get('/api/registry/records/:id/uploads/:upload', async (req, reply) => {
    const session = await staff.require(req);
    const { id, upload } = z.strictObject({ id: z.uuid(), upload: z.uuid() }).parse(req.params);
    const { rows } = await db.query(
      `SELECT u.mime, u.data, r.commune_code FROM document_uploads u JOIN registrations r USING (birth_event_id)
       WHERE u.upload_id=$1 AND u.birth_event_id=$2`, [upload, id]);
    if (!rows[0]) throw new HttpError(404, 'no such upload');
    if (rows[0].commune_code !== session.scope) throw new HttpError(403, 'this record belongs to another commune');
    await recordAccess(db, [id], { action: 'Looked at an uploaded document', actor: REGISTRAR, purpose: 'CIVIL_REGISTRATION' });
    return reply.type(rows[0].mime).header('content-disposition', 'inline').send(rows[0].data);
  });

  app.post('/api/registry/records/:id/uploads/:upload/review', async (req) => {
    const session = await staff.require(req);
    const { id, upload } = z.strictObject({ id: z.uuid(), upload: z.uuid() }).parse(req.params);
    const { decision } = z.strictObject({ decision: z.enum(['accept', 'reject']) }).parse(req.body);
    const { rows } = await db.query('SELECT commune_code, status FROM registrations WHERE birth_event_id=$1', [id]);
    if (!rows[0]) throw new HttpError(404, 'no such record');
    if (rows[0].commune_code !== session.scope) throw new HttpError(403, 'this record belongs to another commune');
    if (rows[0].status === 'registered') throw new HttpError(409, 'already registered');
    const done = await db.query(
      'UPDATE document_uploads SET status=$3, reviewed_at=now(), reviewed_by=$4 WHERE upload_id=$1 AND birth_event_id=$2 RETURNING upload_id',
      [upload, id, decision === 'accept' ? 'accepted' : 'rejected', session.subject]);
    if (!done.rows[0]) throw new HttpError(404, 'no such upload');
    await refreshStatus(db, id);
    return { ok: true };
  });

  app.post('/api/registry/records/:id/needs-documents', async (req) => {
    const { record } = await ownRecord(req);
    const { reason } = z.strictObject({ reason: z.string().trim().min(3).max(200) }).parse(req.body);
    if (record.status === 'registered') throw new HttpError(409, 'already registered');
    const updated = await db.query(
      "UPDATE registrations SET status='needs_documents', status_reason=$2 WHERE birth_event_id=$1 AND certificate_number IS NULL AND status <> 'registered'",
      [record.birth_event_id, reason],
    );
    if (!updated.rowCount) throw new HttpError(409, 'already registered');
    return { ok: true };
  });

  app.post('/api/registry/records/:id/revoke', async (req) => {
    const { record } = await ownRecord(req);
    const { reason } = z.strictObject({ reason: z.string().trim().min(3).max(200) }).parse(req.body);
    if (record.status !== 'registered' || record.revoked_at) throw new HttpError(409, 'there is no active certificate to revoke');
    await db.query('UPDATE registrations SET revoked_at=now(), revoke_reason=$2 WHERE birth_event_id=$1', [record.birth_event_id, reason]);
    return { ok: true };
  });

  // A revoked certificate is not a dead end: the registrar corrects the record and issues a new number.
  // The old number stays in certificate_history, and its QR no longer verifies (it no longer matches the record).
  app.post('/api/registry/records/:id/reissue', async (req) => {
    const { session, record } = await ownRecord(req);
    const input = z.strictObject({
      baby_name: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M}\u200B\u200C\u200D' .-]+$/u, 'letters only'),
      baby_name_kh: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M}\u200B\u200C\u200D' .-]+$/u, 'letters only').nullable().optional(),
      baby_sex: z.enum(['F', 'M']),
      date_of_birth: z.iso.date(),
      reason: z.string().trim().min(3).max(200),
    }).parse(req.body);
    if (record.status !== 'registered' || !record.revoked_at) throw new HttpError(409, 'revoke the certificate before issuing a corrected one');
    if (input.date_of_birth > khDate(Date.now())) throw new HttpError(400, 'date of birth cannot be in the future');

    const seq = await db.query("SELECT nextval('certificate_seq') AS n");
    const issued = new Date();
    const number = `DEMO-BC-${khDate(issued).slice(0, 4)}-${String(seq.rows[0].n).padStart(5, '0')}`;
    const babyNameKh = input.baby_name_kh !== undefined ? input.baby_name_kh : record.baby_name_kh ?? null;
    const qr = encodeCertificate({
      no: number, name: input.baby_name, ...(babyNameKh ? { name_kh: babyNameKh } : {}),
      dob: input.date_of_birth, commune: record.commune_code, issued: khDate(issued),
    }, deps.certificateKey);
    await db.query(
      `INSERT INTO certificate_history (certificate_number, birth_event_id, issued_at, revoked_at, revoke_reason, correction_reason)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [record.certificate_number, record.birth_event_id, record.registered_at, record.revoked_at, record.revoke_reason, input.reason],
    );
    // Keep the time of birth; only the calendar date (Cambodian time) changes.
    const updated = await db.query(
      `UPDATE registrations SET baby_name=$2, baby_name_kh=$3, baby_sex=$4,
         born_at = (($5::date + (born_at AT TIME ZONE 'Asia/Phnom_Penh')::time) AT TIME ZONE 'Asia/Phnom_Penh'),
         certificate_number=$6, qr_payload=$7, registered_at=$8, registered_by=$9, revoked_at=NULL, revoke_reason=NULL
       WHERE birth_event_id=$1 AND revoked_at IS NOT NULL RETURNING *`,
      [record.birth_event_id, input.baby_name, babyNameKh, input.baby_sex, input.date_of_birth, number, qr, issued.toISOString(), session.subject],
    );
    if (!updated.rows[0]) throw new HttpError(409, 'the certificate was already reissued');
    await recordAccess(db, [record.birth_event_id], { action: 'Corrected the record and issued a new certificate', actor: REGISTRAR, purpose: 'CIVIL_REGISTRATION' });
    const nsaf = await notifyNsaf(updated.rows[0], `registry:${session.subject}`);
    return { certificate_number: number, replaces: record.certificate_number, nsaf_notified: nsaf };
  });

  app.post('/api/registry/records/:id/retry-nsaf', async (req) => {
    const { session, record } = await ownRecord(req);
    if (record.status !== 'registered') throw new HttpError(409, 'not registered yet');
    return { nsaf_notified: await notifyNsaf(record, `registry:${session.subject}`) };
  });

  // ───────────────────────── Parent (CamDigiKey + OTP) ─────────────────────────
  const parents = sessionKit(db, { kind: 'parent', path: '/api/registry' });
  const otpPerId = rateLimiter(10);
  const parentIdRegex = NATIONAL_ID_PATTERN;

  const parentKhName = (nationalId: string): string | null => {
    const sb = deps.sandbox;
    if (!sb?.active()) return null;
    const doc = sb.nationalIdDocument(nationalId);
    return (doc && sb.personById(doc.person_id)?.full_name_kh) ?? null;
  };

  app.post('/api/registry/parent/camdigikey/start', { preHandler: limit(30) }, async () => {
    const challenge_id = randomUUID();
    const expires_at = new Date(Date.now() + 5 * 60_000).toISOString();
    await db.query("DELETE FROM camdigikey_challenges WHERE expires_at < now()");
    await db.query("INSERT INTO camdigikey_challenges (challenge_id, expires_at) VALUES ($1, now() + interval '5 minutes')", [challenge_id]);
    return {
      challenge_id,
      qr_payload: `camdigikey://auth?session=${challenge_id}&app=born-registered&v=1`,
      expires_at,
    };
  });

  app.post('/api/registry/parent/camdigikey/approve', { preHandler: limit(30) }, async (req, reply) => {
    if (!demoMode()) throw new HttpError(404, 'demo mode is off');
    const input = z.strictObject({
      challenge_id: z.uuid(),
      national_id: z.string().trim().toUpperCase().regex(parentIdRegex, 'national ID: 9 to 12 digits, or a sandbox number like DOC-0184'),
    }).parse(req.body);
    const consumed = await db.query(
      'DELETE FROM camdigikey_challenges WHERE challenge_id=$1 AND expires_at > now() RETURNING challenge_id',
      [input.challenge_id],
    );
    if (!consumed.rows[0]) throw new HttpError(401, 'QR code expired — refresh and try again');
    const check = await call('national-id/identity/verify', { national_id: input.national_id }, { purpose: 'PARENT_SIGN_IN' });
    if (!check.ok) throw new HttpError(502, 'sign-in is temporarily unavailable');
    if (!check.data.valid) throw new HttpError(401, 'we could not sign you in with this ID');
    const session = await parents.create(reply, {
      subject: input.national_id,
      role: 'parent',
      scope: 'own-children',
      display_name: check.data.full_name,
      scope_label: 'My children',
    });
    return {
      display_name: session.display_name,
      display_name_kh: check.data.full_name_kh ?? parentKhName(input.national_id),
      national_id: input.national_id,
      csrf: session.csrf,
    };
  });

  app.get('/api/registry/parent/demo-accounts', async () => {
    if (!demoMode()) throw new HttpError(404, 'demo mode is off');
    const sb = deps.sandbox;
    const active = !!sb?.active();
    const items = active ? demoParents(sb!.data(), khDate(Date.now())) : [
      { person_id: 'LOCAL-1', national_id: 'DOC-0184', full_name: 'TEP Socheata', full_name_kh: 'ទេព សុជាតា', role: 'mother', married: true, idpoor: 'eligible', document_status: 'VALID', scenario: 'married_idpoor', data_source: 'local' },
      { person_id: 'LOCAL-2', national_id: 'DOC-0187', full_name: 'LY Socheata', full_name_kh: 'លី សុជាតា', role: 'mother', married: true, idpoor: 'none', document_status: 'VALID', scenario: 'married_couple_mother', data_source: 'local' },
      { person_id: 'LOCAL-3', national_id: 'DOC-0186', full_name: 'CHAN Vichet', full_name_kh: 'ចាន់ វិចិត្រ', role: 'father', married: true, idpoor: 'none', document_status: 'VALID', scenario: 'married_couple_father', data_source: 'local' },
      { person_id: 'LOCAL-4', national_id: 'DOC-0194', full_name: 'PICH Socheata', full_name_kh: 'ពេជ្រ សុជាតា', role: 'mother', married: false, idpoor: 'eligible', document_status: 'VALID', scenario: 'unmarried_idpoor', data_source: 'local' },
      { person_id: 'LOCAL-5', national_id: 'DOC-0002', full_name: 'KEO Sophea', full_name_kh: 'កែវ សុភា', role: 'mother', married: false, idpoor: 'not_eligible', document_status: 'VALID', scenario: 'not_idpoor', data_source: 'local' },
    ];
    return {
      data_source: active ? 'sandbox' : 'local',
      offline: !!sb?.status().requested && !active,
      items,
      local_workflows: [
        { national_id: 'DOC-1009', full_name: 'Pich Sovanna', full_name_kh: 'ពេជ្រ សុវណ្ណា', scenario: 'registered' },
        { national_id: 'DOC-1014', full_name: 'Mao Sreyleak', full_name_kh: 'ម៉ៅ ស្រីលក្ខណ៍', scenario: 'unnamed' },
        { national_id: 'DOC-1016', full_name: 'Ung Theary', full_name_kh: 'អ៊ឹង ធារី', scenario: 'twins' },
        { national_id: 'DOC-1023', full_name: 'Oeun Sreypich', full_name_kh: 'អឿន ស្រីពេជ្រ', scenario: 'paper' },
      ],
    };
  });

  app.post('/api/registry/parent/start', { preHandler: limit(20) }, async (req) => {
    const { national_id } = z.strictObject({ national_id: z.string().trim().toUpperCase().regex(NATIONAL_ID_PATTERN, 'national ID: 9 to 12 digits, or a sandbox number like DOC-0184') }).parse(req.body);
    otpPerId(sha256(national_id));
    const check = await call('national-id/identity/verify', { national_id }, { purpose: 'PARENT_SIGN_IN' });
    if (!check.ok) throw new HttpError(502, 'sign-in is temporarily unavailable');
    if (!check.data.valid) throw new HttpError(401, 'we could not sign you in with this ID');
    const challenge = randomUUID();
    const otp = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await db.query('DELETE FROM parent_challenges WHERE expires_at < now() OR national_id=$1', [national_id]);
    await db.query(
      "INSERT INTO parent_challenges (challenge_id, national_id, full_name, otp_hash, expires_at) VALUES ($1,$2,$3,$4, now() + interval '5 minutes')",
      [challenge, national_id, check.data.full_name, sha256(`${challenge}:${otp}`)],
    );
    // A real system sends the code by SMS or app. Only demo mode shows it on screen.
    return { challenge_id: challenge, demo_otp: demoMode() ? otp : undefined };
  });

  app.post('/api/registry/parent/verify', { preHandler: limit(20) }, async (req, reply) => {
    const input = z.strictObject({ challenge_id: z.uuid(), otp: z.string().regex(/^\d{6}$/) }).parse(req.body);
    const { rows } = await db.query(
      'UPDATE parent_challenges SET attempts = attempts + 1 WHERE challenge_id=$1 AND expires_at > now() RETURNING *',
      [input.challenge_id],
    );
    const c = rows[0];
    if (!c || c.attempts > 5 || c.otp_hash !== sha256(`${c.challenge_id}:${input.otp}`)) throw new HttpError(401, 'wrong or expired code');
    await db.query('DELETE FROM parent_challenges WHERE challenge_id=$1', [input.challenge_id]);
    const session = await parents.create(reply, { subject: c.national_id, role: 'parent', scope: 'own-children', display_name: c.full_name, scope_label: 'My children' });
    return { display_name: session.display_name, display_name_kh: parentKhName(c.national_id), national_id: c.national_id, csrf: session.csrf };
  });

  app.get('/api/registry/parent/me', async (req) => {
    const s = await parents.require(req, 'parent');
    return { display_name: s.display_name, display_name_kh: parentKhName(s.subject), national_id: s.subject, csrf: s.csrf };
  });
  app.post('/api/registry/parent/logout', async (req, reply) => {
    await parents.require(req, 'parent');
    await parents.destroy(req, reply);
    return { ok: true };
  });

  app.get('/api/registry/parent/profile', async (req) => {
    const session = await parents.require(req, 'parent');
    const sb = deps.sandbox;
    const today = khDate(Date.now());
    const [verifyRes, localRegRes] = await Promise.all([
      call('national-id/identity/verify', { national_id: session.subject }, { purpose: 'PARENT_SELF_SERVICE', userId: 'parent' }),
      db.query(
        `SELECT mother_national_id, mother_name, mother_name_kh, mother_dob, mother_address,
                father_national_id, father_name, father_name_kh, father_dob,
                parents_married, commune_code
         FROM registrations WHERE mother_national_id=$1 OR father_national_id=$1
         ORDER BY received_at DESC LIMIT 1`,
        [session.subject],
      ),
    ]);
    const familyLinks = sb?.active()
      ? resolveFamilyLinks(sb.data(), session.subject, today)
      : { data_source: 'local' as const, self: null, marriage: null, unregistered_spouse: null, household: null, sandbox_children: [] };
    const idData = verifyRes.ok ? verifyRes.data : {};
    const localRow = localRegRes.rows[0];
    const isFather = localRow && localRow.father_national_id === session.subject;
    const identity_card = familyLinks.self ?? {
      person_id: idData.person_id ?? null,
      national_id: session.subject,
      national_id_masked: maskId(session.subject),
      full_name: idData.full_name ?? session.display_name,
      full_name_kh: idData.full_name_kh ?? (isFather ? localRow?.father_name_kh : localRow?.mother_name_kh) ?? null,
      dob: idData.dob ?? (isFather ? (localRow?.father_dob ? khDate(localRow.father_dob) : null) : (localRow?.mother_dob ? khDate(localRow.mother_dob) : null)),
      gender: (idData.gender as 'F' | 'M' | 'UNSPECIFIED') ?? (isFather ? 'M' : 'F'),
      document_status: idData.document_status ?? 'VALID',
      issued_date: idData.issued_date ?? '2025-06-01',
      expired_date: idData.expired_date ?? '2035-06-01',
      area_name: localRow ? geo.communeName(localRow.commune_code) : null,
      area_name_kh: localRow ? geo.communeName(localRow.commune_code, 'km') : null,
    };
    const { household, ...profileLinks } = familyLinks;
    return {
      data_source: profileLinks.data_source,
      identity_card,
      family_links: profileLinks,
    };
  });

  async function ownChild(req: FastifyRequest) {
    const session = await parents.require(req, 'parent');
    const { id } = uuidParam.parse(req.params);
    const { rows } = await db.query('SELECT * FROM registrations WHERE birth_event_id=$1', [id]);
    if (!rows[0] || (rows[0].mother_national_id !== session.subject && rows[0].father_national_id !== session.subject)) {
      throw new HttpError(403, 'you can only see your own child');
    }
    return { session, record: rows[0] };
  }

  app.get('/api/registry/parent/children', async (req, reply) => {
    const session = await parents.require(req, 'parent');
    reply.header('Cache-Control', 'private, no-store');
    const { rows } = await db.query(
      'SELECT * FROM registrations WHERE mother_national_id=$1 OR father_national_id=$1 ORDER BY born_at DESC, baby_ref',
      [session.subject],
    );
    const legal = await Promise.all(rows.map((r) => legalView(db, r)));
    const uploads = await Promise.all(rows.map((r) => uploadList(r.birth_event_id)));
    return {
      items: rows.map((r, i) => {
        const resVillage = geo.village(r.village_code);
        const placeVillage = geo.village(r.place_village_code ?? r.village_code);
        const review = parentReview(r);
        const hash = sha256(canonical(review));
        const issued = !!(r.certificate_number && r.qr_payload && r.registered_at);
        const status = issued ? 'registered' : r.status;
        const confirmation = parentConfirmation({ ...r, status }, review, hash);
        const fatherRecorded = !issued || r.paternity_basis !== 'not_recorded';
        return {
          review: issued ? null : review,
          parent_confirmation: confirmation,
          confirmation_token: !issued && r.status !== 'registered' && r.baby_name && !confirmation ? hash : null,
          registration_type: legal[i].registration_type,
          checklist: legal[i].checklist,
          uploads: uploads[i],
          tracking_number: r.tracking_number,
          id: r.birth_event_id,
          baby_ref: r.baby_ref,
          baby_name: r.baby_name,
          baby_name_kh: r.baby_name_kh ?? null,
          baby_sex: r.baby_sex,
          date_of_birth: khDate(r.born_at),
          province_name: placeVillage?.province_name ?? resVillage?.province_name ?? null,
          district_name: placeVillage?.district_name ?? resVillage?.district_name ?? null,
          village_name: placeVillage?.village_name ?? resVillage?.village_name ?? null,
          commune_name: geo.communeName(r.commune_code),
          commune_name_km: geo.communeName(r.commune_code, 'km'),
          place_of_birth: villageLabel(r.place_village_code ?? r.village_code, 'en') ?? r.facility_name ?? null,
          place_of_birth_km: villageLabel(r.place_village_code ?? r.village_code, 'km'),
          facility_name: r.facility_name,
          mother_name: r.mother_name,
          mother_name_kh: r.mother_name_kh ?? null,
          mother_dob: r.mother_dob ? khDate(r.mother_dob) : null,
          mother_nationality: r.mother_nationality ?? null,
          mother_national_id_masked: maskId(r.mother_national_id),
          mother_id_address: r.mother_id_address ?? (r.mother_address ? `${r.mother_address}, Cambodia` : null),
          mother_place_of_birth: r.mother_place_of_birth ?? null,
          father_name: fatherRecorded ? r.father_name : null,
          father_name_kh: fatherRecorded ? r.father_name_kh ?? null : null,
          father_dob: r.father_dob ? khDate(r.father_dob) : null,
          father_nationality: r.father_nationality ?? null,
          father_place_of_birth: r.father_place_of_birth ?? null,
          father_national_id_masked: fatherRecorded && r.father_national_id ? maskId(r.father_national_id) : null,
          father_id_address: fatherRecorded ? r.father_id_address ?? null : null,
          parents_married: r.parents_married ?? null,
          paternity_basis: r.paternity_basis ?? null,
          status,
          status_reason: issued ? null : r.status_reason,
          uic: r.uic,
          child_nationality: r.child_nationality,
          certificate: issued
            ? { number: r.certificate_number, issued_on: khDate(r.registered_at), qr: r.qr_payload, revoked: !!r.revoked_at }
            : null,
        };
      }),
    };
  });

  app.post('/api/registry/parent/children/:id/confirm', async (req) => {
    const { session, record } = await ownChild(req);
    const { confirmation_token: hash } = z.strictObject({ confirmation_token: z.string().regex(/^[a-f0-9]{64}$/) }).parse(req.body);
    if (record.status === 'registered' || !record.baby_name) throw new HttpError(409, 'only a named birth awaiting registration can be confirmed');
    if (sha256(canonical(parentReview(record))) !== hash) throw new HttpError(409, 'birth details changed; review the latest details before confirming');
    const by = session.subject === record.mother_national_id ? 'mother' : 'father';
    const saved = await db.query(
      `UPDATE registrations SET parent_confirmed_at=now(), parent_confirmed_by=$2, parent_confirmation_hash=$3
       WHERE birth_event_id=$1 AND status <> 'registered' AND baby_name=$4 AND baby_name_kh IS NOT DISTINCT FROM $5
         AND parent_confirmation_hash IS DISTINCT FROM $3`,
      [record.birth_event_id, by, hash, record.baby_name, record.baby_name_kh],
    );
    if (saved.rowCount) {
      await recordAccess(db, [record.birth_event_id], { action: 'Confirmed the birth details', actor: 'Parent', purpose: 'PARENT_SELF_SERVICE' });
    } else {
      const { rows } = await db.query('SELECT parent_confirmation_hash FROM registrations WHERE birth_event_id=$1', [record.birth_event_id]);
      if (rows[0]?.parent_confirmation_hash !== hash) throw new HttpError(409, 'birth details changed; review the latest details before confirming');
    }
    return { ok: true };
  });

  app.get('/api/registry/parent/children/:id/family-package', async (req) => {
    const { record } = await ownChild(req);
    const [result, idpoor] = await Promise.all([
      call('nsaf/family-package/status', { birth_event_id: record.birth_event_id }, { purpose: 'PARENT_SELF_SERVICE', userId: 'parent' }),
      call('idpoor/household-member/status', { birth_event_id: record.birth_event_id }, { purpose: 'PARENT_SELF_SERVICE', userId: 'parent' }),
    ]);
    return {
      ...(result.ok ? result.data : { eligibility: 'unavailable', payment_status: 'unavailable' }),
      idpoor: idpoor.ok ? idpoor.data : null,
    };
  });

  app.get('/api/registry/parent/children/:id/access-log', async (req) => {
    const { record } = await ownChild(req);
    const id = record.birth_event_id;
    const agencies = ['hospital', 'national-id', 'idpoor', 'nsaf'];
    const results = await Promise.all(agencies.map((a) => call(`${a}/access-log/query`, { birth_event_id: id }, { purpose: 'PARENT_SELF_SERVICE', userId: 'parent' })));
    const sorted = [...(await readAccessLog(db, id)), ...results.flatMap((r) => (r.ok ? r.data.items : []))]
      .map((i: any) => ({ ...i, accessed_at: new Date(i.accessed_at).toISOString() }))
      .sort((a, b) => b.accessed_at.localeCompare(a.accessed_at));
    // Collapse identical (actor, action, purpose) repeats while preserving newest timestamp and occurrence count.
    const grouped = new Map<string, { action: string; actor: string; purpose: string; accessed_at: string; count: number }>();
    for (const item of sorted) {
      const key = `${item.actor}\0${item.action}\0${item.purpose}`;
      const existing = grouped.get(key);
      if (existing) existing.count += 1;
      else grouped.set(key, { action: item.action, actor: item.actor, purpose: item.purpose, accessed_at: item.accessed_at, count: 1 });
    }
    return { items: [...grouped.values()], unavailable: agencies.filter((_, i) => !results[i].ok) };
  });

  app.post('/api/registry/parent/children/:id/name', async (req) => {
    const { record } = await ownChild(req);
    const { name, name_kh } = z.strictObject({
      name: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M}\u200B\u200C\u200D' .-]+$/u, 'letters only'),
      name_kh: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M}\u200B\u200C\u200D' .-]+$/u, 'letters only').nullable().optional(),
    }).parse(req.body);
    if (record.baby_name) throw new HttpError(409, 'the name is already recorded — ask the commune office to correct it');
    const named = await db.query(
      "UPDATE registrations SET baby_name=$2, baby_name_kh=$3 WHERE birth_event_id=$1 AND baby_name IS NULL AND status <> 'registered'",
      [record.birth_event_id, name, name_kh ?? null],
    );
    if (!named.rowCount) throw new HttpError(409, 'the name is already recorded — ask the commune office to correct it');
    await refreshStatus(db, record.birth_event_id);
    return { ok: true };
  });

  // A photo of a paper document, only for a category the checklist marks as missing (⚠️). Everything else is already
  // known to the system, so the parent is never asked for it.
  app.post('/api/registry/parent/children/:id/uploads', { bodyLimit: 1_500_000, preHandler: limit(20) }, async (req) => {
    const { record } = await ownChild(req);
    const input = z.strictObject({
      category: z.enum(CATEGORIES),
      document_type: z.string().max(40),
      image: z.string().max(1_400_000),
    }).parse(req.body);
    if (record.status === 'registered') throw new HttpError(409, 'already registered');
    if (!ACCEPTED[input.category].includes(input.document_type)) throw new HttpError(400, 'this document is not accepted for this category');
    const row = (await legalView(db, record)).checklist.find((r) => r.category === input.category);
    if (row?.status !== 'missing') throw new HttpError(409, 'nothing is missing in this category');
    const match = IMAGE.exec(input.image);
    if (!match) throw new HttpError(400, 'send a JPEG, PNG or WebP photo');
    const data = Buffer.from(match[2], 'base64');
    if (data.length > MAX_UPLOAD) throw new HttpError(413, 'the photo is too large');
    await db.query(
      'INSERT INTO document_uploads (upload_id, birth_event_id, category, document_type, mime, data) VALUES ($1,$2,$3,$4,$5,$6)',
      [randomUUID(), record.birth_event_id, input.category, input.document_type, match[1], data]);
    await recordAccess(db, [record.birth_event_id], { action: 'Parent uploaded a document', actor: 'Parent', purpose: 'PARENT_SELF_SERVICE' });
    await refreshStatus(db, record.birth_event_id);
    return { ok: true };
  });

  // ───────────────────────── Public (no login) ─────────────────────────
  app.post('/api/registry/public/verify', { preHandler: limit(30) }, async (req) => {
    const { qr } = z.strictObject({ qr: z.string().max(1000) }).parse(req.body);
    const cert = decodeCertificate(qr, deps.certificatePublicKey);
    if (!cert) return { valid: false };
    // The signature proves it was issued; the status check proves it is still in force.
    const { rows } = await db.query('SELECT revoked_at FROM registrations WHERE certificate_number=$1 AND qr_payload=$2', [cert.no, qr.trim()]);
    if (!rows[0] || rows[0].revoked_at) return { valid: false };
    const localized = (req.query as { localized?: string }).localized === '1';
    return {
      valid: true, baby_name: cert.name, date_of_birth: cert.dob, issuing_commune: geo.communeName(cert.commune),
      ...(localized ? { baby_name_kh: cert.name_kh ?? null, issuing_commune_km: geo.communeName(cert.commune, 'km') } : {}),
    };
  });

  // Counts only. Small numbers are hidden so a count can never point at one family.
  app.get('/api/registry/public/statistics', { preHandler: limit(60) }, async () => {
    const minimum = Number(process.env.STATS_MIN_CELL ?? 3);
    const { rows } = await db.query(`
      SELECT commune_code,
        count(*)::int AS births,
        count(*) FILTER (WHERE status='registered' AND registered_at - born_at <= interval '30 days')::int AS within_30_days,
        count(*) FILTER (WHERE status='registered' AND registered_at - born_at > interval '30 days')::int AS late,
        count(*) FILTER (WHERE status<>'registered')::int AS pending
      FROM registrations GROUP BY commune_code ORDER BY commune_code`);
    return {
      minimum_cell: minimum,
      items: rows.map((r) => {
        const safe = suppress(r.births, [r.within_30_days, r.late, r.pending], minimum);
        const [within_30_days, late, pending] = safe.parts;
        return { commune_code: r.commune_code, commune_name: geo.communeName(r.commune_code),
          commune_name_km: geo.communeName(r.commune_code, 'km'), births: safe.births, within_30_days, late, pending };
      }),
    };
  });
}
