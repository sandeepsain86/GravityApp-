const assert = require('node:assert/strict');
const test = require('node:test');
const JobCoreService = require('./jobCoreService');

test('open service jobs are available to eligible partners without exposing customer details', async (t) => {
  const originalListEligibleJobs = JobCoreService.listEligibleOpenJobs;

  JobCoreService.listEligibleOpenJobs = async () => [
    {
      id: 21,
      jobType: 'service',
      status: 'open',
      customerName: 'Customer A',
      customerCompany: 'Company A',
      customerPhoneMasked: '******1234',
      siteAddress: 'Exact address',
      siteLatitude: 18.52,
      siteLongitude: 73.85,
    },
  ];

  t.after(() => {
    JobCoreService.listEligibleOpenJobs = originalListEligibleJobs;
  });

  const firstPartnerJobs = await JobCoreService.listOpenJobs({
    id: 4,
    role: 'service_partner',
    is_online: false,
    is_busy: false,
  });
  const secondPartnerJobs = await JobCoreService.listOpenJobs({
    id: 5,
    role: 'service_partner',
    is_online: true,
    is_busy: false,
  });

  for (const jobs of [firstPartnerJobs, secondPartnerJobs]) {
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].offerState, 'available');
    assert.equal('offerExpiresAt' in jobs[0], false);
    assert.equal(jobs[0].customerName, 'Hidden');
    assert.equal(jobs[0].customerCompany, 'Hidden');
    assert.equal(jobs[0].customerPhoneMasked, null);
    assert.equal(jobs[0].siteAddress, '');
    assert.equal(jobs[0].siteLatitude, null);
    assert.equal(jobs[0].siteLongitude, null);
  }
});
