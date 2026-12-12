// End-to-end check of the running stack:  docker compose up -d  &&  npm run e2e
// Drives the same flow as the demo script, plus the security rules. Resets the demo data at both ends.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');
const BASE = process.env.WEB_URL ?? `http://127.0.0.1:${process.env.WEB_PORT ?? '8088'}`;
const PASSWORD = process.env.DEMO_PASSWORD!;

let failures = 0;
let passes = 0;
function check(name: string, ok: unknown, detail?: unknown) {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${ok || detail === undefined ? '' : ` -> ${JSON.stringify(detail).slice(0, 400)}`}`);
}
const section = (name: string) => console.log(`\n${name}`);

class Client {
  cookie = '';
  csrf = '';
  async send(method: 'GET' | 'POST', path: string, body?: object, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { ...extra };
    if (this.cookie) headers.cookie = this.cookie;
    if (method === 'POST') {
      headers['content-type'] = 'application/json';
      if (this.csrf) headers['x-csrf-token'] = this.csrf;
    }
    const request = () => fetch(BASE + path, { method, headers, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined });
    // The docker checks block Node long enough for an idle connection to close; retry once.
    const res = await request().catch(request);
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const text = await res.text();
    let data: any;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data, text, headers: res.headers };
  }
  get = (path: string) => this.send('GET', path);
  post = (path: string, body?: object) => this.send('POST', path, body);
  async login(base: string, username: string) {
    const res = await this.post(`${base}/login`, { username, password: PASSWORD });
    if (res.status !== 200) throw new Error(`login ${username} failed: ${res.status} ${res.text}`);
    this.csrf = res.data.csrf;
    return this;
  }
}

const parentLogin = async (nationalId: string) => {
  const c = new Client();
  const start = await c.post('/api/registry/parent/start', { national_id: nationalId });
  const done = await c.post('/api/registry/parent/verify', { challenge_id: start.data.challenge_id, otp: start.data.demo_otp });
  c.csrf = done.data.csrf;
  return c;
};

const confirmBirth = async (parent: Client, id: string) => {
  const { data } = await parent.get('/api/registry/parent/children');
  const child = data.items?.find((item: any) => item.id === id);
  const confirmation = await parent.post(`/api/registry/parent/children/${id}/confirm`, { confirmation_token: child?.confirmation_token });
  check('linked parent can review and confirm the birth details', confirmation.status === 200, confirmation.data);
};

const camdigikeyLogin = async (nationalId: string) => {
  const c = new Client();
  const start = await c.post('/api/registry/parent/camdigikey/start');
  if (start.status !== 200 || !start.data.challenge_id) throw new Error(`CamDigiKey start failed: ${start.status}`);
  const done = await c.post('/api/registry/parent/camdigikey/approve', { challenge_id: start.data.challenge_id, national_id: nationalId });
  if (done.status !== 200) throw new Error(`CamDigiKey approve failed: ${done.status} ${done.text}`);
  c.csrf = done.data.csrf;
  return { client: c, auth: done.data };
};

// ───────── setup ─────────
const admin = await new Client().login('/api/gateway', 'admin.exchange');
const reset = await admin.post('/api/gateway/demo/reset');
section('Reset');
check('demo reset succeeds', reset.status === 200, reset.data);
check(`reset takes under 5 s (${reset.data.ms} ms)`, reset.data.ms < 5000);
const warm = await new Client().get('/api/gateway/warmup');
check('warm-up wakes all 5 agency systems (no sign-in needed)', warm.status === 200 && warm.data.ok && warm.data.services.length === 5, warm.data);

const nurse = await new Client().login('/api/hospital', 'nurse.sophea');
const registrar = await new Client().login('/api/registry/staff', 'registrar.a');
const registrarB = await new Client().login('/api/registry/staff', 'registrar.b');
const nsaf = await new Client().login('/api/nsaf', 'officer.nsaf');

// ───────── core flow ─────────
section('Nurse records one birth');
const verified = await nurse.post('/api/hospital/verify-mother', { national_id: 'DOC-0184', first_name: 'Socheata', last_name: 'TEP', dob: '1984-06-27' });
check('e-KYC: mother matches the national-id record (score 1.0)', verified.data.matched === true && verified.data.score === 1, verified.data);
check('e-KYC: the stored name and birth date never come back', !('full_name' in verified.data) && !('date_of_birth' in verified.data) && !JSON.stringify(verified.data).includes('Socheata'), verified.data);
const wrongDob = await nurse.post('/api/hospital/verify-mother', { national_id: 'DOC-0184', first_name: 'Socheata', last_name: 'TEP', dob: '1984-06-28' });
check('e-KYC: a wrong birth date is reported as ["dob"]', wrongDob.data.matched === false && JSON.stringify(wrongDob.data.incorrect_fields) === '["dob"]', wrongDob.data);
const demoMothers = await nurse.get('/api/hospital/demo-mothers');
if (demoMothers.data.data_source === 'sandbox') {
  const tep = demoMothers.data.mothers.find((m: any) => m.person_id === 'PERSON-0064');
  check('sandbox: demo mothers come from the CamDX sandbox', demoMothers.data.mothers.length >= 4 && !!tep, demoMothers.data);
  const sb = await nurse.post('/api/hospital/verify-mother', { national_id: tep.national_id, first_name: tep.first_name, last_name: tep.last_name, dob: tep.dob });
  check('sandbox: e-KYC matches a sandbox MOI record', sb.data.matched === true && sb.data.data_source === 'sandbox', sb.data);
  const lost = demoMothers.data.mothers.find((m: any) => m.document_status === 'LOST');
  const lostCheck = await nurse.post('/api/hospital/verify-mother', { national_id: lost.national_id, first_name: lost.first_name, last_name: lost.last_name, dob: lost.dob });
  check('sandbox: a LOST ID card fails even with matching details', lostCheck.data.matched === false && lostCheck.data.score === 1 && lostCheck.data.document_status === 'LOST', lostCheck.data);
} else {
  console.log(`  (sandbox ${demoMothers.data.offline ? 'offline' : 'not enabled'}: skipping sandbox checks)`);
}

const villages = (await nurse.get('/api/hospital/villages')).data.villages;
const submission = {
  submission_id: randomUUID(), mother_national_id: 'DOC-0184', mother_first_name: 'Socheata', mother_last_name: 'TEP', mother_name_kh: 'ទេព សុជាតា', mother_dob: '1984-06-27', baby_sex: 'M',
  born_at: new Date(Date.now() - 600_000).toISOString(), weight_grams: 3200, baby_name: 'TEP Dara', baby_name_kh: 'ទេព ដារ៉ា', father_name: 'MEAS Sopheak', father_name_kh: 'មាស សុភ័ក្ត្រ',
  village_code: villages[0].code, consent_given: true,
  // Prakas 4772 Praka 4 notice fields
  place_of_birth_type: 'facility', attendant_type: 'midwife', birth_type: 'twin', mother_phone: '000 000 001', father_phone: '000 000 002',
  parents_married: true,
  // Live birth record details, asked at the hospital (the family does not go to the commune office)
  mother_place_of_birth: 'Phnom Penh', father_nationality: 'khmer', father_dob: '1982-05-04',
};
const homeNoVillage = await nurse.post('/api/hospital/births', { ...submission, submission_id: randomUUID(), place_of_birth_type: 'home' });
check('a home birth needs the village where it took place', homeNoVillage.status === 400, homeNoVillage.data);
const badAck = await nurse.post('/api/hospital/births', { ...submission, submission_id: randomUUID(), paternity_acknowledged: true });
check('an acknowledgement is refused when the parents are married', badAck.status === 400, badAck.data);
const noConsent = await nurse.post('/api/hospital/births', { ...submission, consent_given: false });
check('birth without consent is refused', noConsent.status === 400, noConsent.data);
const birth = await nurse.post('/api/hospital/births', submission);
check('the notice went to the commune registry only, and arrived', birth.data.deliveries?.length === 1 && birth.data.deliveries[0].agency === 'registry' && birth.data.deliveries[0].status === 'delivered', birth.data.deliveries);
check('the notice gets a tracking number', /^DEMO-LBN-\d{8}-/.test(birth.data.tracking_number ?? ''), birth.data.tracking_number);
check('the registry was not sent the weight (it stays on the hospital notice)', !birth.data.fields_sent?.registry.includes('weight_grams') && birth.data.fields_sent?.registry.includes('tracking_number'), birth.data.fields_sent?.registry);
check('the hospital sent nothing to NSAF or IDPoor (a notice is not a certificate)', Object.keys(birth.data.fields_sent ?? {}).join() === 'registry', birth.data.fields_sent);
const again = await nurse.post('/api/hospital/births', submission);
check('double submit does not create a second birth', again.data.id === birth.data.id, again.data);
const twin = await nurse.post('/api/hospital/births', { ...submission, submission_id: randomUUID(), baby_name: 'Sok Dary' });
check('a twin (same mother, same time) is a separate birth', twin.status === 200 && twin.data.id !== birth.data.id, twin.data);
const list = await nurse.get('/api/hospital/births');
check('nurse list masks the mother ID', !list.text.includes('DOC-0184') && list.text.includes('•••• •••• 0184'));
const otherNurse = await new Client().login('/api/hospital', 'nurse.vanna');
check('a nurse at another hospital sees none of it', !(await otherNurse.get('/api/hospital/births')).text.includes(birth.data.baby_ref));
check('and cannot retry it (403)', (await otherNurse.post(`/api/hospital/births/${birth.data.id}/retry`)).status === 403);

section('Commune registrar');
const id = birth.data.id;
check('record is in commune A inbox', (await registrar.get('/api/registry/records')).data.items.some((r: any) => r.id === id));
check('not in commune B inbox', !(await registrarB.get('/api/registry/records')).data.items.some((r: any) => r.id === id));
check('commune B gets 403 on the record', (await registrarB.get(`/api/registry/records/${id}`)).status === 403);
const detail = await registrar.get(`/api/registry/records/${id}`);
check('live birth record details from the hospital reach the registrar', detail.data.mother_place_of_birth === 'Phnom Penh' && detail.data.father_nationality === 'khmer', detail.data);
check('registrar sees the prefilled record', detail.data.mother_national_id === 'DOC-0184' && detail.data.mother_id_verified && detail.data.status === 'new', detail.data);
check('same instant of birth at the hospital and the registry (stored in UTC)', new Date(detail.data.born_at).getTime() === new Date(submission.born_at).getTime(), [detail.data.born_at, submission.born_at]);
check('the registry record holds no weight', detail.data.weight_grams === null, detail.data.weight_grams);
check('every ✅ row says when it was verified', detail.data.checklist.filter((x: any) => x.status === 'verified').every((x: any) => !!x.at), detail.data.checklist);
check('mother shown as Khmer from her checked ID card (Praka 28)', detail.data.mother_nationality_default === 'khmer', detail.data.mother_nationality_default);
const noCsrf = await new Client();
noCsrf.cookie = registrar.cookie;
check('approve without CSRF token is refused', (await noCsrf.post(`/api/registry/records/${id}/approve`)).status === 403);

const beforeCase = (await nsaf.get('/api/nsaf/cases')).data.items.find((c: any) => c.id === id);
check('step by step: NSAF has not heard of the baby before the commune registers the birth', beforeCase === undefined, beforeCase);
check('NSAF cannot pay before registration', (await nsaf.post(`/api/nsaf/cases/${id}/pay`)).status === 404);

const unconfirmed = await registrar.post(`/api/registry/records/${id}/approve`, {});
check('registrar approval requires a parent confirmation', unconfirmed.status === 409 && unconfirmed.text.includes('a parent must confirm'), unconfirmed.data);
const parent = await parentLogin('DOC-0184');
await confirmBirth(parent, id);
check('registrar sees the parent confirmation', (await registrar.get(`/api/registry/records/${id}`)).data.parent_confirmation?.by === 'mother');
const approve = await registrar.post(`/api/registry/records/${id}/approve`, {});
check('certificate issued and NSAF told', approve.data.certificate_number && approve.data.nsaf_notified, approve.data);
{
  // F + step by step: after registration the registry tells IDPoor, then NSAF, each with a STATUS_CHANGED envelope
  // for the CivilRecord, sharing the birth's correlation_id with the hospital's BIRTH_REPORTED notice.
  const log = (await admin.get('/api/gateway/audit')).data.items.filter((e: any) => e.result === 'ALLOWED' && e.event && JSON.parse(e.event).correlation_id === id);
  const of = (service: string) => log.find((e: any) => e.service === service);
  const ev = (service: string) => (of(service) ? JSON.parse(of(service).event) : null);
  check('step by step: hospital -> registry (BIRTH_REPORTED), then registry -> IDPoor and NSAF (STATUS_CHANGED)',
    ev('registry/birth-notifications')?.event_type === 'BIRTH_REPORTED' && of('registry/birth-notifications').client === 'hospital'
    && ev('idpoor/birth-registered')?.event_type === 'STATUS_CHANGED' && of('idpoor/birth-registered').client === 'registry'
    && ev('nsaf/registration-confirmed')?.subject_ref === approve.data.certificate_number && of('nsaf/registration-confirmed').client === 'registry',
    log.map((e: any) => `${e.client}->${e.service}`));
}
check('a UIC was requested from the district and received before registering', /^DEMO-UIC-\d{12}$/.test(approve.data.uic ?? '') && approve.data.uic_requested_at <= approve.data.uic_received_at, approve.data);
check('child recorded as Khmer (mother Khmer, Praka 28)', approve.data.child_nationality === 'khmer', approve.data.child_nationality);
const after = await registrar.get(`/api/registry/records/${id}`);
check('after approval the server masks the mother ID', !after.text.includes('DOC-0184') && after.data.mother_national_id === '•••• •••• 0184', after.data.mother_national_id);

section('NSAF officer');
const cases = await nsaf.get('/api/nsaf/cases');
const mine = cases.data.items.find((c: any) => c.id === id);
check('ready for delivery payment', mine?.payment_status === 'ready_for_payment', mine);
if (demoMothers.data.data_source === 'sandbox') {
  check('E: eligibility came from CamDX sandbox coverage (NSAF sees only the source, not the reason)', mine?.data_source === 'sandbox' && !('household_id' in mine), mine);
}
check('no names, address, full ID or poverty category', !/TEP Dara|TEP Socheata|Socheata|DOC-0184|Village|"poor"|vulnerable/.test(cases.text), cases.text.slice(0, 200));
check('payment confirmed with the registry, then paid', (await nsaf.post(`/api/nsaf/cases/${id}/pay`)).status === 200);

section('Parent');
const children = await parent.get('/api/registry/parent/children');
const child = children.data.items.find((c: any) => c.id === id);
check('parent sees the certificate', child?.certificate?.number === approve.data.certificate_number, child);
const pack = await parent.get(`/api/registry/parent/children/${id}/family-package`);
check('Family Package status shown', pack.data.eligibility === 'eligible' && pack.data.payment_status === 'paid', pack.data);
check("IDPoor: the baby was added to the mother's IDPoor household after registration", pack.data.idpoor?.added === true
  && pack.data.idpoor.data_source === (demoMothers.data.data_source === 'sandbox' ? 'sandbox' : 'local')
  && (demoMothers.data.data_source !== 'sandbox' || /^\d{4}-\d{2}-\d{2}$/.test(pack.data.idpoor.card_valid_until ?? '')), pack.data.idpoor);
check('IDPoor: the parent sees no household id or IDPoor level', !/HOUSEHOLD-|"poor"|level/.test(JSON.stringify(pack.data)), pack.data);
const live = await registrar.get(`/api/registry/records/${id}/idpoor`);
check('IDPoor: the registrar asks IDPoor live and gets "added"', live.data.asked === true && live.data.added === true, live.data);
const trail = (await admin.get('/api/gateway/audit')).data.items;
check('IDPoor confirmed the registration with the civil registry before adding the baby (exchange log)',
  trail.some((e: any) => e.client === 'idpoor' && e.service === 'registry/registration-status' && e.purpose === 'HOUSEHOLD_UPDATE' && e.result === 'ALLOWED'), trail.slice(0, 5));
const log = await parent.get(`/api/registry/parent/children/${id}/access-log`);
const actors = new Set(log.data.items.map((i: any) => i.actor));
for (const actor of ['Hospital nurse', 'Commune registrar', 'NSAF benefits officer', 'IDPoor (MoP)', 'National ID (MoI)']) {
  check(`access log shows: ${actor}`, actors.has(actor), [...actors]);
}
const stranger = await parentLogin('DOC-0194');
check('another parent gets 403 for this child', (await stranger.get(`/api/registry/parent/children/${id}/access-log`)).status === 403);
check('unknown ID cannot sign in', (await new Client().post('/api/registry/parent/start', { national_id: 'DOC-9999' })).status === 401);

section('Public verifier');
const qr = child.certificate.qr;
const valid = await new Client().post('/api/registry/public/verify', { qr });
check('genuine QR is valid', valid.data.valid === true && valid.data.baby_name === 'TEP Dara', valid.data);
check('verifier reveals only 4 fields', Object.keys(valid.data).sort().join() === 'baby_name,date_of_birth,issuing_commune,valid', Object.keys(valid.data));
const localizedVerify = await new Client().post('/api/registry/public/verify?localized=1', { qr });
check('localized verifier includes Khmer name', localizedVerify.data.valid === true && localizedVerify.data.baby_name_kh === 'ទេព ដារ៉ា', localizedVerify.data);
const middle = qr.indexOf('.') + 10;
const edited = qr.slice(0, middle) + (qr[middle] === 'A' ? 'B' : 'A') + qr.slice(middle + 1);
check('edited QR is invalid', (await new Client().post('/api/registry/public/verify', { qr: edited })).data.valid === false);
check('a corrected certificate needs the old one revoked first', (await registrar.post(`/api/registry/records/${id}/reissue`, { baby_name: 'TEP Dara', baby_sex: 'M', date_of_birth: child.date_of_birth, reason: 'too early' })).status === 409);
await registrar.post(`/api/registry/records/${id}/revoke`, { reason: 'e2e revocation test' });
check('revoked certificate is invalid', (await new Client().post('/api/registry/public/verify', { qr })).data.valid === false);
const reissue = await registrar.post(`/api/registry/records/${id}/reissue`, { baby_name: 'TEP Darareach', baby_sex: 'M', date_of_birth: child.date_of_birth, reason: 'Name corrected at the request of the parents' });
check('registrar corrects the record and issues a new number', reissue.status === 200 && reissue.data.nsaf_notified && reissue.data.replaces === approve.data.certificate_number && reissue.data.certificate_number !== approve.data.certificate_number, reissue.data);
const fresh = (await parent.get('/api/registry/parent/children')).data.items.find((c: any) => c.id === id);
check('parent sees the corrected certificate', fresh?.certificate?.number === reissue.data.certificate_number && !fresh.certificate.revoked && fresh.baby_name === 'TEP Darareach', fresh);
check('new QR is valid with the corrected name', (await new Client().post('/api/registry/public/verify', { qr: fresh.certificate.qr })).data.baby_name === 'TEP Darareach');
check('old QR stays invalid', (await new Client().post('/api/registry/public/verify', { qr })).data.valid === false);
check('reissuing twice is refused', (await registrar.post(`/api/registry/records/${id}/reissue`, { baby_name: 'TEP Dara', baby_sex: 'M', date_of_birth: child.date_of_birth, reason: 'again' })).status === 409);

section('Edge cases');
const records = (await registrar.get('/api/registry/records')).data.items;
const unnamed = records.find((r: any) => r.status === 'waiting_for_name');
check('one baby is waiting for a name', !!unnamed);
check('it cannot be approved yet', (await registrar.post(`/api/registry/records/${unnamed.id}/approve`)).status === 409);
const mother = await parentLogin('DOC-1014');
await mother.post(`/api/registry/parent/children/${unnamed.id}/name`, { name: 'Un Sreypich' });
check('parent adds the name, record becomes New', (await registrar.get(`/api/registry/records/${unnamed.id}`)).data.status === 'new');
const manual = records.find((r: any) => !r.mother_id_verified);
check('failed ID check still reaches the registrar, flagged', !!manual);
const manualApproval = await registrar.post(`/api/registry/records/${manual.id}/approve`, { manual_id_check_confirmed: true });
check('a manual ID check cannot substitute for parent confirmation', manualApproval.status === 409 && manualApproval.text.includes('a parent must confirm'));
const twins = records.filter((r: any) => r.baby_name?.startsWith('Ngin Sokh'));
check('twins are two separate records', twins.length === 2);
check('twins carry birth type "twin"', (await registrar.get(`/api/registry/records/${twins[0].id}`)).data.birth_type === 'twin');

section('Document checklist and registration rules');
const byName = (name: string) => records.find((r: any) => r.baby_name === name);
const detailOf = async (r: any) => (await registrar.get(`/api/registry/records/${r.id}`)).data;
const confirmAsMother = async (r: any) => confirmBirth(await parentLogin(r.mother_national_id), r.id);
const rowOf = (d: any, category: string) => d.checklist?.find((x: any) => x.category === category);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

// Married family, everything checked through the exchange: no extra document review after parent confirmation.
const married = await detailOf(byName('Khun Sovath'));
check('married family: every row verified or not required', married.checklist.every((x: any) => x.status === 'verified' || x.status === 'not_required'), married.checklist);
check('registered ex officio from the hospital notice', married.ex_officio === true);
await confirmAsMother(married);
check("father's date of birth after the child's is refused", (await registrar.post(`/api/registry/records/${married.id}/approve`, { father_dob: '2099-01-01' })).status === 400);
const marriedOk = await registrar.post(`/api/registry/records/${married.id}/approve`, {
  father_nationality: 'khmer', father_dob: '1990-05-01', mother_place_of_birth: 'Takeo', father_place_of_birth: 'Kampot',
});
const marriedRec = await detailOf(married);
check('live birth record keeps the Praka 6 fields', marriedOk.status === 200 && marriedRec.father_nationality === 'khmer' && marriedRec.father_dob === '1990-05-01'
  && marriedRec.mother_place_of_birth === 'Takeo' && marriedRec.father_place_of_birth === 'Kampot' && marriedRec.child_nationality === 'khmer' && !!marriedRec.uic_received_at, marriedRec);

// Unmarried, father not recorded: must not block registration (Law Art. 25(4)).
const noFather = await detailOf(byName('Chhim Panha'));
check('father not recorded: paternity row is "not required"', rowOf(noFather, 'paternity')?.status === 'not_required', noFather.checklist);
await confirmAsMother(noFather);
const noFatherOk = await registrar.post(`/api/registry/records/${noFather.id}/approve`, {});
check('...and it registers without paternity evidence after parent confirmation', noFatherOk.status === 200 && noFatherOk.data.paternity_basis === 'not_recorded', noFatherOk.data);

// Unmarried, both parents acknowledged the father at the hospital: needs the registrar's review.
const ack = await detailOf(byName('Chhoeun Sovanmony'));
check('acknowledged at the hospital: paternity needs review', rowOf(ack, 'paternity')?.status === 'review', ack.checklist);
check('acknowledgement before the registrar is offered and suggested', ack.paternity_options.includes('acknowledged_before_registrar_with_mother_consent') && ack.paternity_default === 'acknowledged_before_registrar_with_mother_consent', ack.paternity_options);
await confirmAsMother(ack);
const ackOk = await registrar.post(`/api/registry/records/${ack.id}/approve`, {});
check('...the registrar records it with the mother’s consent and registers', ackOk.status === 200 && ackOk.data.paternity_basis === 'acknowledged_before_registrar_with_mother_consent', ackOk.data);
check('the old single "acknowledgement" value is gone', (await registrar.post(`/api/registry/records/${byName('Sorn Reaksa').id}/approve`, { paternity_basis: 'acknowledgement' })).status === 400);

// Traditional wedding, no marriage record: paternity missing, but it does not hold the record back.
const traditional = await detailOf(byName('Sorn Reaksa'));
check('traditional wedding: paternity missing, record still "new"', rowOf(traditional, 'paternity')?.status === 'missing' && traditional.status === 'new', traditional);
check('a missing paternity row lists the accepted options (any one)', rowOf(traditional, 'paternity')?.accepted.length === 4);
await confirmAsMother(traditional);
const tradOk = await registrar.post(`/api/registry/records/${traditional.id}/approve`, { paternity_basis: 'not_recorded' });
check('...registrar records "not recorded" and registers', tradOk.status === 200, tradOk.data);

// Home birth: place of birth is the village, not the facility.
const home = await detailOf(byName('Moeun Chanrith'));
check('home birth: place of birth type and village are on the record', home.place_of_birth_type === 'home' && !!home.place_of_birth, home);

// 45 days old: grace period, needs a reason.
const grace = await detailOf(byName('Ouk Bormey'));
check('45-day-old baby is in the grace period', grace.registration_type === 'grace' && grace.days_since_birth >= 44 && grace.days_since_birth <= 45, [grace.registration_type, grace.days_since_birth]);
await confirmAsMother(grace);
check('grace period without a reason is refused', (await registrar.post(`/api/registry/records/${grace.id}/approve`, {})).status === 409);
const graceOk = await registrar.post(`/api/registry/records/${grace.id}/approve`, { late_reason: 'Family lives far from the commune office' });
check('...with a reason it registers as "grace"', graceOk.status === 200 && graceOk.data.registration_type === 'grace', graceOk.data);

// Paper-only family book: the parent uploads a photo, the registrar reviews it.
const paper = await detailOf(byName('Pov Sreyneath'));
check('paper family book: residence missing, record needs documents', rowOf(paper, 'residence')?.status === 'missing' && paper.status === 'needs_documents', paper.checklist);
const paperParent = await parentLogin(paper.mother_national_id);
const paperChild = (await paperParent.get('/api/registry/parent/children')).data.items.find((c: any) => c.id === paper.id);
check('parent sees the checklist with one missing row', paperChild?.checklist.filter((x: any) => x.status === 'missing').length === 1, paperChild?.checklist);
check('parent cannot upload for a verified category', (await paperParent.post(`/api/registry/parent/children/${paper.id}/uploads`, { category: 'birth_proof', document_type: 'village_chief_letter', image: PNG })).status === 409);
check('parent cannot upload a document the category does not accept', (await paperParent.post(`/api/registry/parent/children/${paper.id}/uploads`, { category: 'residence', document_type: 'marriage_certificate', image: PNG })).status === 400);
const upload = await paperParent.post(`/api/registry/parent/children/${paper.id}/uploads`, { category: 'residence', document_type: 'family_record_book', image: PNG });
check('parent uploads a photo of the family book', upload.status === 200, upload.data);
const reviewed = await detailOf(paper);
check('row becomes "needs review" and the record leaves "needs documents"', rowOf(reviewed, 'residence')?.status === 'review' && reviewed.status === 'new', reviewed);
const photo = await registrar.get(`/api/registry/records/${paper.id}/uploads/${reviewed.uploads[0].id}`);
check('registrar can open the photo', photo.status === 200 && photo.headers.get('content-type')?.startsWith('image/png'));
check('commune B cannot open it', (await registrarB.get(`/api/registry/records/${paper.id}/uploads/${reviewed.uploads[0].id}`)).status === 403);
check('registrar accepts it', (await registrar.post(`/api/registry/records/${paper.id}/uploads/${reviewed.uploads[0].id}/review`, { decision: 'accept' })).status === 200);
check('row becomes verified', rowOf(await detailOf(paper), 'residence')?.status === 'verified');
await confirmBirth(paperParent, paper.id);
check('a paternity basis without the document is refused', (await registrar.post(`/api/registry/records/${paper.id}/approve`, { paternity_basis: 'court_decision', documents_confirmed: true })).status === 409);
check('...and it registers after the parent confirms the birth details', (await registrar.post(`/api/registry/records/${paper.id}/approve`, {})).status === 200);

section('CamDX sandbox: linking and the MOI checklist');
const localChecks = await registrar.get(`/api/registry/records/${id}/sandbox-checks`);
// The core-flow mother (TEP Socheata, DOC-0184) is a sandbox person too: our seed copies the five demo mothers.
check(demoMothers.data.data_source === 'sandbox' ? 'the core-flow mother gets the MOI checklist from the sandbox' : 'without the sandbox the checklist is simply unavailable (nothing breaks)',
  localChecks.status === 200 && localChecks.data.available === (demoMothers.data.data_source === 'sandbox'), localChecks.data);
if (demoMothers.data.data_source === 'sandbox') {
  const link = await nurse.post('/api/hospital/birth-notice-lookup', { mother_national_id: null, father_national_id: 'DOC-0007' });
  check("C: the father's ID finds BIRTH-NOTICE-0007 for unregistered PERSON-0060", link.data.match?.kind === 'link' && link.data.match.notice_id === 'BIRTH-NOTICE-0007' && link.data.match.child_id === 'PERSON-0060', link.data);
  const tep = demoMothers.data.mothers.find((m: any) => m.person_id === 'PERSON-0064');
  const sib = await nurse.post('/api/hospital/birth-notice-lookup', { mother_national_id: tep.national_id, father_national_id: null });
  check('C: a notice whose child is registered is only a warning', sib.data.match?.kind === 'registered', sib.data);
  const linked = await nurse.post('/api/hospital/births', {
    ...submission, submission_id: randomUUID(), birth_type: 'single', mother_national_id: tep.national_id, mother_first_name: tep.first_name,
    mother_last_name: tep.last_name, mother_dob: tep.dob, father_name: 'OUK Kosal', father_national_id: 'DOC-0007', parents_married: null,
    born_at: `${link.data.match.birth_date}T02:00:00.000Z`, // the notice's birth date: a different baby from TEP's twins today
  });
  check('C: the birth is linked to the sandbox notice; our own reference is kept', linked.data.linked?.notice_id === 'BIRTH-NOTICE-0007' && /^BR-/.test(linked.data.baby_ref ?? 'BR-'), linked.data);
  const sc = await registrar.get(`/api/registry/records/${linked.data.id}/sandbox-checks`);
  const row = (c: string) => sc.data.rows?.find((r: any) => r.category === c);
  check('D: the registrar sees 4 MOI rows for a sandbox mother', sc.data.available === true && sc.data.rows.length === 4, sc.data);
  check('D: identity, residence and paternity are met from the MOI sandbox', row('mother_identity')?.status === 'ok' && row('residence')?.status === 'ok' && row('paternity')?.status === 'ok', sc.data.rows);
  check('D: birth proof shows our notice and the linked sandbox notice', row('birth_proof')?.evidence.some((e: any) => e.kind === 'sandbox_notice' && e.notice_id === 'BIRTH-NOTICE-0007'), row('birth_proof'));
  check('D: every row says where it came from and when', sc.data.rows.every((r: any) => r.evidence.every((e: any) => e.source && e.checked_at)), sc.data.rows);
}

section('CamDigiKey & dual-parent family linking');
const demoParentsRes = await new Client().get('/api/registry/parent/demo-accounts');
check('demo parent accounts include linked mother and father',
  demoParentsRes.status === 200 &&
  demoParentsRes.data.items?.some((a: any) => a.national_id === 'DOC-0187' && a.role === 'mother') &&
  demoParentsRes.data.items?.some((a: any) => a.national_id === 'DOC-0186' && a.role === 'father'),
  demoParentsRes.data);
const { client: fatherClient, auth: fatherAuth } = await camdigikeyLogin('DOC-0186');
check('father signs in via CamDigiKey QR demo bypass with Khmer name',
  fatherAuth.national_id === 'DOC-0186' && Boolean(fatherAuth.display_name_kh),
  fatherAuth);
const fatherProfile = await fatherClient.get('/api/registry/parent/profile');
check('parent profile returns National ID details, Khmer name, and family links',
  fatherProfile.status === 200 &&
  Boolean(fatherProfile.data.identity_card?.full_name_kh) &&
  'family_links' in fatherProfile.data,
  fatherProfile.data);
const hospitalLinks = await nurse.post('/api/hospital/parent-links', { mother_national_id: 'DOC-0187', father_national_id: 'DOC-0186' });
check('hospital parent-links returns mother and father National ID addresses',
  hospitalLinks.status === 200 && Boolean(hospitalLinks.data.mother_address) && Boolean(hospitalLinks.data.father_address),
  hospitalLinks.data);
const lyDemo = demoMothers.data.mothers?.find((m: any) => m.national_id === 'DOC-0187');
const sharedBirth = await nurse.post('/api/hospital/births', {
  ...submission,
  submission_id: randomUUID(),
  birth_type: 'single',
  mother_national_id: 'DOC-0187',
  mother_first_name: lyDemo?.first_name ?? 'Socheata',
  mother_last_name: lyDemo?.last_name ?? 'LY',
  mother_name_kh: lyDemo?.full_name_kh ?? 'លី សុជាតា',
  mother_dob: lyDemo?.dob ?? '1990-05-08',
  mother_id_address: hospitalLinks.data.mother_address ?? 'Phnom Penh, Cambodia',
  father_national_id: 'DOC-0186',
  father_name: 'CHAN Vichet',
  father_name_kh: 'ចាន់ វិចិត្រ',
  father_id_address: hospitalLinks.data.father_address ?? 'Phnom Penh, Cambodia',
  baby_name: 'CHAN Rithy',
  baby_name_kh: 'ចាន់ រិទ្ធី',
});
check('hospital accepts linked father national_id, Khmer names, and parent ID addresses',
  sharedBirth.status === 200 &&
  sharedBirth.data.deliveries?.[0]?.status === 'delivered' &&
  sharedBirth.data.fields_sent?.registry?.includes('mother_id_address') &&
  sharedBirth.data.fields_sent?.registry?.includes('father_id_address'),
  sharedBirth.data);
const regRecord = await registrar.get(`/api/registry/records/${sharedBirth.data.id}`);
check('registry stores mother and father National ID addresses and structured admin divisions',
  regRecord.status === 200 && Boolean(regRecord.data.mother_id_address) && Boolean(regRecord.data.father_id_address) && Boolean(regRecord.data.province_name),
  regRecord.data);
const fatherChildren = await fatherClient.get('/api/registry/parent/children');
check('linked father sees shared child and parent ID addresses in Parent Portal immediately',
  fatherChildren.data.items?.some((c: any) =>
    c.id === sharedBirth.data.id &&
    c.baby_name_kh === 'ចាន់ រិទ្ធី' &&
    Boolean(c.mother_id_address) &&
    Boolean(c.father_id_address),
  ),
  fatherChildren.data.items);

section('Statistics');
const stats = await new Client().get('/api/registry/public/statistics');
check('counts only, no references or names', !/BR-|DOC-\d|Socheata|TEP /.test(stats.text), stats.text.slice(0, 200));

section('Duplicate check knows about twins');
const twinBase = { ...submission, mother_national_id: 'DOC-1006', mother_first_name: 'Kunthea', mother_last_name: 'Sar', mother_dob: '1997-09-18', birth_type: 'twin', father_name: 'Mech Sophea', born_at: new Date(Date.now() - 3_600_000).toISOString() };
const twin1 = await nurse.post('/api/hospital/births', { ...twinBase, submission_id: randomUUID(), baby_name: 'Mech Sokha', baby_sex: 'F' });
const twin2 = await nurse.post('/api/hospital/births', { ...twinBase, submission_id: randomUUID(), baby_name: 'Mech Sokhom', baby_sex: 'F' });
check('two twins from one mother are both accepted', twin1.status === 200 && twin2.status === 200, [twin1.status, twin2.status]);
const third = await nurse.post('/api/hospital/births', { ...twinBase, submission_id: randomUUID(), baby_name: 'Mech Sokhim', baby_sex: 'M' });
check('a third "twin" is flagged as a possible duplicate (409)', third.status === 409 && /possible duplicate/.test(third.data.error), third.data);
const single = await nurse.post('/api/hospital/births', { ...twinBase, birth_type: 'single', submission_id: randomUUID(), baby_name: 'Mech Dara', baby_sex: 'M' });
check('a "single" birth next to them is flagged too', single.status === 409, single.data);
const confirmed = await nurse.post('/api/hospital/births', { ...twinBase, birth_type: 'single', submission_id: randomUUID(), baby_name: 'Mech Dara', baby_sex: 'M', not_duplicate: true });
check('the nurse can confirm it is a different baby', confirmed.status === 200, confirmed.data);

section('Exchange console');
for (const [scenario, status] of [['mother_address', 403], ['full_record', 403], ['wrong_purpose', 403], ['replay', 401], ['forged', 401]] as const) {
  const r = await admin.post('/api/gateway/demo/attempt', { scenario });
  check(`${scenario} is denied (${status})`, r.data.status === status, r.data);
}
const audit = await admin.get('/api/gateway/audit');
check('denials are in the audit log with the reason', audit.data.items.some((e: any) => e.result === 'DENIED' && e.reason === 'field mother_address not allowed for NSAF / purpose FAMILY_PACKAGE_ELIGIBILITY'));
check('audit log holds no national IDs or names', !/DOC-\d{4}|TEP Dara|Socheata/.test(audit.text));
const births = audit.data.items.filter((e: any) => e.result === 'ALLOWED' && /\/birth-notifications$/.test(e.service));
const env = births.map((e: any) => (e.event ? JSON.parse(e.event) : null));
check('F: every birth message is logged with its EventNotification envelope', births.length > 0 && env.every((v: any) => v?.event_type === 'BIRTH_REPORTED' && v.subject_type === 'BirthNotice' && v.source_id === 'KH-DEMO/GOV/MOH/hospital-system'), env.slice(0, 3));
const sources = await admin.get('/api/gateway/data-sources');
const src = (m: string) => sources.data.services?.find((x: any) => x.member === m);
check('G: data sources list the five agency systems, all reading the sandbox', sources.status === 200 && sources.data.services.length === 5 && sources.data.services.every((x: any) => x.reads_sandbox) && sources.data.snapshot.snapshot_date === '2026-12-02', sources.data);
if (demoMothers.data.data_source === 'sandbox') {
  check('G: the hospital copy is online with record counts', src('hospital').data_source === 'sandbox' && src('hospital').counts.people > 0, src('hospital'));
}
check('G: no token or records in the data sources answer', !/camdx_|Bearer|Socheata|DOC-\d/.test(sources.text));
check('no errors in the exchange', !audit.data.items.some((e: any) => e.result === 'ERROR'), audit.data.items.filter((e: any) => e.result === 'ERROR'));
check('chain is intact', (await admin.post('/api/gateway/verify-integrity')).data.intact === true);
await admin.post('/api/gateway/demo/tamper');
const broken = await admin.post('/api/gateway/verify-integrity');
check('tampering is detected', broken.data.intact === false && broken.data.broken_at > 0, broken.data);
check('other staff cannot open the console', (await nsaf.get('/api/gateway/audit')).status === 401);

section('Web surface');
for (const path of ['/r1/KH-DEMO/GOV/MOP/idpoor/households/check', '/internal/admin/reset']) {
  const r = await new Client().send('POST', path, {});
  check(`${path} is not reachable from a browser`, !r.text.includes('"ok"') && r.text.includes('<!doctype html>'), r.status);
}
check('path traversal into /internal is not forwarded', !(await new Client().post('/api/registry/%2e%2e/%2e%2e/internal/admin/reset')).text.includes('signed by'));
check('security headers set', (await new Client().get('/')).headers.get('content-security-policy')?.includes("default-src 'self'"));

section('Isolation (docker)');
const compose = (args: string[]) => {
  try {
    return { ok: true, out: execFileSync('docker', ['compose', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e: any) {
    return { ok: false, out: `${e.stdout}${e.stderr}` };
  }
};
const psql = (user: string, passwordVar: string, database: string, sql: string) =>
  compose(['exec', '-T', '-e', `PGPASSWORD=${process.env[passwordVar]}`, 'postgres', 'psql', '-h', 'postgres', '-U', user, '-d', database, '-tAc', sql]);
check('hospital DB user can open its own database', psql('hospital_user', 'HOSPITAL_DB_PASSWORD', 'hospital_db', 'select 1').ok);
const cross = psql('hospital_user', 'HOSPITAL_DB_PASSWORD', 'registry_db', 'select 1');
check('hospital DB user cannot open the registry database', !cross.ok && /permission denied/.test(cross.out), cross.out);
const nsafCross = psql('nsaf_user', 'NSAF_DB_PASSWORD', 'idpoor_db', 'select 1');
check('NSAF DB user cannot open the IDPoor database', !nsafCross.ok && /permission denied/.test(nsafCross.out), nsafCross.out);
const nsafIds = psql('nsaf_user', 'NSAF_DB_PASSWORD', 'nsaf_db', "select count(*) filter (where row_to_json(c)::text ~ '(DOC-[0-9]{4,6}|(?<![0-9a-f-])[0-9]{9,12}(?![0-9a-f-]))') || ',' || count(mother_id_hash) from cases c");
const [fullIds, hashed] = nsafIds.out.trim().split(',').map(Number);
check('NSAF stores no full national ID, only masked IDs and salted hashes', nsafIds.ok && fullIds === 0 && hashed > 0, nsafIds.out);
const rewrite = psql('gateway_user', 'GATEWAY_DB_PASSWORD', 'gateway_db', 'delete from audit_log');
check('gateway DB user cannot delete audit entries', !rewrite.ok && /permission denied/.test(rewrite.out), rewrite.out);
const reach = compose(['exec', '-T', 'hospital', 'node', '-e', "fetch('http://registry:4002/health').then(()=>process.exit(0),()=>process.exit(1))"]);
check('hospital cannot reach the registry directly over the network', !reach.ok);
const logs = compose(['logs', '--no-color']);
check('no national ID numbers in any container log', !/(?<![\w-])(000100\d{6}|DOC-\d{4,6})(?![\w-])/.test(logs.out));

await admin.post('/api/gateway/demo/reset');
const clean = await admin.post('/api/gateway/verify-integrity');
check('after reset the chain is intact again', clean.data.intact === true, clean.data);

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
