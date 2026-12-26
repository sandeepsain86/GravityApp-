const assert = require('node:assert/strict');
const test = require('node:test');
const JobCoreService = require('./jobCoreService');
const { PartnerResponseModel } = require('../../models/energy_provider/MarketplaceModels');

test('partners who are not approved cannot see open jobs', async () => {
  const jobs = await JobCoreService.listEligibleOpenJobs({
    id: 8,
    role: 'service_partner',
    status: 'pending',
  });

  assert.deepEqual(jobs, []);
});

test('open service jobs are available to every eligible partner without exposing customer details', async (t) => {
  const originalListEligibleJobs = JobCoreService.listEligibleOpenJobs;
  const originalFindByJob = PartnerResponseModel.findByJob;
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
    {
      id: 23,
      jobType: 'service',
      status: 'accepted',
      customerName: 'Customer C',
      customerCompany: 'Company C',
      siteAddress: 'Exact address C',
    },
  ];
  JobCoreService.listEligibleOpenJobs = async () => jobs;
  PartnerResponseModel.findByJob = async (jobId) => [{
    job_id: jobId,
    partner_id: 4,
    response: 'offered',
    offer_expires_at: new Date(Date.now() + 40_000).toISOString(),
  }];

  t.after(() => {
    JobCoreService.listEligibleOpenJobs = originalListEligibleJobs;
    PartnerResponseModel.findByJob = originalFindByJob;
  });

  const firstPartnerJobs = await JobCoreService.listOpenJobs({
    id: 4,
    role: 'service_partner',
    status: 'approved',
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
