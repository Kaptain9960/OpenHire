import {
  CheckCircle2,
  Clock,
  FileCheck2,
  PauseCircle,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { ApplicationStage, JobStatus } from '../types';

const STAGE_CONFIG: Record<
  ApplicationStage,
  { label: string; style: string; Icon: typeof Clock }
> = {
  submitted: {
    label: 'Submitted',
    style: 'text-slate-700 bg-slate-100 border-slate-200',
    Icon: FileCheck2,
  },
  reviewing: {
    label: 'In Review',
    style: 'text-blue-800 bg-blue-50 border-blue-200',
    Icon: Clock,
  },
  interview: {
    label: 'Interview',
    style: 'text-amber-800 bg-amber-50 border-amber-200',
    Icon: Sparkles,
  },
  offer: {
    label: 'Offer Extended',
    style: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    Icon: UserCheck,
  },
  hired: {
    label: 'Hired',
    style: 'text-emerald-900 bg-emerald-100 border-emerald-300',
    Icon: CheckCircle2,
  },
  rejected: {
    label: 'Not Selected',
    style: 'text-red-800 bg-red-50 border-red-200',
    Icon: XCircle,
  },
  withdrawn: {
    label: 'Withdrawn',
    style: 'text-slate-600 bg-slate-100 border-slate-200',
    Icon: PauseCircle,
  },
};

const JOB_STATUS_CONFIG: Record<
  JobStatus,
  { label: string; style: string; Icon: typeof CheckCircle2 }
> = {
  open: {
    label: 'Open',
    style: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    Icon: CheckCircle2,
  },
  paused: {
    label: 'Paused',
    style: 'text-amber-800 bg-amber-50 border-amber-200',
    Icon: PauseCircle,
  },
  closed: {
    label: 'Closed',
    style: 'text-slate-700 bg-slate-100 border-slate-200',
    Icon: XCircle,
  },
};

export function StageIndicator({ stage }: { stage: ApplicationStage }) {
  const { label, style, Icon } = STAGE_CONFIG[stage];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded-md whitespace-nowrap shrink-0 ${style}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function JobStatusIndicator({ status }: { status: JobStatus }) {
  const { label, style, Icon } = JOB_STATUS_CONFIG[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded-md whitespace-nowrap shrink-0 ${style}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
