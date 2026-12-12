import {
  CurrencyCode,
  Department,
  EmploymentType,
  ExperienceLevel,
  WorkMode,
} from '../types';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const URL_PATTERN = /^https?:\/\/.*$/;

export const FIELD_LIMITS = {
  idMax: 128,
  displayNameMin: 2,
  displayNameMax: 80,
  headlineMin: 2,
  headlineMax: 120,
  companyNameMin: 2,
  companyNameMax: 100,
  locationMin: 2,
  locationMax: 100,
  bioMax: 600,
  portfolioUrlMax: 250,
  skillMaxLen: 40,
  skillsMaxCount: 12,
  jobTitleMin: 3,
  jobTitleMax: 120,
  summaryMin: 10,
  summaryMax: 400,
  descriptionMin: 20,
  descriptionMax: 4000,
  requirementMin: 2,
  requirementMax: 200,
  requirementsMaxCount: 12,
  coverNoteMin: 20,
  coverNoteMax: 2000,
  recruiterNotesMax: 1000,
  salaryMinCap: 2000000,
  salaryMaxCap: 3000000,
  yearsExpMax: 60,
} as const;

export const DEPARTMENTS: Department[] = [
  'Engineering',
  'Design',
  'Product',
  'Data',
  'Operations',
  'Marketing',
  'Finance',
];

export const WORK_MODES: WorkMode[] = ['remote', 'hybrid', 'onsite'];
export const EMPLOYMENT_TYPES: EmploymentType[] = ['full-time', 'contract', 'part-time', 'internship'];
export const EXPERIENCE_LEVELS: ExperienceLevel[] = ['entry', 'mid', 'senior', 'staff', 'lead'];
export const CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'GBP'];

export function sanitizeText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function isValidOptionalHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed === '') return true;
  return trimmed.length <= FIELD_LIMITS.portfolioUrlMax && URL_PATTERN.test(trimmed);
}

export function formatSalaryRange(min: number, max: number, currency: CurrencyCode): string {
  const symbol = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  const fmt = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`);
  return `${symbol}${fmt(min)} – ${symbol}${fmt(max)} ${currency}`;
}
