import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { FIELD_LIMITS, isValidOptionalHttpUrl, sanitizeText } from '../lib/validation';
import {
  Application,
  ApplicationStage,
  CurrencyCode,
  Department,
  EmploymentType,
  ExperienceLevel,
  Job,
  JobStatus,
  SavedJob,
  WorkMode,
} from '../types';

export interface JobFormInput {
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
  status: 'open' | 'paused';
}

export interface ApplicationFormInput {
  candidateName: string;
  candidateHeadline: string;
  coverNote: string;
  portfolioUrl: string;
  yearsExperience: number;
}

function sortByCreatedDesc<T extends { createdAt?: { toMillis?: () => number } }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aMs = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
    const bMs = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
    return bMs - aMs;
  });
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function fetchOpenJobs(): Promise<Job[]> {
  const path = 'jobs';
  try {
    const q = query(collection(db, path), where('status', '==', 'open'), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Job, 'id'>) }));
    return sortByCreatedDesc(items);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchRecruiterJobs(uid: string): Promise<Job[]> {
  const path = 'jobs';
  try {
    const q = query(collection(db, path), where('recruiterId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Job, 'id'>) }));
    return sortByCreatedDesc(items);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchCandidateApplications(uid: string): Promise<Application[]> {
  const path = 'applications';
  try {
    const q = query(collection(db, path), where('candidateId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Application, 'id'>) }));
    return sortByCreatedDesc(items);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchRecruiterApplications(uid: string): Promise<Application[]> {
  const path = 'applications';
  try {
    const q = query(collection(db, path), where('recruiterId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Application, 'id'>) }));
    return sortByCreatedDesc(items);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchSavedJobs(uid: string): Promise<SavedJob[]> {
  const path = 'savedJobs';
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavedJob, 'id'>) }));
    return sortByCreatedDesc(items);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function validateAndSanitizeJob(input: JobFormInput) {
  const title = sanitizeText(input.title, FIELD_LIMITS.jobTitleMax);
  const companyName = sanitizeText(input.companyName, FIELD_LIMITS.companyNameMax);
  const location = sanitizeText(input.location, FIELD_LIMITS.locationMax);
  const summary = sanitizeText(input.summary, FIELD_LIMITS.summaryMax);
  const description = sanitizeText(input.description, FIELD_LIMITS.descriptionMax);
  const requirements = input.requirements
    .map((r) => sanitizeText(r, FIELD_LIMITS.requirementMax))
    .filter((r) => r.length >= FIELD_LIMITS.requirementMin)
    .slice(0, FIELD_LIMITS.requirementsMaxCount);

  if (title.length < FIELD_LIMITS.jobTitleMin) {
    throw new Error(`Role title must be at least ${FIELD_LIMITS.jobTitleMin} characters.`);
  }
  if (companyName.length < FIELD_LIMITS.companyNameMin) {
    throw new Error(`Company name must be at least ${FIELD_LIMITS.companyNameMin} characters.`);
  }
  if (location.length < FIELD_LIMITS.locationMin) {
    throw new Error(`Location must be at least ${FIELD_LIMITS.locationMin} characters.`);
  }
  if (summary.length < FIELD_LIMITS.summaryMin) {
    throw new Error(`Summary must be at least ${FIELD_LIMITS.summaryMin} characters.`);
  }
  if (description.length < FIELD_LIMITS.descriptionMin) {
    throw new Error(`Full role description must be at least ${FIELD_LIMITS.descriptionMin} characters.`);
  }
  if (requirements.length === 0) {
    throw new Error('Add at least one clear role requirement.');
  }

  const salaryMin = Math.max(0, Math.min(FIELD_LIMITS.salaryMinCap, Math.round(Number(input.salaryMin) || 0)));
  const salaryMax = Math.max(salaryMin, Math.min(FIELD_LIMITS.salaryMaxCap, Math.round(Number(input.salaryMax) || salaryMin)));

  return {
    title,
    companyName,
    department: input.department,
    location,
    workMode: input.workMode,
    employmentType: input.employmentType,
    experienceLevel: input.experienceLevel,
    salaryMin,
    salaryMax,
    currency: input.currency,
    summary,
    description,
    requirements,
    status: input.status,
  };
}

export async function createJob(uid: string, recruiterName: string, input: JobFormInput): Promise<string> {
  const clean = validateAndSanitizeJob(input);
  const safeRecruiterName = sanitizeText(recruiterName || 'Hiring Lead', FIELD_LIMITS.displayNameMax);
  const jobId = generateId('job');
  const path = `jobs/${jobId}`;

  try {
    await setDoc(doc(db, 'jobs', jobId), {
      ...clean,
      recruiterId: uid,
      recruiterName: safeRecruiterName.length >= 2 ? safeRecruiterName : 'Hiring Lead',
      applicationsCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return jobId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateJob(
  jobId: string,
  recruiterName: string,
  updates: Omit<Partial<JobFormInput>, 'status'> & { status?: JobStatus }
): Promise<void> {
  const path = `jobs/${jobId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.title !== undefined) payload.title = sanitizeText(updates.title, FIELD_LIMITS.jobTitleMax);
  if (updates.companyName !== undefined) payload.companyName = sanitizeText(updates.companyName, FIELD_LIMITS.companyNameMax);
  if (updates.department !== undefined) payload.department = updates.department;
  if (updates.location !== undefined) payload.location = sanitizeText(updates.location, FIELD_LIMITS.locationMax);
  if (updates.workMode !== undefined) payload.workMode = updates.workMode;
  if (updates.employmentType !== undefined) payload.employmentType = updates.employmentType;
  if (updates.experienceLevel !== undefined) payload.experienceLevel = updates.experienceLevel;
  if (updates.salaryMin !== undefined) payload.salaryMin = Math.max(0, Math.round(updates.salaryMin));
  if (updates.salaryMax !== undefined) payload.salaryMax = Math.max(0, Math.round(updates.salaryMax));
  if (updates.currency !== undefined) payload.currency = updates.currency;
  if (updates.summary !== undefined) payload.summary = sanitizeText(updates.summary, FIELD_LIMITS.summaryMax);
  if (updates.description !== undefined) payload.description = sanitizeText(updates.description, FIELD_LIMITS.descriptionMax);
  if (updates.requirements !== undefined) {
    payload.requirements = updates.requirements
      .map((r) => sanitizeText(r, FIELD_LIMITS.requirementMax))
      .filter((r) => r.length >= FIELD_LIMITS.requirementMin)
      .slice(0, FIELD_LIMITS.requirementsMaxCount);
  }
  if (updates.status !== undefined) payload.status = updates.status;
  if (recruiterName) payload.recruiterName = sanitizeText(recruiterName, FIELD_LIMITS.displayNameMax);

  try {
    await updateDoc(doc(db, 'jobs', jobId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitApplication(job: Job, candidateId: string, input: ApplicationFormInput): Promise<void> {
  const candidateName = sanitizeText(input.candidateName, FIELD_LIMITS.displayNameMax);
  const candidateHeadline = sanitizeText(input.candidateHeadline, FIELD_LIMITS.headlineMax);
  const coverNote = sanitizeText(input.coverNote, FIELD_LIMITS.coverNoteMax);
  const portfolioUrl = sanitizeText(input.portfolioUrl, FIELD_LIMITS.portfolioUrlMax);
  const yearsExperience = Math.max(0, Math.min(FIELD_LIMITS.yearsExpMax, Math.round(Number(input.yearsExperience) || 0)));

  if (candidateName.length < FIELD_LIMITS.displayNameMin) {
    throw new Error(`Full name must be at least ${FIELD_LIMITS.displayNameMin} characters.`);
  }
  if (candidateHeadline.length < FIELD_LIMITS.headlineMin) {
    throw new Error('Please add a brief professional headline.');
  }
  if (coverNote.length < FIELD_LIMITS.coverNoteMin) {
    throw new Error(`Cover note must be at least ${FIELD_LIMITS.coverNoteMin} characters.`);
  }
  if (!isValidOptionalHttpUrl(portfolioUrl)) {
    throw new Error('Portfolio URL must begin with http:// or https://.');
  }
  if (job.recruiterId === candidateId) {
    throw new Error('You cannot apply to a role you posted.');
  }

  const applicationId = `${job.id}_${candidateId}`;
  const path = `applications/${applicationId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'applications', applicationId), {
      jobId: job.id,
      jobTitle: sanitizeText(job.title, FIELD_LIMITS.jobTitleMax),
      companyName: sanitizeText(job.companyName, FIELD_LIMITS.companyNameMax),
      recruiterId: job.recruiterId,
      candidateId,
      candidateName,
      candidateHeadline,
      coverNote,
      portfolioUrl,
      yearsExperience,
      stage: 'submitted',
      recruiterNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'jobs', job.id), {
      applicationsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateApplicationStage(
  applicationId: string,
  stage: Exclude<ApplicationStage, 'withdrawn'>,
  recruiterNotes: string
): Promise<void> {
  const path = `applications/${applicationId}`;
  try {
    await updateDoc(doc(db, 'applications', applicationId), {
      stage,
      recruiterNotes: sanitizeText(recruiterNotes, FIELD_LIMITS.recruiterNotesMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function withdrawApplication(applicationId: string): Promise<void> {
  const path = `applications/${applicationId}`;
  try {
    await updateDoc(doc(db, 'applications', applicationId), {
      stage: 'withdrawn',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleSavedJob(job: Job, userId: string, currentlySaved: boolean): Promise<void> {
  const savedId = `${job.id}_${userId}`;
  const path = `savedJobs/${savedId}`;
  try {
    if (currentlySaved) {
      await deleteDoc(doc(db, 'savedJobs', savedId));
    } else {
      await setDoc(doc(db, 'savedJobs', savedId), {
        jobId: job.id,
        userId,
        jobTitle: sanitizeText(job.title, FIELD_LIMITS.jobTitleMax),
        companyName: sanitizeText(job.companyName, FIELD_LIMITS.companyNameMax),
        location: sanitizeText(job.location, FIELD_LIMITS.locationMax),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, currentlySaved ? OperationType.DELETE : OperationType.CREATE, path);
  }
}

const SAMPLE_ROLES: JobFormInput[] = [
  {
    title: 'Senior Distributed Systems Engineer',
    companyName: 'Verve Cloud',
    department: 'Engineering',
    location: 'San Francisco, CA',
    workMode: 'hybrid',
    employmentType: 'full-time',
    experienceLevel: 'senior',
    salaryMin: 185000,
    salaryMax: 230000,
    currency: 'USD',
    summary: 'Architect high-throughput event ingestion pipelines and consensus-backed storage nodes serving real-time enterprise telemetry.',
    description:
      'You will join the Core Infrastructure group to design resilient multi-region data pipelines, optimize tail-latency across storage shards, and mentor engineers across backend guilds. Our stack centers on TypeScript, Go, and globally replicated databases with strict reliability SLOs.',
    requirements: [
      '5+ years building production distributed services or storage engines',
      'Deep fluency in Go, Rust, or TypeScript with strong systems profiling',
      'Experience operating multi-region cloud workloads with clear SLOs',
      'Track record of clear technical RFC writing and cross-team mentorship',
    ],
    status: 'open',
  },
  {
    title: 'Staff Product Designer, Design Systems',
    companyName: 'Fieldwork Studio',
    department: 'Design',
    location: 'New York, NY',
    workMode: 'remote',
    employmentType: 'full-time',
    experienceLevel: 'staff',
    salaryMin: 170000,
    salaryMax: 210000,
    currency: 'USD',
    summary: 'Lead typography, token architecture, and accessible component patterns across our collaborative workspace suite.',
    description:
      'As Staff Product Designer for Design Systems, you will partner closely with frontend engineering leads to maintain a cohesive visual grammar across web and mobile surfaces. You will own component API ergonomics, WCAG AA accessibility audits, and design documentation.',
    requirements: [
      '6+ years shipping production web applications and component libraries',
      'Mastery of Figma variables, typographic hierarchy, and CSS layout math',
      'Hands-on prototyping familiarity with React and Tailwind CSS',
    ],
    status: 'open',
  },
  {
    title: 'Product Manager, Hiring Workflows',
    companyName: 'Northstar Talent',
    department: 'Product',
    location: 'London, UK',
    workMode: 'hybrid',
    employmentType: 'full-time',
    experienceLevel: 'mid',
    salaryMin: 95000,
    salaryMax: 125000,
    currency: 'GBP',
    summary: 'Shape structured interviewing, candidate evaluation scorecards, and equitable pipeline automation for fast-growing teams.',
    description:
      'Own the end-to-end hiring workflow roadmap from requisition intake to offer acceptance. You will conduct weekly user research with engineering managers and talent partners, define crisp product specs, and ship measurable reductions in time-to-decision.',
    requirements: [
      '3+ years in B2B SaaS product management or workflow tooling',
      'Strong analytical fluency in funnel metrics and cohort retention',
      'Demonstrated ability to simplify complex multi-stakeholder permissions',
    ],
    status: 'open',
  },
  {
    title: 'Analytics Engineer, People & Growth',
    companyName: 'Kestrel Labs',
    department: 'Data',
    location: 'Berlin, Germany',
    workMode: 'remote',
    employmentType: 'full-time',
    experienceLevel: 'mid',
    salaryMin: 85000,
    salaryMax: 112000,
    currency: 'EUR',
    summary: 'Transform raw application funnel events into trusted warehouse models powering executive capacity planning.',
    description:
      'Work alongside Finance and Talent Operations to build tested SQL transformations, forecast hiring velocity by department, and maintain clean semantic metrics across the organization.',
    requirements: [
      '3+ years with SQL modeling, dbt, and columnar cloud warehouses',
      'Strong data quality testing habits and clear stakeholder communication',
      'Experience partnering with Operations or Finance teams on headcount models',
    ],
    status: 'open',
  },
  {
    title: 'Frontend Platform Engineer',
    companyName: 'Loomis Instruments',
    department: 'Engineering',
    location: 'Austin, TX',
    workMode: 'onsite',
    employmentType: 'full-time',
    experienceLevel: 'mid',
    salaryMin: 145000,
    salaryMax: 175000,
    currency: 'USD',
    summary: 'Build sub-50ms interactive telemetry views, keyboard-first navigation, and strict type-safe client SDK layers.',
    description:
      'You will craft fast, resilient web interfaces in React 19 and TypeScript for technical operators monitoring hardware fleets. Responsibilities include virtualized data grids, client-side caching, and build performance optimization.',
    requirements: [
      '3+ years shipping modern React and TypeScript applications',
      'Strong understanding of browser rendering budgets and Web Vitals',
      'Commitment to automated testing and clean, maintainable component APIs',
    ],
    status: 'open',
  },
];

export async function seedSampleJobs(uid: string, recruiterName: string): Promise<number> {
  const safeName = sanitizeText(recruiterName || 'Hiring Team', FIELD_LIMITS.displayNameMax);
  const batch = writeBatch(db);
  for (let i = 0; i < SAMPLE_ROLES.length; i++) {
    const role = SAMPLE_ROLES[i];
    const id = `sample_role_${Date.now()}_${i}`;
    batch.set(doc(db, 'jobs', id), {
      ...role,
      recruiterId: uid,
      recruiterName: safeName.length >= 2 ? safeName : 'Hiring Team',
      applicationsCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    return SAMPLE_ROLES.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'jobs');
  }
}
