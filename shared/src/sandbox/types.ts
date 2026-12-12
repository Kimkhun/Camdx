// Typed records from the CamDX Hackathon sandbox API v0.4.0 (https://sbh-api.tsc.gov.kh/openapi.json).
// Field names are exactly the API's. Checked against live responses on 2026-12-12: no differences from the catalogue.

export type Page<T> = { items: T[]; total: number; limit: number; offset: number };
export type SandboxErrorBody = { code: number; message: string; correlation_id: string };

export type Person = {
  id: string; // PERSON-0001
  full_name: string;
  dob: string; // YYYY-MM-DD
  gender?: 'F' | 'M' | 'UNSPECIFIED';
  identity_status: 'VERIFIED' | 'UNVERIFIED' | 'REVOKED';
  source_owner_id: string;
  civil_registration_status: 'NOT_REGISTERED' | 'REGISTERED' | 'UNKNOWN';
  assigned_identity_ref?: string;
  last_name_kh?: string;
  first_name_kh?: string;
  last_name_en?: string;
  first_name_en?: string;
  full_name_kh?: string;
};

export type Household = {
  household_id: string;
  member_ids: string[];
  area_id: string; // GEO-AREA-0003
  status: 'ACTIVE' | 'CLOSED';
  source_owner_id: string;
  relationships?: { person_id: string; related_person_id: string; relationship: string; authority_status: string }[];
};

export type Residence = {
  id: string;
  person_id: string;
  household_id?: string;
  area_id: string;
  valid_from: string;
  valid_to?: string;
  status: 'ACTIVE' | 'CLOSED' | 'PENDING';
  source_owner_id: string;
};

export type CivilRecord = {
  id: string;
  record_type: 'BIRTH' | 'MARRIAGE';
  person_id: string;
  related_person_id?: string;
  birth_notice_id?: string;
  registration_area_id: string;
  registered_on?: string;
  certificate_ref?: string;
  status: 'PENDING' | 'REGISTERED' | 'CORRECTED' | 'REVOKED';
  source_owner_id: string;
};

export type IdentityDocument = {
  id: string;
  person_id: string;
  document_type: 'NATIONAL_ID' | 'PASSPORT' | 'FAMILY_BOOK' | 'RESIDENCE_BOOK';
  document_ref: string; // DOC-0001 (not a 12-digit number in this dataset)
  issued_date: string;
  expired_date?: string;
  status: 'VALID' | 'LOST' | 'REVOKED' | 'EXPIRED';
  source_owner_id: string;
  household_id?: string;
};

export type IdentityVerification = {
  check_type: 'INFO' | 'INFO_FACE' | 'INFO_FACE_IDCARD' | 'INFO_IDCARD_LIVENESS';
  score: number;
  incorrect_fields: string[];
};

export type BirthNotice = {
  id: string;
  child_id: string;
  parent_id: string;
  facility_id: string;
  birth_date: string;
  notice_date: string;
  area_id: string;
  status: 'REPORTED' | 'ACKNOWLEDGED' | 'CORRECTED';
  source_owner_id: string;
  guardian_id?: string;
};

export type Facility = {
  id: string;
  organization_id: string;
  facility_name: string;
  facility_type: 'HEALTH_CENTER' | 'HOSPITAL' | 'CLINIC';
  area_id: string;
  programs: string[];
  source_owner_id: string;
};

export type Coverage = {
  id: string;
  programme_code: 'IDPOOR' | 'NSSF' | 'HEF' | 'FAMILY_PACKAGE';
  person_id?: string;
  household_id?: string;
  status: 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'UNKNOWN' | 'PENDING' | 'EXPIRED';
  assessed_on: string;
  valid_until?: string;
  source_owner_id: string;
  program_record_ref: string;
  basis: string;
};

export type GeoArea = {
  id: string; // GEO-AREA-0003
  code: string; // AREA-0003 (fictional, not a DataEF code)
  level: 'PROVINCE' | 'DISTRICT' | 'COMMUNE' | 'VILLAGE';
  name_kh: string;
  name_en?: string;
  parent_code?: string;
  code_list_version: string;
  source_owner_id: string;
};

export type ServiceDefinition = {
  id: string;
  service_name: string;
  provider_id: string;
  service_type: 'BIRTH' | 'RESIDENCE' | 'SCHOLARSHIP' | 'VEHICLE_TRANSFER' | 'ID_REPLACEMENT' | 'BUSINESS' | 'OTHER';
  required_evidence: string[];
  source_owner_id: string;
};

export type EventNotification = {
  event_type: 'BIRTH_REPORTED' | 'CIVIL_RECORD_CORRECTED' | 'STATUS_CHANGED' | 'RESIDENCE_CHANGED' | 'INCIDENT_UPDATED' | 'SHOCK_RECORDED' | 'DATA_CORRECTED' | 'LICENSE_CHANGED';
  source_id: string;
  subject_type: string;
  subject_ref: string;
  occurred_at: string;
  correlation_id: string;
  subject_version: number;
};

export type ServiceApplication = {
  id: string;
  service_id: string;
  applicant_id: string;
  related_person_id?: string;
  related_record_id?: string;
  related_record_type?: string;
  submitted_at?: string;
  status: 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'COMPLETED';
  source_owner_id: string;
};

export type LostReport = {
  id: string;
  person_id: string;
  document_id: string;
  area_id?: string;
  reported_at: string;
  status: 'REPORTED' | 'VERIFIED' | 'REJECTED' | 'FORWARDED';
  source_owner_id: string;
};
