import { Timestamp } from 'firebase/firestore';

export type WorkspaceMode = 'candidate' | 'hiring';
export type Department = 'Engineering' | 'Design' | 'Product' | 'Data' | 'Operations' | 'Marketing' | 'Finance';
export type WorkMode = 'remote' | 'hybrid' | 'onsite';
export type EmploymentType = 'full-time' | 'contract' | 'part-time' | 'internship';
export type ExperienceLevel = 'entry' | 'mid' | 'senior' | 'staff' | 'lead';
export type CurrencyCode = 'USD' | 'EUR' | 'GBP';
export type JobStatus = 'open' | 'paused' | 'closed';
export type ApplicationStage =
  | 'submitted'
  | 'reviewing'
  | 'interview'
  | 'offer'
  | 'hired'
  | 'rejected'
  | 'withdrawn';

export type GlobalSector =
  | 'Tech & Engineering'
  | 'Education'
  | 'Agriculture'
  | 'Healthcare'
  | 'Design'
  | 'Product'
  | 'Data & Analytics'
  | 'Finance & Legal'
  | 'Marketing & Sales'
  | 'Operations & HR';

export interface GlobalJob {
  id: string;
  title: string;
  companyName: string;
  sector: GlobalSector;
  country: string;
  location: string;
  workMode: WorkMode;
  employmentType: string;
  salaryLabel: string;
  summary: string;
  description: string;
  tags: string[];
  sourceName: string;
  applyUrl: string;
  publishedAt: string;
  fetchedAt: string;
  isNew: boolean;
}

export interface GlobalAggregatorMeta {
  totalCount: number;
  lastSyncedAt: string | null;
  nextSyncAt: string | null;
  syncIntervalSeconds: number;
  isSyncing: boolean;
  activeSources: { name: string; count: number; ok: boolean }[];
  countries: { name: string; count: number }[];
  sectors: { name: GlobalSector; count: number }[];
  newInLastSync: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  headline: string;
  workspaceMode: WorkspaceMode;
  companyName: string;
  location: string;
  bio: string;
  portfolioUrl: string;
  skills: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivate {
  uid: string;
  email: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Job {
  id: string;
  title: string;
  companyName: string;
  department: Department;
  location: string;
  workMode: WorkMode;
  employmentType: EmploymentType;
  experienceLevel: ExperienceLevel;
  salaryMin: number;
  salaryMax: number;
  currency: CurrencyCode;
  summary: string;
  description: string;
  requirements: string[];
  status: JobStatus;
  recruiterId: string;
  recruiterName: string;
  applicationsCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Application {
  id: string;
  jobId: string;
  jobTitle: string;
  companyName: string;
  recruiterId: string;
  candidateId: string;
  candidateName: string;
  candidateHeadline: string;
  coverNote: string;
  portfolioUrl: string;
  yearsExperience: number;
  stage: ApplicationStage;
  recruiterNotes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SavedJob {
  id: string;
  jobId: string;
  userId: string;
  jobTitle: string;
  companyName: string;
  location: string;
  createdAt?: Timestamp;
}
