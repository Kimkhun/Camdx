import type { Lang } from './core.ts';

// Labels emitted by the demo services. Keep stored data and protocol identifiers intact.
const khmer = new Map([
  ['Demo Referral Hospital One', 'មន្ទីរពេទ្យបង្អែកសាកល្បងទី ១'],
  ['Demo Health Centre Two', 'មណ្ឌលសុខភាពសាកល្បងទី ២'],
  ['Nurse Sophea', 'គិលានុបដ្ឋាយិកា សុភា'],
  ['Nurse Vanna', 'គិលានុបដ្ឋាយិកា វណ្ណា'],
  ['Registrar Chanthou', 'មន្ត្រីអត្រានុកូលដ្ឋាន ចន្ទូ'],
  ['Registrar Bunna', 'មន្ត្រីអត្រានុកូលដ្ឋាន ប៊ុនណា'],
  ['Registrar Kimsan', 'មន្ត្រីអត្រានុកូលដ្ឋាន គឹមសាន'],
  ['NSAF Officer Sreymao', 'មន្ត្រី ប.ស.ស ស្រីម៉ៅ'],
  ['Health Officer Rithy', 'មន្ត្រីសុខាភិបាល រិទ្ធី'],
  ['Health Officer Sina', 'មន្ត្រីសុខាភិបាល ស៊ីណា'],
  ['Exchange Admin', 'អ្នកគ្រប់គ្រងការផ្លាស់ប្ដូរទិន្នន័យ'],
  ['Hospital (MoH)', 'មន្ទីរពេទ្យ (ក្រសួងសុខាភិបាល)'],
  ['Civil Registry (MoI)', 'ចុះបញ្ជីរដ្ឋប្បវេណី (ក្រសួងមហាផ្ទៃ)'],
  ['National ID (MoI)', 'អត្តសញ្ញាណប័ណ្ណ (ក្រសួងមហាផ្ទៃ)'],
  ['NSAF', 'ប.ស.ស'],
  ['NSAF Family Package', 'កញ្ចប់គ្រួសារ ប.ស.ស'],
  ['Immunization (MoH)', 'កម្មវិធីចាក់វ៉ាក់សាំង (ក្រសួងសុខាភិបាល)'],
  ['IDPoor (MoP)', 'ប័ណ្ណក្រីក្រ (ក្រសួងផែនការ)'],
  ['Hospital nurse', 'គិលានុបដ្ឋាកមន្ទីរពេទ្យ'],
  ['Commune registrar', 'មន្ត្រីអត្រានុកូលដ្ឋានឃុំ/សង្កាត់'],
  ['NSAF benefits officer', 'មន្ត្រីទទួលបន្ទុកប្រាក់ឧបត្ថម្ភ ប.ស.ស'],
  ['Provincial health officer', 'មន្ត្រីសុខាភិបាលខេត្ត'],
  ['Recorded the birth', 'បានកត់ត្រាកំណើត'],
  ['Saw it in the list of births sent', 'បានមើលក្នុងបញ្ជីកំណើតដែលបានបញ្ជូន'],
  ['Received the birth for registration', 'បានទទួលព័ត៌មានកំណើតសម្រាប់ចុះបញ្ជី'],
  ['Saw it in the commune inbox', 'បានមើលក្នុងបញ្ជីសំណើរបស់ឃុំ/សង្កាត់'],
  ['Opened the birth record', 'បានបើកមើលកំណត់ត្រាកំណើត'],
  ['Corrected the record and issued a new certificate', 'បានកែតម្រូវកំណត់ត្រា និងចេញសំបុត្រកំណើតថ្មី'],
  ['Asked whether the birth is registered', 'បានស្នើផ្ទៀងផ្ទាត់ស្ថានភាពចុះបញ្ជីកំណើត'],
  ["Checked mother's identity", 'បានផ្ទៀងផ្ទាត់អត្តសញ្ញាណម្តាយ'],
  ['Checked household status', 'បានពិនិត្យស្ថានភាពគ្រួសារ'],
  ['Checked Family Package eligibility', 'បានពិនិត្យសិទ្ធិទទួលប្រាក់ឧបត្ថម្ភកញ្ចប់គ្រួសារ'],
  ['Viewed in benefits queue', 'បានមើលក្នុងបញ្ជីករណីប្រាក់ឧបត្ថម្ភ'],
  ['Told the birth is registered', 'បានទទួលដំណឹងថាកំណើតបានចុះបញ្ជីរួច'],
  ['Received birth date to plan vaccines', 'បានទទួលថ្ងៃខែឆ្នាំកំណើតសម្រាប់រៀបចំកាលវិភាគចាក់វ៉ាក់សាំង'],
  ['Viewed in vaccination list', 'បានមើលក្នុងបញ្ជីចាក់វ៉ាក់សាំង'],
  ['The parents have not confirmed a name yet', 'ឪពុកម្តាយមិនទាន់បញ្ជាក់ឈ្មោះទារក។'],
  ['No marriage certificate on file', 'មិនទាន់មានសំបុត្រអាពាហ៍ពិពាហ៍ក្នុងឯកសារ។'],
  ['Hepatitis B (birth dose)', 'រលាកថ្លើមប្រភេទ B (ដូសពេលកើត)'],
  ['Polio 1', 'ប៉ូលីយ៉ូ ១'],
  ['Polio 2', 'ប៉ូលីយ៉ូ ២'],
  ['Polio 3', 'ប៉ូលីយ៉ូ ៣'],
  ['Measles-Rubella 1', 'កញ្ជ្រឹល–ស្អូច ១'],
  ['birth_event_id', 'លេខសម្គាល់កំណត់ត្រាកំណើត'],
  ['baby_ref', 'លេខយោងទារក'],
  ['baby_name', 'ឈ្មោះទារក'],
  ['baby_sex', 'ភេទទារក'],
  ['born_at', 'ថ្ងៃខែឆ្នាំ និងម៉ោងកំណើត'],
  ['baby_dob', 'ថ្ងៃខែឆ្នាំកំណើត'],
  ['weight_grams', 'ទម្ងន់គិតជាក្រាម'],
  ['mother_national_id', 'លេខអត្តសញ្ញាណប័ណ្ណម្តាយ'],
  ['mother_name', 'ឈ្មោះម្តាយ'],
  ['mother_dob', 'ថ្ងៃខែឆ្នាំកំណើតរបស់ម្តាយ'],
  ['mother_id_verified', 'លទ្ធផលផ្ទៀងផ្ទាត់អត្តសញ្ញាណម្តាយ'],
  ['father_name', 'ឈ្មោះឪពុក'],
  ['village_code', 'លេខកូដភូមិ'],
  ['commune_code', 'លេខកូដឃុំ/សង្កាត់'],
  ['facility_code', 'លេខកូដមូលដ្ឋានសុខាភិបាល'],
  ['facility_name', 'ឈ្មោះមូលដ្ឋានសុខាភិបាល'],
  ['consent_given', 'ការយល់ព្រម'],
  ['ALLOWED', 'អនុញ្ញាត'],
  ['DENIED', 'បានបដិសេធ'],
  ['ERROR', 'មានបញ្ហា'],
  ['CIVIL_REGISTRATION', 'ការចុះបញ្ជីរដ្ឋប្បវេណី'],
  ['FAMILY_PACKAGE_ELIGIBILITY', 'ការពិនិត្យសិទ្ធិទទួលប្រាក់ឧបត្ថម្ភកញ្ចប់គ្រួសារ'],
  ['VACCINATION_SCHEDULE', 'ការរៀបចំកាលវិភាគចាក់វ៉ាក់សាំង'],
  ['PARENT_SIGN_IN', 'ការផ្ទៀងផ្ទាត់អត្តសញ្ញាណពេលឪពុកម្តាយចូលគណនី'],
  ['PARENT_SELF_SERVICE', 'សេវាសម្រាប់ឪពុកម្តាយ'],
  ['BENEFIT_STOP', 'ការបញ្ឈប់ប្រាក់ឧបត្ថម្ភ'],
  ['HOUSEHOLD_UPDATE', 'ការធ្វើបច្ចុប្បន្នភាពព័ត៌មានគ្រួសារ'],
  ['Register a birth or death', 'ចុះបញ្ជីកំណើត ឬមរណភាព'],
  ['Check and deliver the NSAF Family Package', 'ពិនិត្យសិទ្ធិ និងផ្ដល់ប្រាក់ឧបត្ថម្ភកញ្ចប់គ្រួសារ ប.ស.ស'],
  ["Plan the newborn's vaccinations", 'រៀបចំកាលវិភាគចាក់វ៉ាក់សាំងទារក'],
  ["Confirm a parent's identity at sign-in", 'ផ្ទៀងផ្ទាត់អត្តសញ្ញាណឪពុកម្តាយពេលចូលគណនី'],
  ["Show a parent their own child's status", 'បង្ហាញស្ថានភាពកូនជូនឪពុកម្តាយ'],
  ['Stop payments after a registered death', 'បញ្ឈប់ការទូទាត់ក្រោយចុះបញ្ជីមរណភាព'],
  ['Update a household after a registered death', 'ធ្វើបច្ចុប្បន្នភាពព័ត៌មានគ្រួសារក្រោយចុះបញ្ជីមរណភាព'],
  ['wrong username or password', 'ឈ្មោះគណនី ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវ។'],
  ['we could not sign you in with this ID', 'មិនអាចចូលគណនីដោយប្រើលេខអត្តសញ្ញាណប័ណ្ណនេះបានទេ។'],
  ['wrong or expired code', 'លេខកូដមិនត្រឹមត្រូវ ឬបានផុតកំណត់។'],
  ['sign-in is temporarily unavailable', 'សេវាចូលគណនីមិនអាចប្រើបានជាបណ្ដោះអាសន្ន។'],
  ['too many requests, slow down', 'មានសំណើច្រើនពេក។ សូមរង់ចាំបន្តិច ហើយព្យាយាមម្ដងទៀត។'],
  ['please sign in', 'សូមចូលគណនី។'],
  ['session expired, please sign in again', 'វគ្គប្រើប្រាស់បានផុតកំណត់។ សូមចូលគណនីម្ដងទៀត។'],
  ['your role does not allow this', 'គណនីនេះគ្មានសិទ្ធិធ្វើសកម្មភាពនេះទេ។'],
  ['unknown village code', 'រកមិនឃើញលេខកូដភូមិនេះ។'],
  ['birth time must be within the last 60 days and not in the future', 'ថ្ងៃកំណើតត្រូវស្ថិតក្នុងរយៈពេល ៦០ ថ្ងៃចុងក្រោយ។'],
  ['date of death cannot be in the future', 'សូមបញ្ចូលថ្ងៃទទួលមរណភាពត្រឹមថ្ងៃនេះ ឬមុនថ្ងៃនេះ។'],
  ['already registered', 'កំណត់ត្រានេះបានចុះបញ្ជីរួចហើយ។'],
  ['confirm that the missing documents were received', 'សូមបញ្ជាក់ថាបានទទួលឯកសារដែលខ្វះ។'],
  ["confirm that you checked the mother's identity by hand", 'សូមបញ្ជាក់ថាបានផ្ទៀងផ្ទាត់អត្តសញ្ញាណម្តាយដោយផ្ទាល់។'],
  ['payment waits for civil registration', 'អាចទូទាត់ប្រាក់ឧបត្ថម្ភបានក្រោយចុះបញ្ជីកំណើត។'],
  ['Heart failure', 'ជំងឺខ្សោយបេះដូង'],
  ['allowed', 'បានអនុញ្ញាត'],
  ['unknown service', 'រកមិនឃើញសេវាដែលបានស្នើ។'],
  ['unknown member', 'រកមិនឃើញស្ថាប័នដែលបានផ្ញើសារ។'],
  ['missing signature headers', 'សារខ្វះព័ត៌មានហត្ថលេខាឌីជីថល។'],
  ['bad signature', 'ហត្ថលេខាឌីជីថលមិនត្រឹមត្រូវ។'],
  ['replayed nonce', 'សារនេះប្រើលេខសម្គាល់សំណើដែលបានប្រើរួច។'],
  ['stale timestamp (older than 60 s)', 'សារបានផុតសុពលភាព ៦០ វិនាទី។'],
  ['no purpose code given', 'សំណើនេះគ្មានលេខកូដគោលបំណង។'],
  ['the baby has no name yet — the parents can add it in the parent portal', 'ទារកមិនទាន់មានឈ្មោះ។ ឪពុកម្តាយអាចបញ្ចូលឈ្មោះក្នុងសេវាសម្រាប់ឪពុកម្តាយ។'],
  ['the name is already recorded — ask the commune office to correct it', 'បានកត់ត្រាឈ្មោះរួចហើយ។ សូមទាក់ទងសាលាឃុំ/សង្កាត់ដើម្បីកែតម្រូវ។'],
  ['this record belongs to another commune', 'កំណត់ត្រានេះស្ថិតនៅក្នុងឃុំ/សង្កាត់ផ្សេង។'],
]);

