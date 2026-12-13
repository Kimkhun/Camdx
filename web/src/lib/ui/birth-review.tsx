import { useI18n } from '../i18n/index.tsx';
import type { TranslationKey } from '../i18n/index.tsx';
import { SandboxTag } from './primitives.tsx';

type HouseholdMember = {
  id: string;
  name: string | null;
  name_km: string | null;
  relationship: 'SELF' | 'SPOUSE' | 'CHILD' | 'PARENT' | 'GUARDIAN' | 'MEMBER' | null;
  authority_status: string | null;
  date_of_birth: string | null;
  sex: 'M' | 'F' | 'UNSPECIFIED' | null;
  national_id_masked: string | null;
  id_status: string | null;
  civil_registration_status: string | null;
};

type FamilyBook = {
  reference: string;
  status: string;
  document_id: string;
  issued_on: string | null;
  expires_on: string | null;
  household: {
    id: string;
    status: string;
    address: string | null;
    address_kh: string | null;
    members: HouseholdMember[];
  } | null;
};

const SANDBOX_STATUS: Record<string, TranslationKey> = {
  VALID: 'review.valid', LOST: 'review.bookLost', REVOKED: 'review.bookRevoked', EXPIRED: 'review.bookExpired',
  ACTIVE: 'review.householdActive', CLOSED: 'review.householdClosed',
  REGISTERED: 'commune.statusRegistered', NOT_REGISTERED: 'review.notRegistered',
  UNKNOWN: 'review.unknown', VERIFIED: 'review.verified', UNVERIFIED: 'review.unverified',
};

type ParentDetails = {
  name: string | null;
  name_km: string | null;
  id: string | null;
  dob: string | null;
  address: string | null;
  birth_place: string | null;
  phone: string | null;
  nationality: string | null;
};

type BirthReview = {
  baby_name: string | null;
  baby_name_km: string | null;
  sex: string;
  born_at: string;
  facility: string;
  birth_place: string | null;
  birth_place_km: string | null;
  birth_type: 'single' | 'twin' | 'triplet' | 'quadruplet' | 'other' | null;
  birth_type_other: string | null;
  attendant_type: 'surgeon' | 'doctor' | 'midwife' | 'other' | null;
  attendant_other: string | null;
  commune: string;
  commune_km: string;
  tracking_number: string | null;
  mother: ParentDetails;
  father: ParentDetails;
};

function Details({ fields }: { fields: [string, string | null][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {fields.map(([title, value]) => value && (
        <div key={title} className="min-w-0">
          <dt className="text-xs font-medium text-[#525B6B]">{title}</dt>
          <dd className="break-words text-[#1D1D1F]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function FamilyBookDetails({ book }: { book: FamilyBook | null }) {
  const { t, label, formatDate } = useI18n();
  const status = (value: string | null) => value && (SANDBOX_STATUS[value] ? t(SANDBOX_STATUS[value]) : label(value));
  const household = book?.household;
  return (
    <section className="rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] p-4">
      <h3 className="mb-2 flex flex-wrap items-center gap-2 text-sm font-bold text-[#1D1D1F]">
        {t('parent.familyBook')} <SandboxTag />
      </h3>
      {book ? (
        <>
          <Details fields={[
            [t('review.bookReference'), book.reference],
            [t('review.bookStatus'), status(book.status)],
            [t('review.issued'), book.issued_on && formatDate(book.issued_on)],
            [t('review.expires'), book.expires_on && formatDate(book.expires_on)],
            [t('review.bookRecordId'), book.document_id],
            [t('review.householdId'), household?.id ?? null],
            [t('review.householdStatus'), status(household?.status ?? null)],
            [t('review.residence'), label(household?.address ?? '', household?.address_kh)],
          ]} />
          {household ? (
            <div className="mt-4 border-t border-[#E2E8F0] pt-4">
              <h4 className="mb-2 text-sm font-bold">{t('review.householdMembers', { count: household.members.length })}</h4>
              <ul className="grid gap-2 lg:grid-cols-2">
                {household.members.map((member) => (
                  <li key={member.id} className="min-w-0 rounded-lg border border-[#E2E8F0] bg-white p-3">
                    <p className="break-words text-sm font-semibold">
                      {[member.name, member.name_km].filter(Boolean).join(' · ') || t('review.memberUnavailable')}
                    </p>
                    <div className="mt-2">
                      <Details fields={[
                        [t('review.relationship'), member.relationship === 'SELF' ? t('parent.mother')
                          : member.relationship && t(`parent.rel.${member.relationship}`)],
                        [t('review.personId'), member.id],
                        [t('review.dob'), member.date_of_birth && formatDate(member.date_of_birth)],
                        [t('hospital.sex'), member.sex === 'M' ? t('sex.M') : member.sex === 'F' ? t('sex.F') : null],
                        [t('parent.nationalId'), member.national_id_masked],
                        [t('review.idStatus'), status(member.id_status)],
                        [t('review.civilStatus'), status(member.civil_registration_status)],
                        [t('review.relationshipStatus'), status(member.authority_status)],
                      ]} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : <p className="mt-3 text-sm text-[#525B6B]">{t('review.noHousehold')}</p>}
        </>
      ) : <p className="text-sm text-[#525B6B]">{t('review.noBook')}</p>}
    </section>
  );
}

export function BirthReviewDetails({ review }: { review: BirthReview }) {
  const { t, label, formatDate, formatTime } = useI18n();
  const parentFields = (parent: ParentDetails): [string, string | null][] => [
    [t('review.name'), [parent.name, parent.name_km].filter(Boolean).join(' · ')],
    [t('parent.nationalId'), parent.id],
    [t('review.dob'), parent.dob && formatDate(parent.dob)],
    [t('review.nationality'), label(parent.nationality ?? '')],
    [t('hn.placeOfBirth'), parent.birth_place],
    [t('review.residence'), parent.address],
    [t('field.mother_phone'), parent.phone],
  ];
  return (
    <div className="space-y-4">
      <Details fields={[
        [t('review.child'), [review.baby_name, review.baby_name_km].filter(Boolean).join(' · ') || t('parent.unnamed')],
        [t('hospital.sex'), review.sex === 'M' ? t('sex.M') : review.sex === 'F' ? t('sex.F') : label(review.sex)],
        [t('review.born'), `${formatDate(review.born_at)} · ${formatTime(review.born_at)}`],
        [t('field.facility_name'), label(review.facility)],
        [t('hn.placeOfBirth'), label(review.birth_place ?? '', review.birth_place_km)],
        [t('hn.birthType'), review.birth_type_other ?? (review.birth_type && t(`hn.birth.${review.birth_type}`))],
        [t('hn.attendant'), review.attendant_other ?? (review.attendant_type && t(`hn.att.${review.attendant_type}`))],
        [t('review.commune'), label(review.commune, review.commune_km)],
        [t('pd.tracking'), review.tracking_number],
      ]} />
      <div className="grid gap-4 md:grid-cols-2">
        {(['mother', 'father'] as const).map((role) => (
          <section key={role} className="rounded-xl border border-[#E2E8F0] p-4">
            <h3 className="mb-2 text-sm font-bold">{t(`parent.${role}`)}</h3>
            {review[role].name ? <Details fields={parentFields(review[role])} /> : (
              <p className="text-sm text-[#525B6B]">{t('commune.notGiven')}</p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
