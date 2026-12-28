import { describe, expect, it } from '@jest/globals';
import { canAcceptJob, firstNewOpenJob, unseenOpenJobs } from '../jobFeed';

describe('firstNewOpenJob', () => {
  it('finds an open request that arrived since the previous feed refresh', () => {
    const jobs = [
      { id: 1, status: 'open' },
      { id: 2, status: 'open' },
    ];

    expect(firstNewOpenJob(jobs, new Set(['1']))).toEqual(jobs[1]);
  });

  describe('service offer availability', () => {
    it('allows every eligible partner to accept an open service request', () => {
      expect(canAcceptJob({
        jobType: 'service',
        offerState: 'available',
      })).toBe(true);
    });

    it('allows open service compatibility payloads while respecting explicit unavailability', () => {
      expect(canAcceptJob({ jobType: 'service' })).toBe(true);
      expect(canAcceptJob({ jobType: 'service', offerState: 'unavailable' })).toBe(false);
      expect(canAcceptJob({ jobType: 'repair' })).toBe(true);
    });

    it('rejects expired service offers', () => {
      expect(canAcceptJob({
        jobType: 'service',
        offerState: 'available',
        offerExpiresAt: new Date(Date.now() - 1000).toISOString(),
      })).toBe(false);
    });

  });

  it('ignores existing and non-open jobs', () => {
    expect(firstNewOpenJob([
      { id: 1, status: 'open' },
      { id: 2, status: 'accepted' },
    ], new Set(['1']))).toBeNull();
  });

  it('returns a job once for popup seen-id tracking', () => {
    const jobs = [
      { id: 10, status: 'open', jobType: 'service', offerState: 'available' as const },
      { id: 11, status: 'open', jobType: 'service', offerState: 'available' as const },
    ];

    expect(unseenOpenJobs(jobs, new Set(['10']))).toEqual([jobs[1]]);
  });
});
