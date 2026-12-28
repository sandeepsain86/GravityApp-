import { apiService } from '../../services/api';

export interface OpenJobSummary {
  id: string | number;
  status?: string;
}

export interface ServiceOfferSummary {
  jobType?: string;
  offerState?: 'available' | 'unavailable';
  offerExpiresAt?: string | null;
}

export function firstNewOpenJob<T extends OpenJobSummary>(
  jobs: T[],
  previousOpenIds: Set<string>,
): T | null {
  return jobs.find((job) => job.status === 'open' && !previousOpenIds.has(String(job.id))) || null;
}

export function canAcceptJob(job: ServiceOfferSummary): boolean {
  if (job.jobType !== 'service') return true;
  if (job.offerState === 'unavailable') return false;
  if (job.offerExpiresAt) {
    const expiresAt = new Date(job.offerExpiresAt).getTime();
    if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) return false;
  }
  return true;
}

export function unseenOpenJobs<T extends OpenJobSummary & ServiceOfferSummary>(
  jobs: T[],
  seenIds: Set<string>,
): T[] {
  return jobs.filter((job) =>
    job.status === 'open'
    && canAcceptJob(job)
    && !seenIds.has(String(job.id))
  );
}

export async function acceptOpenJob(job: ServiceOfferSummary & { id: string | number; jobType?: string }) {
  if (job.jobType === 'delivery') {
    return apiService.acceptDelivery(job.id);
  }
  return apiService.acceptJob(job.id);
}
