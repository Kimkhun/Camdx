// The sources behind every rule in the app. Mirrors docs/sources.md. English versions are unofficial translations;
// the Khmer text is authoritative.
export type SourceId = 'law2023' | 'prakas3068' | 'annexes3068' | 'prakas4772' | 'moi2024' | 'dataef';
export type LegalRef = { source: SourceId; where: string };

export type Source = {
  id: SourceId;
  title: string;
  issuer: string;
  date: string;
  url: string;
  language: 'en-unofficial' | 'km';
};

export const SOURCES: Source[] = [
  {
    id: 'law2023',
    title: 'Law on Civil Registration, Vital Statistics and Identification',
    issuer: 'Royal Code NS/RKM/0723/009',
    date: '1 July 2023',
    url: 'https://assets.crvslaws.org/laws/Cambodia/Cambodia_2023_Law-on-Civil-Registration-Vital-Statistics-and-Identification_EN.pdf',
    language: 'en-unofficial',
  },
  {
    id: 'prakas3068',
    title: 'Prakas on Electronic Civil Registration',
    issuer: 'Ministry of Interior, Prakas No. 3068 BR.K',
    date: '25 March 2026',
    url: 'https://assets.crvslaws.org/laws/Cambodia/Cambodia_2026_Prakas-on-Electronic-Civil-Registration_EN.pdf',
    language: 'en-unofficial',
  },
  {
    id: 'annexes3068',
    title: 'Annexes to the Prakas on Electronic Civil Registration (official forms)',
    issuer: 'Ministry of Interior',
    date: '2026',
    url: 'https://assets.crvslaws.org/laws/Cambodia/Cambodia_2026_Annexes-on-Electronic-Civil-Registration-Prakas_EN.pdf',
    language: 'en-unofficial',
  },
  {
    id: 'prakas4772',
    title: 'Inter-Ministerial Prakas on Notification of Live Birth and Death to Civil Registrars',
    issuer: 'Ministry of Interior and Ministry of Health, No. 4772',
    date: '13 April 2026',
    url: 'https://assets.crvslaws.org/laws/Cambodia/Cambodia_2026_Inter-Ministerial-Prakas-on-Notification-of-Live-Birth-and-Death-to-Civil-Registrars-EN.pdf',
    language: 'en-unofficial',
  },
  {
    id: 'moi2024',
    title: 'Guidance on civil registration in line with the Law on Civil Registration, Vital Statistics and Identification',
    issuer: 'Ministry of Interior (document number not read: TODO(legal-check))',
    date: 'July 2024',
    url: 'https://policypulse.org/wp-content/uploads/2024/10/1.-%E1%9E%9F%E1%9F%81%E1%9E%85%E1%9E%80%E1%9F%92%E1%9E%8F%E1%9E%B8%E1%9E%8E%E1%9F%82%E1%9E%93%E1%9E%B6%E1%9F%86_%E1%9E%9F%E1%9F%92%E1%9E%8F%E1%9E%B8%E1%9E%96%E1%9E%B8%E1%9E%80%E1%9E%B6%E1%9E%9A%E1%9E%85%E1%9E%BB%E1%9F%87%E1%9E%94%E1%9E%89%E1%9F%92%E1%9E%87%E1%9E%B8%E1%9E%A2%E1%9E%8F%E1%9F%92%E1%9E%9A%E1%9E%B6%E1%9E%93%E1%9E%BB%E1%9E%80%E1%9E%BC%E1%9E%9B%E1%9E%8A%E1%9F%92%E1%9E%8B%E1%9E%B6%E1%9E%93_%E1%9E%9F%E1%9F%92%E1%9E%9A%E1%9E%94%E1%9E%8F%E1%9E%B6%E1%9E%98%E1%9E%85%E1%9F%92%E1%9E%94%E1%9E%B6%E1%9E%94%E1%9F%8B%E1%9E%9F%E1%9F%92%E1%9E%8F%E1%9E%B8.pdf',
    language: 'km',
  },
  {
    id: 'dataef',
    title: 'Cambodia Province, District, Commune and Villages Lists 2025',
    issuer: 'DataEF, Ministry of Economy and Finance',
    date: 'downloaded 9 December 2026',
    url: 'https://data.mef.gov.kh/',
    language: 'en-unofficial',
  },
];

export const SOURCES_INDEX = 'https://www.crvslaws.org/cambodia/laws';
/** The real Cambodia Data Exchange. This prototype only imitates its style; it is not connected to it. */
export const CAMDX_URL = 'https://www.camdx.gov.kh';

/** The same references the server uses in shared/src/legal.ts, for rules the page states itself. */
export const LEGAL = {
  birth_proof: { source: 'prakas3068', where: 'Praka 21' },
  paternity: { source: 'prakas3068', where: 'Praka 23' },
  deadline: { source: 'law2023', where: 'Art. 19, 38, 39; Prakas 3068 Praka 3 and 21' },
  noRefusal: { source: 'law2023', where: 'Art. 25(4); Prakas 3068 Praka 27; MoI guidance 2024 §II.1' },
  exOfficio: { source: 'law2023', where: 'Art. 25(6); MoI guidance 2024 §II.1' },
  minimumInfo: { source: 'law2023', where: 'Art. 25(2)' },
  noticeFields: { source: 'prakas4772', where: 'Praka 4, Annex 1' },
  trackingNumber: { source: 'prakas4772', where: 'Praka 6(2)(d), Annex 1' },
  villages: { source: 'dataef', where: 'Villages List 2025' },
  recordFields: { source: 'prakas3068', where: 'Praka 6' },
  nationalityField: { source: 'prakas3068', where: 'Praka 28' },
  uic: { source: 'prakas3068', where: 'Praka 27(2) and 27(3)' },
} satisfies Record<string, LegalRef>;
