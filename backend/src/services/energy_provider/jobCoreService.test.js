const assert = require('node:assert/strict');
const test = require('node:test');
const JobCoreService = require('./jobCoreService');

test('open service jobs are available to every eligible partner without exposing customer details', async (t) => {
  const originalListEligibleJobs = JobCoreService.listEligibleOpenJobs;
  const jobs = [
    {
      id: 21,
      jobType: 'service',
      status: 'open',
      customerName: 'Customer A',
      customerCompany: 'Company A',
      customerPhoneMasked: '987****3210',
      siteAddress: 'Exact address A',
      siteLatitude: 18.52,
      siteLongitude: 73.85,
    },
    {
      id: 22,
      jobType: 'service',
      status: 'open',
      customerName: 'Customer B',
      customerCompany: 'Company B',
      customerPhoneMasked: '987****3211',
      siteAddress: 'Exact address B',
      siteLatitude: 18.53,
      siteLongitude: 73.86,
    },
  ];
  JobCoreService.listEligibleOpenJobs = async () => jobs;

  t.after(() => {
    JobCoreService.listEligibleOpenJobs = originalListEligibleJobs;
  });

  const firstPartnerJobs = await JobCoreService.listOpenJobs({
    id: 4,
    role: 'service_partner',
  });

  assert.equal(firstPartnerJobs.length, 2);
  for (const job of firstPartnerJobs) {
    assert.equal(job.offerState, 'available');
    assert.equal(job.customerName, 'Hidden');
    assert.equal(job.customerCompany, 'Hidden');
    assert.equal(job.customerPhoneMasked, null);
    assert.equal(job.siteAddress, '');
    assert.equal(job.siteLatitude, null);
    assert.equal(job.siteLongitude, null);
  }
});
