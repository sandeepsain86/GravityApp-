export interface OpenJobSummary {
  id: string | number;
  status?: string;
}

export interface ServiceOfferSummary {
  jobType?: string;
  offerState?: 'available';
}

export function firstNewOpenJob<T extends OpenJobSummary>(
  jobs: T[],
  previousOpenIds: Set<string>,
): T | null {
  return jobs.find((job) => job.status === 'open' && !previousOpenIds.has(String(job.id))) || null;
}

export function canAcceptJob(job: ServiceOfferSummary): boolean {
  if (job.jobType !== 'service') return true;
  return job.offerState === 'available';
}
