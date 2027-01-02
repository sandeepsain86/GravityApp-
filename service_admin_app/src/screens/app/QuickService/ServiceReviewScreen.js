import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { customerApi } from '../../../api/resources';
import { Button } from '../../../components/Button';
import { RequestSuccessPopup } from '../../../components/RequestSuccessPopup';
import { FlowScreen } from '../../../components/FlowScreen';
import { Glyph } from '../../../components/Glyph';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { useFlowDraft } from '../../../flows/FlowDraft';
import { useCompanySites } from '../../../flows/useCompanySites';
import { useSubmit } from '../../../flows/useSubmit';
import { uploadPendingAttachments } from '../../../flows/uploadAttachments';
import {
  activeStep,
  applyAnswer,
  buildServiceRequest,
  fieldGroup,
  pathFromTrail,
  phaseProgress,
  reviewRows,
  siteErrors,
  stepFieldErrors,
  submittedService,
  trailError,
  trailSteps,
  visibleFields,
} from '../../../flows/serviceFlow';
import { useAuth } from '../../../hooks/useAuth';
import { useTheme } from '../../../theme/ThemeContext';
import { getErrorMessage } from '../../../utils/errors';
import { formatCharge, standardTaskCharge } from '../../../flows/standardTaskCharges';
import {
  isValidPriorityOffer,
  minimumPriorityOffer,
} from '../../../flows/priorityOffer';
import { ServiceFieldInput, ServiceOptionCard, SiteOption } from './ServiceFields';