export function serviceLabel(lang: Lang, value: string, translated?: string | null): string {
  return lang === 'km' ? translated || khmer.get(value) || value : value;
}

export function serviceError(lang: Lang, message: string, status?: number): string {
  if (lang === 'en') return message;
  if (status === 0) return 'មិនអាចភ្ជាប់ទៅកាន់ម៉ាស៊ីនមេបានទេ។';
  return khmer.get(message) ?? (status === 400
    ? 'សូមពិនិត្យព័ត៌មានដែលបានបញ្ចូល ហើយព្យាយាមម្ដងទៀត។'
    : 'មិនអាចបំពេញសំណើបានទេ។ សូមព្យាយាមម្ដងទៀត។');
}

export function auditReason(lang: Lang, reason: string): string {
  if (lang === 'en' || !reason) return reason;
  const known = khmer.get(reason);
  if (known) return known;
  const field = /^field (\S+) not allowed for (.+) \/ purpose (\S+)$/.exec(reason);
  if (field) return `គោលការណ៍មិនអនុញ្ញាតឱ្យ ${serviceLabel(lang, field[2])} ទទួលទិន្នន័យ «${serviceLabel(lang, field[1])}» សម្រាប់គោលបំណង «${serviceLabel(lang, field[3])}»។`;
  if (/not allowed|no rule allows|may not be sent/.test(reason)) return 'គោលការណ៍មិនអនុញ្ញាតសំណើនេះ។';
  if (/unreachable|returned \d+/.test(reason)) return 'សេវាគោលដៅមិនអាចឆ្លើយតបបានត្រឹមត្រូវ។';
  return 'មានបញ្ហាក្នុងការដំណើរការសំណើ។';
}
