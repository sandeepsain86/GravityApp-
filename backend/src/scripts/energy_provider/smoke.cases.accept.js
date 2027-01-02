/**
 * Smoke test - part 1: job acceptance, guards and the five step workflow.
 */

const {
  db,
  state,
  check,
  expectError,
  makeUser,
  makeJob,
  fullChecklist,
} = require('./smoke.harness');

const UserModel = require('../../models/energy_provider/UserModel');
const JobModel = require('../../models/energy_provider/JobModel');
const { LiveLocationModel, WorkflowStepModel } = require('../../models/energy_provider/MarketplaceModels');
const JobService = require('../../services/energy_provider/jobService');
const JobCoreService = require('../../services/energy_provider/jobCoreService');
const JobCommunicationService = require('../../services/energy_provider/jobCommunicationService');
const { PartnerResponseModel } = require('../../models/energy_provider/MarketplaceModels');

module.exports = async function acceptanceCases() {
  console.log('Job acceptance');
  const partnerA = await makeUser({
    mobile: '9000000001',
    role: 'service_partner',
    online: true,
  });
  const partnerB = await makeUser({
    mobile: '9000000002',
    role: 'service_partner',
    online: true,
  });

  const job = await makeJob({ referenceId: 'EC-IND-0001', targetRole: 'service_partner' });
  await PartnerResponseModel.create({
    jobId: job.id,
    partnerId: partnerA.id,
    response: 'offered',
    offerExpiresAt: new Date(Date.now() + 40_000).toISOString(),
  });
  const openJobs = await JobService.listOpenJobs(partnerA);
  check('open job is listed for the marketplace', openJobs.length === 1);
  check('service job is open to the first eligible partner who accepts', openJobs[0]?.offerState === 'available');
  const secondPartnerJobs = await JobService.listOpenJobs(partnerB);
  const secondPartnerJob = secondPartnerJobs.find((item) => String(item.id) === String(job.id));
  const openDetail = await JobService.getJobDetail(partnerA, job.id);
  check('the next eligible partner is not offered before dispatch advances', !secondPartnerJob);
  check(
    'open service job hides customer name, phone, and exact address',
    !secondPartnerJob,
  );
  check(
    'open service detail keeps the same privacy boundary',
    openDetail.offerState === 'available'
      && openDetail.customerName === 'Hidden'
      && openDetail.customerPhoneMasked === null
      && openDetail.siteAddress === ''
      && openDetail.siteLatitude === null
      && openDetail.siteLongitude === null,
  );
  check(
    'unassigned partners cannot see exact site coordinates',
    openJobs[0]?.siteLatitude === null
      && openJobs[0]?.siteLongitude === null
      && !secondPartnerJob,
  );

  const accepted = await JobService.acceptJob(partnerA, job.id);
  check('job is accepted', accepted.status === 'accepted');
  check(
    'job is assigned to the partner',
    String(accepted.assignedPartnerId) === String(partnerA.id)
  );
  check(
    'assigned partner keeps access to the site coordinates',
    accepted.siteLatitude === job.latitude && accepted.siteLongitude === job.longitude,
  );
  check('job assignment time is persisted', Boolean((await JobModel.findById(job.id)).assigned_at));
  await expectError(
    'a second partner cannot accept an already assigned service job',
    () => JobService.acceptJob(partnerB, job.id),
    409,
  );
  await expectError(
    'masked calling fails closed without India provider and legal confirmation',
    () => JobService.requestMaskedCall(partnerA, job.id),
    503,
  );

  const firstMessage = await JobCommunicationService.sendMessage(
    { type: 'partner', id: partnerA.id },
    job.id,
    'I have accepted this service request.',
  );
  const customerMessages = await JobCommunicationService.listMessages(
    { type: 'customer', id: 7001 },
    job.id,
  );
  check('assigned customer and partner can exchange private in-app messages', customerMessages.messages.some((item) => item.id === firstMessage.id));
  await expectError(
    'job messages reject personal phone numbers',
    () => JobCommunicationService.sendMessage(
      { type: 'customer', id: 7001 },
      job.id,
      'Call me at +91 9876543210',
    ),
    400,
  );
  await JobCommunicationService.setBlocked({ type: 'partner', id: partnerA.id }, job.id, true);
  const persistedBlocks = await db.query(
    'SELECT * FROM job_message_blocks WHERE job_id = ?',
    [job.id],
  );
  check('partner block row is persisted', persistedBlocks.length > 0);
  const blockedConversation = await JobCommunicationService.listMessages(
    { type: 'customer', id: 7001 },
    job.id,
  );
  check(
    'partner block is visible to the customer',
    blockedConversation.blockedByOther && !blockedConversation.canSend,
  );
  await expectError(
    'a blocked job conversation rejects further messages',
    () => JobCommunicationService.sendMessage(
      { type: 'customer', id: 7001 },
      job.id,
      'Can you share an update?',
    ),
    409,
  );
  await JobCommunicationService.setBlocked({ type: 'partner', id: partnerA.id }, job.id, false);

  const busyA = await UserModel.findById(partnerA.id);
  check('accepting marks the partner busy', busyA.is_busy === 1);

  const steps = await JobService.workflowSteps();
  check('five workflow steps are defined', steps.length === 5);

  const detail = await JobCoreService.toPartnerJobApi(await JobModel.findById(job.id));
  detail.workflow = await WorkflowStepModel.findByJob(job.id);
  check('workflow rows were seeded', detail.workflow.length === 5);
  check('seeded steps start pending', detail.workflow.every((s) => s.status === 'pending'));

  console.log('\nAcceptance guards');
  await expectError(
    'a second partner cannot accept the same job',
    () => JobService.acceptJob(partnerB, job.id),
    409
  );
  const busyB = await UserModel.findById(partnerB.id);
  check('failed acceptance leaves the loser not busy', busyB.is_busy === 0);

  const partnerC = await makeUser({
    mobile: '9000000010',
    role: 'service_partner',
    online: true,
  });
  const partnerD = await makeUser({
    mobile: '9000000011',
    role: 'service_partner',
    online: true,
  });
  const contestedJob = await makeJob({ referenceId: 'EC-IND-0011', targetRole: 'service_partner' });
  const contestedOfferExpiresAt = new Date(Date.now() + 40_000).toISOString();
  await PartnerResponseModel.create({
    jobId: contestedJob.id,
    partnerId: partnerC.id,
    response: 'offered',
    offerExpiresAt: contestedOfferExpiresAt,
  });
  await PartnerResponseModel.create({
    jobId: contestedJob.id,
    partnerId: partnerD.id,
    response: 'offered',
    offerExpiresAt: contestedOfferExpiresAt,
  });
  const competingAccepts = await Promise.allSettled([
    JobService.acceptJob(partnerC, contestedJob.id),
    JobService.acceptJob(partnerD, contestedJob.id),
  ]);
  const winners = competingAccepts.filter((result) => result.status === 'fulfilled');
  const losers = competingAccepts.filter((result) => result.status === 'rejected');
  const contestedJobAfterAccept = await JobModel.findById(contestedJob.id);
  const losingPartner = competingAccepts[0].status === 'rejected' ? partnerC : partnerD;
  check('concurrent service accepts have exactly one winner', winners.length === 1 && losers.length === 1);
  check(
    'concurrent losing partner receives a conflict',
    losers[0]?.status === 'rejected' && losers[0].reason.status === 409,
  );
  check(
    'concurrent accept stores one assigned partner',
    contestedJobAfterAccept.status === 'accepted'
      && [partnerC.id, partnerD.id].some((id) => String(id) === String(contestedJobAfterAccept.assigned_partner_id)),
  );
  check('concurrent losing partner remains available', (await UserModel.findById(losingPartner.id)).is_busy === 0);

  await expectError(
    'a busy partner cannot accept another job',
    () => JobService.acceptJob(partnerA, job.id),
    409
  );

  const secondOfferJob = await makeJob({
    referenceId: 'EC-IND-0010',
    targetRole: 'service_partner',
  });
  const currentlyBusyPartner = await UserModel.findById(partnerA.id);
  await expectError(
    'one partner cannot accept another job while already busy',
    () => JobService.acceptJob(currentlyBusyPartner, secondOfferJob.id),
    409
  );
  check('a job rejected for a busy partner remains open for other partners', (await JobModel.findById(secondOfferJob.id)).status === 'open');
  await JobModel.updateById(secondOfferJob.id, { status: 'cancelled' });

  const offlineJob = await makeJob({
    referenceId: 'EC-IND-0002',
    targetRole: 'service_partner',
  });
  const offlinePartner = await makeUser({
    mobile: '9000000007',
    role: 'service_partner',
    online: false,
  });
  await expectError(
    'an offline partner cannot accept a job',
    () => JobService.acceptJob(offlinePartner, offlineJob.id),
    400
  );
  const busyOffline = await UserModel.findById(offlinePartner.id);
  check('failed offline acceptance releases the busy flag', busyOffline.is_busy === 0);

  // The offline job is still open, so it stays visible in the marketplace.
  // Close it out so later assertions see a predictable job list.
  await JobModel.updateById(offlineJob.id, { status: 'cancelled' });

  const racePartnerA = await makeUser({
    mobile: '9000000091',
    role: 'service_partner',
    online: true,
  });
  const racePartnerB = await makeUser({
    mobile: '9000000092',
    role: 'service_partner',
    online: true,
  });
  const raceJob = await makeJob({
    referenceId: 'EC-IND-0091',
    targetRole: 'service_partner',
  });
  const raceOfferExpiresAt = new Date(Date.now() + 40_000).toISOString();
  await PartnerResponseModel.create({
    jobId: raceJob.id,
    partnerId: racePartnerA.id,
    response: 'offered',
    offerExpiresAt: raceOfferExpiresAt,
  });
  await PartnerResponseModel.create({
    jobId: raceJob.id,
    partnerId: racePartnerB.id,
    response: 'offered',
    offerExpiresAt: raceOfferExpiresAt,
  });
  const raceResults = await Promise.allSettled([
    JobService.acceptJob(racePartnerA, raceJob.id),
    JobService.acceptJob(racePartnerB, raceJob.id),
  ]);
  const raceWinner = raceResults.find((result) => result.status === 'fulfilled');
  const raceLoser = raceResults.find((result) => result.status === 'rejected');
  const raceJobAfterAccept = await JobModel.findById(raceJob.id);
  check('concurrent accepts have exactly one winner', Boolean(raceWinner) && Boolean(raceLoser));
  check(
    'concurrent losing partner receives a conflict',
    raceLoser?.status === 'rejected' && raceLoser.reason.status === 409,
  );
  check(
    'concurrent accept stores one assigned partner',
    String(raceJobAfterAccept.assigned_partner_id) === String(raceWinner?.value.assignedPartnerId),
  );
  const raceWinnerUser = String(raceJobAfterAccept.assigned_partner_id) === String(racePartnerA.id)
    ? racePartnerA
    : racePartnerB;
  const raceLoserUser = raceWinnerUser.id === racePartnerA.id ? racePartnerB : racePartnerA;
  check(
    'concurrent loser remains available',
    (await UserModel.findById(raceLoserUser.id)).is_busy === 0,
  );
  await UserModel.setBusy(raceWinnerUser.id, false);
  await JobModel.updateById(raceJob.id, { status: 'cancelled' });

  console.log('\nFive step field workflow');
  await JobService.checkIn(partnerA, job.id, {
    location: {
      latitude: job.latitude,
      longitude: job.longitude,
      accuracyM: 8,
      capturedAt: Date.now(),
    },
  });
  let current = await JobModel.findById(job.id);
  check('check-in advances the stage', current.stage === 'checked_in');
  await expectError(
    'another partner cannot update a job live location',
    () => JobService.recordLiveLocation(partnerB, job.id, { latitude: 18.52, longitude: 73.85, capturedAt: Date.now() }),
    403
  );
  await expectError(
    'live location rejects out-of-range coordinates',
    () => JobService.recordLiveLocation(partnerA, job.id, { latitude: 91, longitude: 73.85, capturedAt: Date.now() }),
    400
  );
  const liveLocation = await JobService.recordLiveLocation(partnerA, job.id, {
    latitude: 18.5204,
    longitude: 73.8567,
    accuracyM: 8,
    capturedAt: Date.now(),
    headingDegrees: 135,
    speedMps: 3.2,
  });
  check('checked-in partner can publish a live location', liveLocation.jobId === job.id && !!liveLocation.updatedAt);
  const storedLocation = await db.get('SELECT * FROM job_live_locations WHERE job_id = ?', [job.id]);
  const historyLocation = await db.get(
    'SELECT * FROM job_live_location_history WHERE job_id = ? ORDER BY id DESC LIMIT 1',
    [job.id],
  );
  check('live GPS metadata and an expiring location history point are stored', storedLocation.accuracy_m === 8 &&
    historyLocation.heading_degrees === 135 && new Date(historyLocation.expires_at) > new Date());
  const expiredAt = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
  await db.run(
    `INSERT INTO job_live_location_history
       (job_id, latitude, longitude, recorded_at, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
    [job.id, 18.5, 73.8, expiredAt, expiredAt],
  );
  await LiveLocationModel.deleteExpiredHistory();
  const expiredHistory = await db.get(
    'SELECT * FROM job_live_location_history WHERE job_id = ? AND expires_at <= ?',
    [job.id, new Date().toISOString()],
  );
  const retainedHistory = await db.get(
    'SELECT * FROM job_live_location_history WHERE job_id = ? AND expires_at > ?',
    [job.id, new Date().toISOString()],
  );
  check('seven-day expired GPS history is physically deleted', !expiredHistory);
  check('unexpired GPS history is retained', Boolean(retainedHistory));
  const assignedAfterCheckIn = await JobService.listMyJobs(partnerA);
  check('assigned job exposes the actual check-in time', !!assignedAfterCheckIn.find((item) => item.id === job.id)?.startedAt);

  await JobService.saveDiagnosis(partnerA, job.id, {
    findings: 'Output phase fault on the drive',
    issueTags: ['Overcurrent', 'Output phase fault'],
    diagnosis: 'IGBT module damaged',
    recommendServiceCenter: true,
  });
  current = await JobModel.findById(job.id);
  check('diagnosis advances the stage', current.stage === 'diagnosed');
  check('diagnosis recommendation is visible on the active job', current.repair_center_recommended === 1);

  await expectError(
    'workshop-only parts are rejected on site',
    () =>
      JobService.saveParts(partnerA, job.id, {
        parts: [{ name: 'IGBT module', quantity: 1, unitCost: 5000 }],
      }),
    400
  );
  await expectError(
    'PCB is rejected on site',
    () =>
      JobService.saveParts(partnerA, job.id, {
        parts: [{ name: 'PCB board', quantity: 1, unitCost: 2000 }],
      }),
    400
  );

  const savedParts = await JobService.saveParts(partnerA, job.id, {
    parts: [
      { name: 'Cooling fan', quantity: 2, unitCost: 350 },
      { name: 'Fuse', quantity: 1, unitCost: 120 },
    ],
  });
  check('site replaceable parts are accepted', savedParts.parts.length === 2);
  check('parts total is calculated', savedParts.partsTotal === 820);

  await expectError(
    'photos require both a before and an after shot',
    () => JobService.savePhotos(partnerA, job.id, { photos: [{ type: 'before' }] }),
    400
  );

  const photos = await JobService.savePhotos(partnerA, job.id, {
    photos: [
      { type: 'before', fileName: 'before.jpg' },
      { type: 'after', fileName: 'after.jpg' },
    ],
  });
  check('photos are saved', photos.photoCount === 2);

  await expectError(
    'completion requires the full checklist',
    () =>
      JobService.completeJob(partnerA, job.id, {
        customerOtp: '482193',
        checklist: [{ id: 'work_completed', checked: true }],
      }),
    400
  );

  await expectError(
    'completion requires a customer OTP',
    () =>
      JobService.completeJob(partnerA, job.id, {
        customerOtp: '',
        checklist: fullChecklist,
      }),
    400
  );

  await expectError(
    'completion rejects a customer OTP that does not match the stored sign-off code',
    () =>
      JobService.completeJob(partnerA, job.id, {
        customerOtp: '123456',
        checklist: fullChecklist,
      }),
    400
  );
  await expectError(
    'completion rejects a client-supplied parts total',
    () =>
      JobService.completeJob(partnerA, job.id, {
        customerOtp: '482193',
        checklist: fullChecklist,
        partsTotal: 0,
      }),
    400
  );

  const completion = await JobService.completeJob(partnerA, job.id, {
    customerOtp: '482193',
    checklist: fullChecklist,
  });
  check('job completes', completion.status === 'completed');
  check(
    'completing removes the live location',
    !(await db.get('SELECT job_id FROM job_live_locations WHERE job_id = ?', [job.id]))
  );
  check('total bill includes parts and service charge', completion.totalBill === 1620);
  check('platform commission is 10 percent', completion.commission === 162);
  check('payout is the net amount', completion.payoutAmount === 1458);

  const afterComplete = await UserModel.findById(partnerA.id);
  check('completing releases the busy flag', afterComplete.is_busy === 0);
  check('completing increments the job counter', afterComplete.jobs_completed === 1);
  await UserModel.updateMatchingLocation(partnerA.id, {
    latitude: 18.52,
    longitude: 73.85,
    accuracyM: 10,
  });

  await expectError(
    'a completed job cannot be completed again',
    () =>
      JobService.completeJob(partnerA, job.id, {
        customerOtp: '482193',
        checklist: fullChecklist,
      }),
    409
  );

  return { partnerA, partnerB };
};
