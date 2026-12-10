import React, { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { isAxiosError } from 'axios';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppButton } from '../../components/AppButton';
import { AppHeader, goBackOrHome } from '../../components/AppHeader';
import { AppTextInput } from '../../components/AppTextInput';
import { SignaturePad } from '../../components/SignaturePad';
import { registerThemeStyles, theme } from '../../components/theme';
import { apiService } from '../../services/api';
import { captureJobLocation, watchActiveJobLocation } from '../../services/jobLocation';
import { DEMO_MODE_ENABLED } from '../../config/demoBuild';
import { launchImageLibraryAsync } from '../../services/imagePicker';
import { useUserPreferences } from '../../providers/UserPreferencesProvider';

const ISSUE_TAGS = [
  'Output phase fault',
  'IGBT module damaged',
  'Cooling fan failure',
  'Loose terminal',
  'Parameter misconfig',
  'Overcurrent',
];

const CHECKLIST = [
  { id: 'work_completed', label: 'Work completed as agreed' },
  { id: 'customer_satisfied', label: 'Customer satisfied with the work' },
  { id: 'site_cleaned', label: 'Work area cleaned' },
];

interface PartDraft {
  name: string;
  quantity: string;
  unitCost: string;
}

interface PhotoDraft {
  uri: string;
  fileName: string;
}

interface FieldWorkflowScreenProps {
  route: { params: { jobId: number; job?: any; locationTrackingAllowed?: boolean | null } };
  navigation: any;
  embedded?: boolean;
  onJobChange?: (job: any) => void;
}