function ReviewRow({ row, onEdit }) {
  const { colors, type } = useTheme();
  const content = (
    <View style={[styles.row, { borderBottomColor: colors.border }]}>
      <View style={styles.rowCopy}>
        <Text style={type.small}>{row.label}</Text>
        <Text style={[type.body, !row.value && { color: colors.muted }]}>{row.value || 'Not set'}</Text>
      </View>
      {onEdit ? <Glyph name="edit" color={colors.primary} size={16} /> : null}
    </View>
  );
  if (!onEdit) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Edit ${row.label}`}
      onPress={onEdit}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {content}
    </Pressable>
  );
}

export function ServiceReviewScreen() {
  const navigation = useNavigation();
  const { colors, radius, type } = useTheme();
  const { company } = useAuth();
  const { draft, patch, clear } = useFlowDraft();
  const { sites, reload: reloadSites } = useCompanySites();
  const { phase, submit } = useSubmit();
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState(null);
  const [local, setLocal] = useState({});
  const [errors, setErrors] = useState({});
  const [createdRequest, setCreatedRequest] = useState(null);
  const [recoveryBalance, setRecoveryBalance] = useState(null);
  const steps = draft.steps || [];
  const trail = draft.trail || [];
  const categoryCode = draft.categoryCode || '';
  const progress = phaseProgress(trail, 'review');
  const site = sites.find((item) => item.id === draft.siteId) || null;
  const siteHasPin = !!site
    && site.latitude !== null && site.latitude !== undefined && site.latitude !== ''
    && site.longitude !== null && site.longitude !== undefined && site.longitude !== ''
    && Number.isFinite(Number(site.latitude)) && Number(site.latitude) >= -90 && Number(site.latitude) <= 90
    && Number.isFinite(Number(site.longitude)) && Number(site.longitude) >= -180 && Number(site.longitude) <= 180;
  const needsSitePin = /map pin|landmark|GPS/i.test(formError);
  const activeSites = sites.filter((item) => !item.status || item.status === 'active');
  const standard = standardTaskCharge(draft);
  const priorityLevel = ['critical', 'urgent', 'standard'].includes(draft.priorityLevel)
    ? draft.priorityLevel
    : 'standard';
  const priorityExtra = priorityLevel !== 'standard'
    ? (isValidPriorityOffer(priorityLevel, draft.priorityOffer)
      ? draft.priorityOffer
      : minimumPriorityOffer(priorityLevel))
    : 0;
  const rows = [
    { label: 'Company', value: company && company.companyName },
    { label: 'Category', value: draft.categoryName },
    ...reviewRows(draft, site || {
      siteName: draft.siteName,
      address: draft.siteAddress,
      siteType: draft.siteType,
    }),
    { label: 'Site location', value: siteHasPin
      ? 'GPS pinned'
      : (site && site.landmark ? `Landmark: ${site.landmark}` : 'Address only') },
  ];

  useFocusEffect(useCallback(() => {
    reloadSites();
    let cancelled = false;
    customerApi.cancellationRecoveryBalance().then((response) => {
      if (!cancelled) setRecoveryBalance((response && response.recovery) || null);
    }).catch(() => {
      if (!cancelled) setRecoveryBalance(null);
    });
    return () => { cancelled = true; };
  }, [reloadSites]));

  function openEditor(edit) {
    setErrors({});
    if (edit.kind === 'field') setLocal({ ...(draft.answers || {}) });
    setEditing(edit);
  }

  function closeEditor() {
    setEditing(null);
    setErrors({});
  }

  function chooseOption(step, option) {
    const index = editing.index;
    if (trail[index] && trail[index].optionId === option.id) {
      closeEditor();
      return;
    }
    const nextTrail = [...trail.slice(0, index), {
      type: 'choice',
      stepId: step.id,
      optionId: option.id,
      stepTitle: step.title,
      optionName: option.name,
      optionSummary: option.summary || '',
      nextAction: option.nextAction || null,
      nextActionLabel: option.nextActionLabel || null,
    }];
    patch({ trail: nextTrail });
    closeEditor();
    if (activeStep(steps, pathFromTrail(nextTrail))) navigation.navigate('ServiceStep');
  }

  function saveField() {
    const step = steps.find((item) => item.id === editing.stepId);
    const group = fieldGroup(step, editing.fieldId);
    const visible = visibleFields(step, local).filter((field) => group.some((item) => item.id === field.id));
    const nextErrors = stepFieldErrors(visible, local);
    if (nextErrors) {
      setErrors(nextErrors);
      return;
    }
    patch({ answers: local });
    closeEditor();
  }

  function chooseSite(item) {
    patch({
      siteId: item.id,
      siteName: item.siteName,
      siteAddress: item.fullAddress || [item.address, item.city].filter(Boolean).join(', '),
      siteType: item.siteTypeLabel || item.siteType || '',
    });
    closeEditor();
  }

  async function onSubmit() {
    if (!['critical', 'urgent', 'standard'].includes(draft.priorityLevel)) {
      setFormError('Choose a service priority before sending your request.');
      return;
    }
    const pathProblem = trailError(draft);
    const siteProblem = siteErrors(draft);
    if (pathProblem || siteProblem) {
      setFormError(pathProblem || siteProblem.siteId);
      return;
    }
    if (site && !siteHasPin && !String(site.landmark || '').trim()) {
      setFormError('Add a nearby landmark or GPS pin to this site before requesting an Energy Hub specialist.');
      return;
    }
    setFormError('');
    const { result, error } = await submit(async () => {
      const attachmentIds = await uploadPendingAttachments(draft, patch);
      let expectedRecovery;
      try {
        const recoveryResponse = await customerApi.cancellationRecoveryBalance();
        const recovery = recoveryResponse && recoveryResponse.recovery;
        if (recovery && Number(recovery.installmentAmount) > 0) {
          expectedRecovery = Number(recovery.installmentAmount);
        }
      } catch (_err) {
        expectedRecovery = undefined;
      }
      const payload = buildServiceRequest({ ...draft, attachmentIds });
      if (expectedRecovery != null) {
        payload.expectedCancellationRecoveryAmount = expectedRecovery;
      }
      return customerApi.createServiceRequest(payload);
    });
    if (error) {
      setFormError(getErrorMessage(error));
      return;
    }
    if (!submittedService(result)) {
      setFormError('The service did not confirm this request.');
      return;
    }
    const serviceRequest = result.serviceRequest;
    const confirmation = result.confirmation;
    clear();
    setCreatedRequest({ serviceRequest, confirmation });
  }

  function openCreatedRequest() {
    const pending = createdRequest;
    setCreatedRequest(null);
    if (!pending) return;
    // The confirmation was just acknowledged in this screen; do not show it again
    // when the tracking screen mounts.
    navigation.navigate('ServiceDone', { ...pending, successAlreadyShown: true });
  }

  function renderEditor() {
    if (!editing) return null;
    if (editing.kind === 'choice') {
      const step = trailSteps(steps, trail)[editing.index];
      if (!step) return null;
      const chosen = trail[editing.index];
      return (step.options || [])
        .filter((option) => !option.nextAction)
        .map((option) => (
          <ServiceOptionCard
            key={option.id}
            categoryCode={categoryCode}
            option={option}
            selected={Boolean(chosen && chosen.optionId === option.id)}
            onPress={() => chooseOption(step, option)}
          />
        ));
    }
    if (editing.kind === 'field') {
      const step = steps.find((item) => item.id === editing.stepId);
      const group = fieldGroup(step, editing.fieldId);
      const visible = visibleFields(step, local).filter((field) => group.some((item) => item.id === field.id));
      return visible.map((field) => (
        <ServiceFieldInput
          key={field.id}
          categoryCode={categoryCode}
          field={field}
          fields={step.fields}
          answers={local}
          error={errors[field.id]}
          onChange={(fieldId, value) => {
            setLocal((current) => applyAnswer(step.fields, current, fieldId, value));
            setErrors((current) => ({ ...current, [fieldId]: '' }));
          }}
          onManufacturerSaved={(savedField, manufacturer) => {
            patch({
              steps: steps.map((item) => (
                item.id !== step.id ? item : {
                  ...item,
                  fields: item.fields.map((currentField) => (
                    currentField.id !== savedField.id ? currentField : {
                      ...currentField,
                      options: [
                        ...(currentField.options || []).filter((option) => option.value !== manufacturer.value),
                        { value: manufacturer.value, label: manufacturer.label, status: 'active' },
                      ],
                    }
                  )),
                }
              )),
            });
          }}
        />
      ));
    }
    return (
      <>
        {activeSites.map((item) => (
          <SiteOption
            key={item.id}
            site={item}
            selected={item.id === draft.siteId}
            onPress={() => chooseSite(item)}
          />
        ))}
        <Button
          title="+ Add New Site"
          variant="secondary"
          onPress={() => {
            closeEditor();
            const parent = navigation.getParent();
            if (parent) parent.navigate('SitesList');
          }}
        />
      </>
    );
  }

  const editorTitle = !editing ? '' : {
    choice: `Change ${String((trail[editing.index] || {}).stepTitle || '').replace(/^Step \d+\s*[—-]\s*/i, '')}`,
    field: (() => {
      const step = steps.find((item) => item.id === editing.stepId);
      const field = step && (step.fields || []).find((item) => item.id === editing.fieldId);
      return field ? `Edit ${field.label}` : 'Edit';
    })(),
    site: 'Change site',
  }[editing.kind];
  const needsSave = editing && editing.kind === 'field';

  return (
    <FlowScreen
      title="Review"
      steps={progress.labels}
      step={progress.index}
      onBack={() => navigation.goBack()}
      error={formError}
      footer={<Button title="Submit request" loading={phase === 'submitting'} onPress={onSubmit} />}
    >
      <Text style={type.display} accessibilityRole="header">Confirm the request</Text>
      <Text style={type.muted}>Tap any detail to change it. Nothing is saved until you submit.</Text>
      {needsSitePin ? (
        <Button
          title="Update site location"
          variant="secondary"
          onPress={() => {
            const parent = navigation.getParent();
            if (parent) parent.navigate('SitesList');
          }}
        />
      ) : null}
      <View style={[styles.card, {
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderRadius: radius.card,
      }]}
      >
        {rows.map((row, index) => (
          <ReviewRow
            key={`${row.label}-${index}`}
            row={row}
            onEdit={row.edit && phase !== 'submitting' ? () => openEditor(row.edit) : null}
          />
        ))}
      </View>

      {standard ? (
        <View style={[styles.chargeCard, {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: radius.card,
        }]}
        >
          <Text style={[type.label, { color: colors.textTertiary }]}>YOUR BOOKING CHARGES</Text>
          <View style={styles.chargeRow}>
            <Text style={[type.body, { color: colors.text, flex: 1 }]}>{standard.label}</Text>
            <Text style={[type.body, styles.billValue]}>{formatCharge(standard.charge || 0)}</Text>
          </View>
          {priorityExtra > 0 ? (
            <View style={styles.chargeRow}>
              <Text style={[type.body, { color: colors.text, flex: 1 }]}>Priority response service</Text>
              <Text style={[type.body, styles.billValue]}>{formatCharge(priorityExtra)}</Text>
            </View>
          ) : null}
          {recoveryBalance && Number(recoveryBalance.installmentAmount || 0) > 0 ? (
            <View style={styles.chargeRow}>
              <Text style={[type.body, { color: colors.text, flex: 1 }]}>
                Pending travel recovery installment
              </Text>
              <Text style={[type.body, styles.billValue]}>
                ₹{Number(recoveryBalance.installmentAmount).toLocaleString('en-IN')}
              </Text>
            </View>
          ) : null}
          <View style={[styles.chargeRow, styles.chargeTotalRow, { borderTopColor: colors.border }]}>
            <Text style={[type.body, styles.billTotalLabel]}>Total</Text>
            <Text style={[type.body, styles.billTotalValue]}>
              {formatCharge(
                (standard.charge || 0)
                + priorityExtra
                + Number((recoveryBalance && recoveryBalance.installmentAmount) || 0),
              )}
            </Text>
          </View>
          <Text style={[type.small, { color: colors.textSecondary }]}>
            Included: partner visit, diagnosis, and labour for the selected task.
          </Text>
          <Text style={[type.small, { color: colors.textSecondary }]}>
            Not included: spare parts, materials, and extra work. Those appear only after you approve the partner estimate.
          </Text>
          <Text style={[type.small, { color: colors.textSecondary }]}>
            Travel or visit fees, if applicable, are calculated from the partner's GPS after the trip. Additional work is quoted after inspection.
          </Text>
          {recoveryBalance && Number(recoveryBalance.outstandingBalance || 0) > 0 ? (
            <Text style={[type.small, { color: colors.textSecondary }]}>
              A pending travel recovery of ₹{Number(recoveryBalance.outstandingBalance).toLocaleString('en-IN')} will be collected in ₹20 installments on this and future requests.
            </Text>
          ) : null}
        </View>
      ) : null}

      <BottomSheet
        visible={Boolean(editing)}
        title={editorTitle}
        onClose={closeEditor}
        footer={needsSave ? <Button title="Save" onPress={saveField} /> : null}
      >
        <View style={styles.sheetBody}>{renderEditor()}</View>
      </BottomSheet>
      <RequestSuccessPopup
        visible={Boolean(createdRequest)}
        title="Sent for acceptance"
        message="Your request has been sent to eligible Energy Hub specialists. You will be notified when a partner accepts it."
        reference={createdRequest && createdRequest.serviceRequest && createdRequest.serviceRequest.requestNumber
          ? `Request ID · ${createdRequest.serviceRequest.requestNumber}`
          : undefined}
        onOk={openCreatedRequest}
      />
    </FlowScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  chargeCard: {
    padding: 16,
    gap: 8,
  },
  chargeEyebrow: {
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: 1,
  },
  chargeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  chargeLabel: {
    color: 'rgba(255,255,255,0.9)',
  },
  chargeValue: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  billValue: {
    fontWeight: '700',
    textAlign: 'right',
  },
  billTotalLabel: {
    fontWeight: '800',
  },
  billTotalValue: {
    fontWeight: '800',
    textAlign: 'right',
  },
  chargeTotalRow: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.28)',
    paddingTop: 8,
    marginTop: 2,
  },
  chargeTotal: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: '800',
  },
  chargeNote: {
    color: 'rgba(255,255,255,0.8)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowCopy: {
    flex: 1,
    gap: 2,
  },
  pressed: {
    opacity: 0.7,
  },
  sheetBody: {
    gap: 10,
    paddingBottom: 8,
  },
});