export const FieldWorkflowScreen: React.FC<FieldWorkflowScreenProps> = ({ route, navigation, embedded = false, onJobChange }) => {
  const { colors } = useUserPreferences();
  const { jobId } = route.params;
  const [job, setJob] = useState<any>(route.params.job || null);
  const [step, setStep] = useState(1);
  const [expandedStep, setExpandedStep] = useState(1);
  const [findings, setFindings] = useState('');
  const [issueTags, setIssueTags] = useState<string[]>([]);
  const [recommendServiceCenter, setRecommendServiceCenter] = useState(false);
  const [parts, setParts] = useState<PartDraft[]>([{ name: '', quantity: '1', unitCost: '0' }]);
  const [serviceCharge, setServiceCharge] = useState('0');
  const [beforePhoto, setBeforePhoto] = useState<PhotoDraft | null>(null);
  const [afterPhoto, setAfterPhoto] = useState<PhotoDraft | null>(null);
  const [customerOtp, setCustomerOtp] = useState('');
  const [otpDeliveryMessage, setOtpDeliveryMessage] = useState('');
  const [developmentOtp, setDevelopmentOtp] = useState('');
  const [customerSigned, setCustomerSigned] = useState(false);
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(!route.params.job);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [trackingNotice, setTrackingNotice] = useState(
    route.params.locationTrackingAllowed === false
      ? 'Location permission is off. Live location is not being shared.'
      : '',
  );
  const [locationTrackingAllowed, setLocationTrackingAllowed] = useState<boolean | null>(
    route.params.locationTrackingAllowed ?? null,
  );
  const [appIsActive, setAppIsActive] = useState(AppState.currentState === 'active');
  const [completion, setCompletion] = useState<any>(null);
  const [customerPayment, setCustomerPayment] = useState<any>(null);
  const tripLocationUpload = useRef(false);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppIsActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  const loadJob = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await apiService.getJob(jobId);
      const nextJob = response.data;
      setJob(nextJob);
      onJobChange?.(nextJob);
      if (nextJob.stage === 'photos_done' && /^QS-\d{4}-\d{6}$/.test(String(nextJob.referenceId || ''))) {
        const paymentResponse = await apiService.getCustomerPaymentStatus(jobId);
        setCustomerPayment(paymentResponse.data || null);
      } else {
        setCustomerPayment(null);
      }
      if (nextJob.quote?.status === 'rejected') {
        setServiceCharge(String(nextJob.quote.serviceCharge || 0));
        setParts((nextJob.quote.parts || []).length
          ? nextJob.quote.parts.map((part: any) => ({
            name: String(part.name || ''),
            quantity: String(part.quantity || 1),
            unitCost: String(part.unitCost || 0),
          }))
          : [{ name: '', quantity: '1', unitCost: '0' }]);
      }
      const stageSteps: Record<string, number> = {
        accepted: 1,
        checked_in: 2,
        diagnosed: 3,
        parts_used: 4,
        customer_declined: 3,
        photos_done: 5,
        completed: 6,
      };
      const currentStep = stageSteps[nextJob.stage] || 1;
      setStep(currentStep);
      setExpandedStep(currentStep);
      if (nextJob.status === 'completed') {
        setCompletion({
          referenceId: nextJob.referenceId,
          totalBill: nextJob.totalBill,
          serviceCharge: nextJob.serviceCharge,
          partsTotal: nextJob.partsTotal,
          payoutAmount: nextJob.payoutAmount,
        });
      }
      const diagnosis = nextJob.workflow?.find((item: any) => item.stepNumber === 2);
      if (diagnosis) {
        setFindings(diagnosis.findings || '');
        setIssueTags(diagnosis.issueTags || []);
        setRecommendServiceCenter(!!diagnosis.recommendServiceCenter);
      }
    } catch (loadError: any) {
      setError(loadError.response?.data?.message || 'Could not load this job.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadJob();
  }, [jobId]);

  useEffect(() => {
    if (job?.quote?.status !== 'pending_customer' || !appIsActive) return undefined;
    const timer = setInterval(() => {
      void loadJob(true);
    }, 8000);
    return () => clearInterval(timer);
  }, [appIsActive, job?.quote?.status, jobId]);

  useEffect(() => {
    if (job?.stage !== 'photos_done' || job?.status !== 'in_progress' || !appIsActive) return undefined;
    const timer = setInterval(() => {
      void loadJob(true);
    }, 8000);
    return () => clearInterval(timer);
  }, [appIsActive, job?.stage, job?.status, jobId]);

  useEffect(() => {
    const travelling = job?.jobType === 'service'
      && job?.status === 'accepted'
      && job?.stage === 'accepted';
    if (!travelling || !appIsActive || locationTrackingAllowed === false) {
      if (travelling && !appIsActive) {
        setTrackingNotice('Trip GPS pauses while the app is in the background; the distance estimate may be incomplete.');
      }
      return;
    }

    let disposed = false;
    let stopWatching: (() => void) | null = null;
    setTrackingNotice('Trip GPS is active only while this app is open.');
    void watchActiveJobLocation(
      async (location) => {
        if (disposed || tripLocationUpload.current) return;
        tripLocationUpload.current = true;
        try {
          const response = await apiService.recordTripLocation(jobId, location);
          const trip = response.data?.trip;
          if (trip && !disposed) {
            setJob((current: any) => current ? { ...current, trip } : current);
            if (job) onJobChange?.({ ...job, trip });
            setTrackingNotice('Trip distance is being estimated from foreground GPS. No payment is collected automatically.');
          }
        } catch (locationError: unknown) {
          if (isAxiosError(locationError) && locationError.response?.status === 409) {
            stopWatching?.();
            setTrackingNotice('Trip tracking has stopped because the job is no longer travelling to the site.');
          } else {
            setTrackingNotice('Trip GPS could not update. The travel estimate may be incomplete.');
          }
        } finally {
          tripLocationUpload.current = false;
        }
      },
      (permissionDenied) => {
        if (permissionDenied) {
          setLocationTrackingAllowed(false);
          setTrackingNotice('Location permission is off. Trip distance cannot be verified.');
        } else {
          setTrackingNotice('GPS is temporarily unavailable; trip distance may be incomplete.');
        }
      },
    ).then((watch) => {
      if (disposed) {
        watch.stop();
        return;
      }
      if (watch.status === 'denied') {
        setLocationTrackingAllowed(false);
        setTrackingNotice('Location permission is off. Trip distance cannot be verified.');
      } else {
        stopWatching = watch.stop;
        setLocationTrackingAllowed(true);
      }
    }).catch(() => {
      if (!disposed) setTrackingNotice('GPS could not start. Trip distance may be incomplete.');
    });

    return () => {
      disposed = true;
      stopWatching?.();
    };
  }, [appIsActive, job?.jobType, job?.stage, job?.status, jobId, locationTrackingAllowed, onJobChange]);

  useEffect(() => {
    const activeStages = ['checked_in', 'diagnosed', 'parts_used', 'photos_done'];
    const activeWork = job?.status === 'in_progress' && activeStages.includes(job?.stage);
    if (completion || !activeWork || !appIsActive || locationTrackingAllowed === false) {
      if (!appIsActive && activeWork) setTrackingNotice('Live location pauses while the app is in the background.');
      return;
    }

    let disposed = false;
    let stopWatching: (() => void) | null = null;
    setTrackingNotice(DEMO_MODE_ENABLED
      ? 'Connecting to simulated demo location; device GPS is not used.'
      : 'Connecting to GPS for this active job…');
    void watchActiveJobLocation(
      async (location) => {
        if (disposed) return;
        try {
          await apiService.updateJobLocation(jobId, location);
          setTrackingNotice(DEMO_MODE_ENABLED
            ? 'Simulated demo location is shared while this app is open.'
            : 'Live location is shared with Superadmin while this app is open.');
        } catch (locationError: unknown) {
          if (isAxiosError(locationError) && locationError.response?.status === 409) {
            stopWatching?.();
            setTrackingNotice('This job is no longer active; location sharing has stopped.');
          } else {
            setTrackingNotice('Live location could not update. Check your connection.');
          }
        }
      },
      (permissionDenied) => {
        if (permissionDenied) {
          setLocationTrackingAllowed(false);
          setTrackingNotice('Location permission is off; live location is not being shared.');
        } else {
          setTrackingNotice('GPS is temporarily unavailable; the job can continue.');
        }
      },
    ).then((watch) => {
      if (disposed) {
        watch.stop();
        return;
      }
      if (watch.status === 'denied') {
        setLocationTrackingAllowed(false);
        setTrackingNotice('Location permission is off; live location is not being shared.');
      } else {
        stopWatching = watch.stop;
        setLocationTrackingAllowed(true);
        setTrackingNotice(DEMO_MODE_ENABLED
          ? 'Simulated demo location is shared while this app is open.'
          : 'Live location is shared with Superadmin while this app is open.');
      }
    }).catch(() => {
      if (!disposed) setTrackingNotice('GPS could not start. The job can continue without live location.');
    });

    return () => {
      disposed = true;
      stopWatching?.();
    };
  }, [appIsActive, completion, job?.stage, job?.status, jobId, locationTrackingAllowed]);

  const runAction = async (action: () => Promise<any>, nextStep?: number) => {
    setWorking(true);
    setError('');
    try {
      const response = await action();
      if (nextStep !== undefined) {
        setStep(nextStep);
        setExpandedStep(nextStep);
        const updatedJob = job
          ? {
            ...job,
            ...(response.data?.trip ? { trip: response.data.trip } : {}),
            stage: ['accepted', 'checked_in', 'diagnosed', 'parts_used', 'photos_done', 'completed'][nextStep - 1],
            status: nextStep >= 2 ? 'in_progress' : job.status,
          }
          : null;
        if (updatedJob) {
          setJob(updatedJob);
          onJobChange?.(updatedJob);
        }
      }
      return response;
    } catch (actionError: any) {
      setError(actionError.response?.data?.message || 'Could not save this workflow step.');
      return null;
    } finally {
      setWorking(false);
    }
  };

  const checkInAtSite = async () => {
    const location = await captureJobLocation();
    setLocationTrackingAllowed(location.status === 'granted' ? true : location.status === 'denied' ? false : null);
    if (DEMO_MODE_ENABLED && location.status === 'granted') {
      setTrackingNotice('Demo location is simulated; device GPS is not used.');
    } else if (location.status === 'denied') {
      setTrackingNotice('Location permission is off. You can continue, but live location will not be shared.');
    } else if (location.status === 'unavailable') {
      setTrackingNotice('GPS is unavailable right now. Live updates will start if GPS becomes available.');
    }
    await runAction(() => apiService.checkIn(jobId, location.location || undefined), 2);
  };

  const enableLiveLocation = async () => {
    const location = await captureJobLocation();
    if (location.status === 'denied') {
      setLocationTrackingAllowed(false);
      setTrackingNotice('Location permission is off. Live location is not being shared.');
      return;
    }
    setLocationTrackingAllowed(true);
    setTrackingNotice(location.status === 'granted'
      ? DEMO_MODE_ENABLED
        ? 'Simulated demo location is sharing while this app is open.'
        : 'Live location is sharing while this app is open.'
      : 'GPS is unavailable right now. The app will retry while this job stays active.');
    if (location.location) {
      try {
        await apiService.updateJobLocation(jobId, location.location);
      } catch {
        setTrackingNotice('Live location could not update. Check your connection.');
      }
    }
  };

  const choosePhoto = async (type: 'before' | 'after') => {
    try {
      const result = await launchImageLibraryAsync({ quality: 0.8 });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const photo = { uri: asset.uri, fileName: asset.fileName || `${type}-photo.jpg` };
        if (type === 'before') setBeforePhoto(photo);
        else setAfterPhoto(photo);
      }
    } catch (pickerError) {
      setError(pickerError instanceof Error ? pickerError.message : 'Could not select job evidence.');
    }
  };

  const complete = async () => {
    if (!customerSigned) {
      setError('Ask the customer to sign in the signature box to confirm the completed work.');
      return;
    }
    if (!/^\d{6}$/.test(customerOtp)) {
      setError('Enter the 6-digit customer sign-off OTP.');
      return;
    }
    const response = await runAction(() => apiService.completeJob(jobId, {
      customerOtp,
      checklist: CHECKLIST.map((item) => ({ id: item.id, checked: !!checklist[item.id] })),
    }));
    if (response?.success) {
      setCompletion(response.data);
      if (job) onJobChange?.({ ...job, status: 'completed', stage: 'completed' });
    }
  };

  const toggleIssue = (tag: string) => {
    setIssueTags((current) => current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag]);
  };

  const updatePart = (index: number, field: keyof PartDraft, value: string) => {
    setParts((current) => current.map((part, partIndex) => partIndex === index ? { ...part, [field]: value } : part));
  };

  const saveParts = async () => {
    const validParts = parts.filter((part) => part.name.trim());
    const isLinkedRequest = /^QS-\d{4}-\d{6}$/.test(String(job?.referenceId || ''));
    if (isLinkedRequest) {
      const response = await runAction(() => apiService.submitEstimate(jobId, {
        serviceCharge: Number(serviceCharge) || 0,
        parts: validParts.map((part) => ({
          name: part.name.trim(),
          quantity: Number(part.quantity) || 1,
          unitCost: Number(part.unitCost) || 0,
        })),
      }));
      if (response?.success) await loadJob(true);
      return;
    }
    if (!validParts.length) {
      setError('Add at least one part and enter its name.');
      return;
    }
    await runAction(() => apiService.saveParts(jobId, validParts.map((part) => ({
      name: part.name.trim(),
      quantity: Number(part.quantity) || 1,
      unitCost: Number(part.unitCost) || 0,
    }))), 4);
  };

  const requestCustomerOtp = async () => {
    if (customerPayment?.status !== 'paid') {
      setError('The customer must pay the approved service amount before sign-off.');
      return;
    }
    setOtpDeliveryMessage('');
    setDevelopmentOtp('');
    const response = await runAction(() => apiService.requestCompletionOtp(jobId));
    if (response?.success) {
      const channel = response.data?.deliveryChannel;
      setOtpDeliveryMessage(`Customer sign-off code sent${channel ? ` by ${channel}` : ''}.`);
      if (DEMO_MODE_ENABLED && response.data?.devOtp) {
        setDevelopmentOtp(String(response.data.devOtp));
      }
    }
  };

  const simulateCustomerPayment = async () => {
    const response = await runAction(() => apiService.completeDemoCustomerPayment(jobId));
    if (response?.success) {
      setCustomerPayment(response.data?.payment || response.data || null);
    }
  };

  const savePhotos = async () => {
    if ((!beforePhoto || !afterPhoto) && !DEMO_MODE_ENABLED) {
      setError('Both before and after photos are required.');
      return;
    }
    const response = await runAction(() => apiService.savePhotos(jobId, [
      {
        type: 'before',
        fileName: beforePhoto?.fileName || 'demo-before-photo-not-uploaded.jpg',
        fileRef: beforePhoto?.uri || 'demo://not-uploaded/before',
      },
      {
        type: 'after',
        fileName: afterPhoto?.fileName || 'demo-after-photo-not-uploaded.jpg',
        fileRef: afterPhoto?.uri || 'demo://not-uploaded/after',
      },
    ]), 5);
    if (response?.success) await loadJob(true);
  };

  if (loading) return <View style={[styles.center, embedded && styles.embeddedLoading]}><ActivityIndicator color={theme.colors.primary} /></View>;

  if (completion) {
    const completionContent = (
      <>
        <View style={styles.completion}>
          <Text style={styles.completionTitle}>Work signed off</Text>
          <Metric label="Service charge" value={`₹${Number(completion.serviceCharge || 0).toLocaleString('en-IN')}`} />
          <Metric label="Spare parts" value={`₹${Number(completion.partsTotal || 0).toLocaleString('en-IN')}`} />
          <Metric label="Total bill" value={`₹${Number(completion.totalBill || 0).toLocaleString('en-IN')}`} />
          <Metric label="Your payout" value={`₹${Number(completion.payoutAmount || 0).toLocaleString('en-IN')}`} />
          <AppButton title="Back to dashboard" onPress={() => navigation.navigate('Home')} style={styles.finishButton} />
        </View>
      </>
    );
    return embedded ? completionContent : (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <AppHeader title="Job completed" subtitle={completion.referenceId || job?.referenceId} onBack={() => goBackOrHome(navigation)} />
        {completionContent}
      </View>
    );
  }

  const titles = ['Check-in', 'Diagnosis', 'Parts', 'Photos', 'Sign-off'];
  const jobTitle = job?.title || job?.equipment || 'Service job';
  const jobLocation = [job?.siteArea, job?.siteAddress].filter(Boolean).join(', ');
  const isTrackingJobActive = job?.status === 'in_progress' &&
    ['checked_in', 'diagnosed', 'parts_used', 'photos_done'].includes(job?.stage);
  const workflowContent = (
    <>
      <View style={styles.jobSummary}>
        <View style={styles.summaryHeading}>
          <View style={styles.summaryCopy}>
            <Text style={styles.summaryEyebrow}>SERVICE REQUEST</Text>
            <Text style={styles.summaryTitle}>{jobTitle}</Text>
          </View>
          <View style={styles.statusBadge}>
            <Text style={styles.statusText}>{String(job?.stage || job?.status || 'Active').replace(/_/g, ' ')}</Text>
          </View>
        </View>
        {jobLocation ? <Text style={styles.locationText} numberOfLines={2}>{jobLocation}</Text> : null}
        {trackingNotice ? <Text style={styles.notice}>{trackingNotice}</Text> : null}
        {job?.jobType === 'service' && job?.trip ? (
          <View style={styles.progressCard}>
            <Text style={styles.progressTitle}>Travel estimate · ₹{job.trip.perKmRate}/km</Text>
            <Text style={styles.notice}>Travelled {Number(job.trip.travelledKm || 0).toFixed(2)} km</Text>
            <Text style={styles.notice}>
              Visit after arrival: {job.trip.visitEstimateAmount == null
                ? `₹${job.trip.minimumVisitFee} minimum + ₹${job.trip.perKmRate}/km`
                : `₹${Number(job.trip.visitEstimateAmount).toLocaleString('en-IN')}`}
            </Text>
            <Text style={styles.notice}>
              Cancellation now (outbound + estimated return): ₹{Number(job.trip.cancellationEstimateAmount || 0).toLocaleString('en-IN')}
            </Text>
            {job.trip.trackingQuality !== 'verified' ? (
              <Text style={styles.notice}>GPS distance is incomplete and requires review; these amounts are estimates only.</Text>
            ) : null}
            <Text style={styles.notice}>Foreground GPS only. No automatic payment or charge is made in this app.</Text>
          </View>
        ) : null}
        {isTrackingJobActive && locationTrackingAllowed === false ? (
          <AppButton title="Enable live location" onPress={enableLiveLocation} style={styles.finishButton} />
        ) : null}
      </View>
      <View style={styles.progressCard}>
        <View style={styles.progressHeading}>
          <Text style={styles.progressTitle}>Job Workflow</Text>
          <Text style={styles.progressCount}>{Math.round(((step - 1) / titles.length) * 100)}%</Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${((step - 1) / titles.length) * 100}%` }]} />
        </View>
        <Text style={styles.progressCount}>Step {Math.min(step, titles.length)} of {titles.length}</Text>
      </View>

      {titles.map((title, index) => {
        const number = index + 1;
        const done = step > number;
        const active = step === number;
        const expanded = expandedStep === number;
        return (
          <View key={title} style={styles.workflowStep}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${title}${done ? ', completed' : active ? ', current step' : ''}`}
              accessibilityState={{ expanded, disabled: !done && !active }}
              onPress={() => setExpandedStep(expanded ? 0 : number)}
              style={styles.workflowStepHeader}
            >
              <View style={[styles.stepDot, (active || done) && styles.stepDotActive]}>
                <Text style={[styles.stepNumber, (active || done) && styles.stepNumberActive]}>{done ? '✓' : number}</Text>
              </View>
              <View style={styles.workflowStepCopy}>
                <Text style={[styles.workflowStepTitle, active && styles.workflowStepTitleActive]}>{title}</Text>
                <Text style={styles.workflowStepSubtitle}>{done ? 'Completed' : active ? 'In progress' : 'Upcoming'}</Text>
              </View>
              <Text style={styles.workflowChevron}>{expanded ? '−' : '+'}</Text>
            </Pressable>
            {expanded ? (
              <View style={styles.workflowStepBody}>
                {number === 1 ? (done ? (
                  <View style={styles.checkedIn}>
                    <Text style={styles.checkedInTitle}>Checked in at site</Text>
                    <Text style={styles.bodySmall}>{job?.checkedInAt ? new Date(job.checkedInAt).toLocaleString() : jobLocation || 'Site arrival recorded'}</Text>
                  </View>
                ) : (
                  <>
                    <Text style={styles.body}>Confirm that you have arrived at {jobLocation || 'the customer site'} before checking in.</Text>
                    <Text style={styles.notice}>After you allow location, Superadmin receives updates only while this checked-in job is active and the app is open. Tracking stops when the job is completed.</Text>
                    <AppButton title="Check in at site" onPress={checkInAtSite} loading={working} disabled={!active} />
                  </>
                )) : null}
                {number === 2 ? (
                  <>
                    <AppTextInput label="Findings" value={findings} onChangeText={setFindings} placeholder="What did you find? Describe the root cause of the fault." multiline styleOverride={styles.multiline} />
                    <Text style={styles.fieldLabel}>Confirmed issue tags</Text>
                    <View style={styles.tagGrid}>
                      {ISSUE_TAGS.map((tag) => (
                        <Pressable key={tag} onPress={() => toggleIssue(tag)} style={[styles.issueTag, issueTags.includes(tag) && styles.issueTagSelected]}>
                          <Text style={[styles.issueText, issueTags.includes(tag) && styles.issueTextSelected]}>{tag}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <Pressable onPress={() => setRecommendServiceCenter((current) => !current)} style={styles.checkRow}>
                      <View style={[styles.checkbox, recommendServiceCenter && styles.checkboxSelected]}>
                        <Text style={styles.checkmark}>{recommendServiceCenter ? '✓' : ''}</Text>
                      </View>
                      <Text style={styles.checkLabel}>Recommend Service Center to customer</Text>
                    </Pressable>
                    <AppButton
                      title="Save diagnosis"
                      onPress={() => runAction(() => apiService.saveDiagnosis(jobId, { findings, issueTags, recommendServiceCenter }), 3)}
                      loading={working}
                      disabled={!active}
                    />
                  </>
                ) : null}
                {number === 3 ? (
                  <>
                    {job?.stage === 'customer_declined' ? (
                      <Text style={styles.notice}>The customer declined the estimate. Do not continue repair work; the customer is completing the visit-fee flow.</Text>
                    ) : job?.quote?.status === 'approved' ? (
                      <Text style={styles.notice}>The customer approved this estimate. Continue with the agreed work.</Text>
                    ) : job?.quote?.status === 'pending_customer' ? (
                      <>
                        <Text style={styles.notice}>Estimate submitted. Wait for the customer to approve it before using parts or continuing work.</Text>
                        <Metric label="Estimate total" value={`₹${Number(job.quote.totalAmount || 0).toLocaleString('en-IN')}`} />
                        <AppButton title="Refresh approval status" onPress={() => loadJob(true)} loading={working} />
                      </>
                    ) : (
                      <>
                        <Text style={styles.notice}>
                          {job?.quote?.status === 'rejected'
                            ? 'The customer rejected the previous estimate. Revise it and submit a new version.'
                            : 'Submit the service charge and parts as an estimate. Work cannot continue until the customer approves it.'}
                        </Text>
                        {job?.quote?.status === 'rejected' && job.quote.decisionNote ? (
                          <Text style={styles.bodySmall}>Customer note: {job.quote.decisionNote}</Text>
                        ) : null}
                        <AppTextInput label="Service charge (₹)" value={serviceCharge} onChangeText={setServiceCharge} keyboardType="decimal-pad" />
                        <Text style={styles.notice}>Field-replaceable only: fuses, fans, cables, contactors, and terminal blocks. Board-level repairs must go to the service centre.</Text>
                        {parts.map((part, partIndex) => (
                          <View key={partIndex} style={styles.partBlock}>
                            <AppTextInput label={`Part ${partIndex + 1}`} value={part.name} onChangeText={(value) => updatePart(partIndex, 'name', value)} placeholder="Part name (optional)" />
                            <View style={styles.partNumbers}>
                              <View style={styles.partNumberField}><AppTextInput label="Qty" value={part.quantity} onChangeText={(value) => updatePart(partIndex, 'quantity', value)} keyboardType="number-pad" /></View>
                              <View style={styles.partNumberField}><AppTextInput label="Unit cost (₹)" value={part.unitCost} onChangeText={(value) => updatePart(partIndex, 'unitCost', value)} keyboardType="decimal-pad" /></View>
                              {parts.length > 1 ? <Pressable onPress={() => setParts((current) => current.filter((_, itemIndex) => itemIndex !== partIndex))} style={styles.removePart}><Text style={styles.removePartText}>Remove</Text></Pressable> : null}
                            </View>
                          </View>
                        ))}
                        <Pressable onPress={() => setParts((current) => [...current, { name: '', quantity: '1', unitCost: '0' }])} style={styles.addPart}><Text style={styles.addPartText}>+ Add part</Text></Pressable>
                        <AppButton title="Submit estimate for approval" onPress={saveParts} loading={working} disabled={!active} />
                      </>
                    )}
                  </>
                ) : null}
                {number === 4 ? (
                  <>
                    <Text style={styles.body}>
                      {DEMO_MODE_ENABLED
                        ? 'Select before and after photos if available; demo mode lets you continue without uploading them.'
                        : 'Add the required before and after photos as proof of the work.'}
                    </Text>
                    <PhotoPicker label="Before" photo={beforePhoto} onPress={() => choosePhoto('before')} />
                    <PhotoPicker label="After" photo={afterPhoto} onPress={() => choosePhoto('after')} />
                    <Text style={styles.notice}>Photo references are saved with the job. Cloud image upload is not configured.</Text>
                    {DEMO_MODE_ENABLED ? (
                      <Text style={styles.notice}>Demo mode: photos are optional; continue with placeholder references to test payment and sign-off. No image is uploaded.</Text>
                    ) : null}
                    <AppButton
                      title={DEMO_MODE_ENABLED ? 'Continue to sign-off (demo)' : 'Save photos'}
                      onPress={savePhotos}
                      loading={working}
                      disabled={!active}
                    />
                  </>
                ) : null}
                {number === 5 ? (
                  <>
                    <Text style={styles.body}>The customer pays the approved amount after the photo step is complete. Then request their sign-off OTP to complete the job.</Text>
                    {/^QS-\d{4}-\d{6}$/.test(String(job?.referenceId || '')) ? (
                      <>
                        <Text style={styles.notice}>
                          Customer payment: {customerPayment?.status || 'checking'} · ₹{Number(customerPayment?.amount || 0).toLocaleString('en-IN')}
                        </Text>
                        {customerPayment?.status === 'paid' && customerPayment?.demo ? (
                          <Text style={styles.notice}>Demo payment recorded. No money was charged; continue with customer sign-off.</Text>
                        ) : null}
                        {customerPayment?.status !== 'paid' ? (
                          <Text style={styles.notice}>Waiting for the customer to complete payment. Sign-off OTP is locked until payment is confirmed.</Text>
                        ) : null}
                        {DEMO_MODE_ENABLED && customerPayment?.status !== 'paid' ? (
                          <AppButton
                            title="Simulate customer payment (demo)"
                            variant="outline"
                            onPress={simulateCustomerPayment}
                            loading={working}
                            disabled={!active}
                          />
                        ) : null}
                        <AppButton
                          title="Send customer sign-off OTP"
                          variant="outline"
                          onPress={requestCustomerOtp}
                          loading={working}
                          disabled={!active || customerPayment?.status !== 'paid'}
                        />
                        {otpDeliveryMessage ? <Text style={styles.notice}>{otpDeliveryMessage}</Text> : null}
                        {developmentOtp ? (
                          <Text style={styles.notice}>
                            Development OTP: {developmentOtp}
                          </Text>
                        ) : null}
                      </>
                    ) : null}
                    {CHECKLIST.map((item) => (
                      <Pressable key={item.id} onPress={() => setChecklist((current) => ({ ...current, [item.id]: !current[item.id] }))} style={styles.checkRow}>
                        <View style={[styles.checkbox, checklist[item.id] && styles.checkboxSelected]}><Text style={styles.checkmark}>{checklist[item.id] ? '✓' : ''}</Text></View>
                        <Text style={styles.checkLabel}>{item.label}</Text>
                      </Pressable>
                    ))}
                    <AppTextInput label="Customer OTP" value={customerOtp} onChangeText={(value) => setCustomerOtp(value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit OTP" keyboardType="number-pad" maxLength={6} />
                    <Text style={styles.sigLabel}>Customer signature</Text>
                    <SignaturePad onChange={setCustomerSigned} />
                    <AppButton title="Complete job" onPress={complete} loading={working} disabled={!active || ( /^QS-\d{4}-\d{6}$/.test(String(job?.referenceId || '')) && customerPayment?.status !== 'paid') || !customerOtp || !customerSigned || CHECKLIST.some((item) => !checklist[item.id])} />
                  </>
                ) : null}
                {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </>
  );

  if (embedded) {
    return <View style={styles.embeddedContent}>{workflowContent}</View>;
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <AppHeader title="Job Details" subtitle={job?.referenceId || `Job ${jobId}`} onBack={() => goBackOrHome(navigation)} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {workflowContent}
      </ScrollView>
    </View>
  );
};

const PhotoPicker = ({ label, photo, onPress }: { label: string; photo: PhotoDraft | null; onPress: () => void }) => (
  <Pressable onPress={onPress} style={styles.photoBox}>
    {photo ? <Image source={{ uri: photo.uri }} style={styles.photoPreview} /> : <View style={styles.photoPlaceholder}><Text style={styles.photoPlus}>+</Text></View>}
    <View style={styles.photoCopy}>
      <Text style={styles.photoTitle}>{label} photo</Text>
      <Text style={styles.bodySmall}>{photo ? photo.fileName : 'Choose from device'}</Text>
    </View>
    <Text style={styles.photoAction}>{photo ? 'Change' : 'Add'}</Text>
  </Pressable>
);

const Metric = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View>
);

const build_styles = () => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.primaryBackground },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primaryBackground },
  embeddedLoading: { minHeight: 100 },
  embeddedContent: { marginTop: theme.spacing.md },
  jobSummary: { padding: theme.spacing.md, backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.lg, marginBottom: theme.spacing.md, ...theme.elevation.low },
  summaryHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: theme.spacing.sm },
  summaryCopy: { flex: 1 },
  summaryEyebrow: { color: theme.colors.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  summaryTitle: { color: theme.colors.mainText, fontSize: 17, lineHeight: 23, fontWeight: '700', marginTop: 4, flexShrink: 1 },
  statusBadge: { backgroundColor: theme.colors.primaryLight, borderRadius: theme.borderRadius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  statusText: { color: theme.colors.brandInk, fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
  locationText: { color: theme.colors.secondaryText, fontSize: 12, lineHeight: 18, marginTop: 10 },
  progressCard: { padding: theme.spacing.md, backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.lg, marginBottom: theme.spacing.md, ...theme.elevation.low },
  progressHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  progressTitle: { color: theme.colors.mainText, fontSize: 14, fontWeight: '700' },
  progressCount: { color: theme.colors.secondaryText, fontSize: 11, fontWeight: '600' },
  progressTrack: { height: 5, backgroundColor: theme.colors.mutedSurface, borderRadius: theme.borderRadius.pill, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: theme.colors.primary, borderRadius: theme.borderRadius.pill },
  workflowStep: { backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.md, marginBottom: theme.spacing.sm, overflow: 'hidden', ...theme.elevation.low },
  workflowStepHeader: { minHeight: 68, flexDirection: 'row', alignItems: 'center', paddingHorizontal: theme.spacing.md, gap: theme.spacing.sm },
  workflowStepCopy: { flex: 1 },
  workflowStepTitle: { color: theme.colors.mainText, fontSize: 14, fontWeight: '700' },
  workflowStepTitleActive: { color: theme.colors.brandInk },
  workflowStepSubtitle: { color: theme.colors.textMuted, fontSize: 11, marginTop: 3 },
  workflowChevron: { color: theme.colors.secondaryText, fontSize: 21, fontWeight: '600', paddingHorizontal: 4 },
  workflowStepBody: { borderTopWidth: 1, borderTopColor: theme.colors.border, padding: theme.spacing.md },
  checkedIn: { backgroundColor: theme.colors.successLight, borderRadius: theme.borderRadius.md, padding: theme.spacing.md },
  checkedInTitle: { color: theme.colors.successDark, fontSize: 13, fontWeight: '700' },
  stepDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: theme.colors.mutedSurface, alignItems: 'center', justifyContent: 'center' },
  stepDotActive: { backgroundColor: theme.colors.primary },
  stepNumber: { fontSize: 12, color: theme.colors.secondaryText, fontWeight: '700' },
  stepNumberActive: { color: theme.colors.white },
  currentStep: { color: theme.colors.brandInk, fontSize: 12, fontWeight: '700', marginTop: 8 },
  content: { paddingHorizontal: theme.spacing.md, paddingBottom: 112 },
  formCard: { backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.lg, padding: theme.spacing.md, ...theme.elevation.low },
  sectionTitle: { color: theme.colors.mainText, fontSize: 18, fontWeight: '700', marginBottom: 12 },
  body: { color: theme.colors.secondaryText, fontSize: 14, lineHeight: 21, marginBottom: 14 },
  notice: { color: theme.colors.infoDark, backgroundColor: theme.colors.infoLight, borderRadius: theme.borderRadius.sm, padding: theme.spacing.sm, fontSize: 12, lineHeight: 18, marginBottom: theme.spacing.md },
  bodySmall: { color: theme.colors.secondaryText, fontSize: 12, marginTop: 4 },
  sigLabel: { color: theme.colors.mainText, fontSize: 13, fontWeight: '700', marginTop: theme.spacing.md, marginBottom: theme.spacing.sm },
  fieldLabel: { color: theme.colors.mainText, fontSize: 13, fontWeight: '700', marginBottom: 9 },
  multiline: { minHeight: 110, textAlignVertical: 'top' },
  tagGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  issueTag: { borderWidth: 1, borderColor: theme.colors.borderStrong, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: theme.colors.white },
  issueTagSelected: { borderColor: theme.colors.primary, backgroundColor: theme.colors.softBrand },
  issueText: { color: theme.colors.secondaryText, fontSize: 12 },
  issueTextSelected: { color: theme.colors.brandInk, fontWeight: '700' },
  partBlock: { borderBottomWidth: 1, borderBottomColor: theme.colors.border, paddingTop: 8, marginBottom: 12 },
  partNumbers: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  partNumberField: { flex: 1 },
  removePart: { paddingVertical: 15, paddingHorizontal: 4 },
  removePartText: { color: theme.colors.error, fontSize: 12, fontWeight: '600' },
  addPart: { paddingVertical: 12, marginBottom: 12 },
  addPartText: { color: theme.colors.brandInk, fontWeight: '700' },
  photoBox: { minHeight: 82, flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  photoPlaceholder: { height: 56, width: 68, borderRadius: 6, backgroundColor: theme.colors.softBrand, alignItems: 'center', justifyContent: 'center' },
  photoPreview: { height: 56, width: 68, borderRadius: 6 },
  photoPlus: { color: theme.colors.primary, fontSize: 24 },
  photoCopy: { flex: 1, marginLeft: 12 },
  photoTitle: { color: theme.colors.mainText, fontSize: 14, fontWeight: '700' },
  photoAction: { color: theme.colors.brandInk, fontSize: 12, fontWeight: '700' },
  checkRow: { flexDirection: 'row', alignItems: 'center', minHeight: 54, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  checkbox: { width: 23, height: 23, borderRadius: 4, borderWidth: 1.5, borderColor: theme.colors.borderStrong, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  checkboxSelected: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  checkmark: { color: theme.colors.white, fontSize: 14, fontWeight: '700' },
  checkLabel: { flex: 1, color: theme.colors.mainText, fontSize: 14 },
  error: { color: theme.colors.error, marginTop: 14 },
  completion: { margin: theme.spacing.lg, padding: theme.spacing.md, paddingTop: 24, backgroundColor: theme.colors.surface, borderRadius: theme.borderRadius.lg, ...theme.elevation.low },
  completionTitle: { color: theme.colors.brandInk, fontSize: 24, fontWeight: '700', marginBottom: 18 },
  metric: { paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: theme.colors.border, flexDirection: 'row', justifyContent: 'space-between' },
  metricLabel: { color: theme.colors.secondaryText, fontSize: 14 },
  metricValue: { color: theme.colors.mainText, fontSize: 17, fontWeight: '700' },
  finishButton: { marginTop: 24 },
});
let styles = build_styles();
registerThemeStyles(() => { styles = build_styles(); });
