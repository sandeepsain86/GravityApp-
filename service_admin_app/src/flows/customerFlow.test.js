import {
  buildProject,
  buildAmcQuote,
  buildRepair,
  buildReschedule,
  projectFields,
  projectTypeDetailFields,
  toggleAmcComplete,
  validateReschedule,
} from './customerFlow';

describe('AMC reschedule flow', () => {
  const now = new Date('2026-10-11T00:00:00');
  const contract = {
    id: 'contract-1',
    visitSchedule: { nextVisitDate: '2026-10-20' },
  };

  test('requires a future date, visit time, and selected reason', () => {
    expect(validateReschedule({
      requestedNewDate: '2026-10-20',
      requestedNewTime: '',
      reason: '',
    }, contract.visitSchedule.nextVisitDate, now)).toMatchObject({
      requestedNewDate: 'Choose a different date.',
      requestedNewTime: 'Choose a visit time.',
      reason: 'Choose a reason for the new date.',
    });
  });

  test('builds a request with the chosen schedule and optional notes', () => {
    expect(buildReschedule(contract, {
      requestedNewDate: '2026-10-22',
      requestedNewTime: '14:00',
      reason: 'Production schedule conflict',
      notes: 'Shutdown begins at noon.',
    })).toEqual({
      contractId: 'contract-1',
      oldScheduledDate: '2026-10-20',
      requestedNewDate: '2026-10-22',
      requestedNewTime: '14:00',
      reason: 'Production schedule conflict',
      notes: 'Shutdown begins at noon.',
    });
  });

});

describe('AMC complete coverage selection', () => {
  test('selects every equipment option when complete coverage is enabled', () => {
    expect(toggleAmcComplete(false, ['pump', 'motor'])).toEqual({
      complete: true,
      equipment: ['pump', 'motor'],
    });

  });

  test('omits an empty description from an AMC quote request', () => {
    expect(buildAmcQuote({
      siteId: 'site-1',
      complete: true,
      contractType: 'comprehensive',
    }, {
      offer: { label: 'Complete AMC for Full Plant / Factory' },
      equipment: [],
      contractTypes: [{ code: 'comprehensive', label: 'Comprehensive' }],
      plantFields: [{ code: 'plant_size', label: 'Plant size', meta: {} }],
    })).toEqual({
      siteId: 'site-1',
      requestType: 'new_amc',
      requestedService: 'Complete AMC for Full Plant / Factory — Comprehensive',
      submit: true,
    });
  });

  test('clears every equipment option when complete coverage is disabled', () => {
    expect(toggleAmcComplete(true, ['pump', 'motor'])).toEqual({
      complete: false,
      equipment: [],
    });
  });
});

describe('project consultation selection', () => {
  test('includes the chosen consultation in supported project details', () => {
    expect(buildProject({
      fields: ['title', 'siteId', 'description'],
      categoryCode: 'panels',
      projectTypeCode: 'mcc_panel',
      title: 'New MCC panel',
      siteId: 'site-1',
      description: 'Install an MCC panel.',
      consultationType: 'site_visit',
      consultationTypeLabel: 'Site Visit & Assessment',
    })).toMatchObject({
      details: [{
        key: 'consultation_type',
        value: 'Site Visit & Assessment',
        dataType: 'text',
      }],
    });
  });

  test('uses prototype project fields and submits the entered details', () => {
    const values = {
      fields: projectFields('mcc_panel'),
      categoryCode: 'electrical',
      projectTypeCode: 'mcc_panel',
      projectTypeName: 'New MCC Panel',
      siteId: 'site-1',
      projectDetailValues: {
        motor_feeders: '12',
        largest_motor_kw: '37 kW',
      },
      consultationType: 'free_call',
      consultationTypeLabel: 'Free Call Discussion',
    };

    expect(projectTypeDetailFields('mcc_panel').map((field) => field.label)).toEqual([
      'No. of Motor Feeders',
      'Largest Motor (kW)',
      'Total Connected Load (kW)',
    ]);
    expect(buildProject(values)).toMatchObject({
      title: 'New MCC Panel',
      description: 'No. of Motor Feeders: 12\nLargest Motor (kW): 37 kW',
      details: [
        { key: 'motor_feeders', value: '12', dataType: 'text' },
        { key: 'largest_motor_kw', value: '37 kW', dataType: 'text' },
        { key: 'consultation_type', value: 'Free Call Discussion', dataType: 'text' },
      ],
    });
  });

  test('persists selected project date and time in the request details', () => {
    expect(buildProject({
      fields: ['siteId'],
      categoryCode: 'electrical',
      projectTypeCode: 'mcc_panel',
      projectTypeName: 'New MCC Panel',
      siteId: 'site-1',
      preferredDate: '2026-11-15',
      preferredTime: '09:00',
    }).details).toEqual([
      { key: 'preferred_date', value: '2026-11-15', dataType: 'date' },
      { key: 'preferred_time', value: '09:00', dataType: 'text' },
    ]);
  });

  describe('repair recommendation booking details', () => {
    test('preserves the recommended option and selected booking time in the ticket', () => {
      const ticket = buildRepair({
        siteId: 'site-1',
        deviceId: 'device-1',
        repairScope: 'workshop',
        serviceType: 'component_repair',
        priority: 'normal',
        issueDescription: 'Drive output phase fault.',
        symptoms: 'Output phase fault',
        faultInformation: 'IGBT module damage.',
        repairDeviceLabel: 'VFD',
        repairLogisticsLabel: 'Gravity Hub Pickup & Drop',
        repairRecommendationScopeLabel: 'Repair Only',
        repairRecommendationCost: '₹3,500 – ₹5,000',
        preferredDate: '2026-10-20',
        preferredTime: '9:00 AM',
      });

      expect(ticket.additionalRequirements).toContain('Recommended option: Repair Only (₹3,500 – ₹5,000)');
      expect(ticket.additionalRequirements).toContain('Preferred date: 2026-10-20');
      expect(ticket.additionalRequirements).toContain('Preferred time: 9:00 AM');
    });

    test('critical repairs do not persist date or time scheduling', () => {
      const urgent = buildRepair({
        siteId: 'site-1',
        deviceId: 'device-1',
        repairScope: 'workshop',
        serviceType: 'component_repair',
        priority: 'urgent',
        repairUrgency: 'emergency',
        preferredDate: '',
        preferredTime: '',
        issueDescription: 'Production line stopped.',
        symptoms: 'Device has no output',
        faultInformation: 'Emergency electrical fault.',
      });

      expect(urgent.priority).toBe('urgent');
      expect(urgent.additionalRequirements).toContain('Urgency: Critical');
      expect(urgent.additionalRequirements).toContain('Priority extra charge: INR 200');
      expect(urgent.additionalRequirements).not.toContain('Preferred date');
      expect(urgent.additionalRequirements).not.toContain('Preferred time');
    });

    test('urgent repairs preserve the selected offer and requested service window', () => {
      const urgent = buildRepair({
        siteId: 'site-1',
        deviceId: 'device-1',
        repairScope: 'workshop',
        serviceType: 'component_repair',
        priority: 'urgent',
        repairUrgency: 'urgent',
        priorityOffer: 180,
        requestedWithinHours: 5,
        preferredDate: '2026-10-20',
        preferredTime: '9:00 AM',
        issueDescription: 'Production line stopped.',
        symptoms: 'Device has no output',
        faultInformation: 'Electrical fault.',
      });

      expect(urgent.additionalRequirements).toContain('Urgency: Urgent');
      expect(urgent.additionalRequirements).toContain('Priority extra charge: INR 180');
      expect(urgent.additionalRequirements).toContain('Requested within: 5 hours');
      expect(urgent.additionalRequirements).not.toContain('Preferred date');
      expect(urgent.additionalRequirements).not.toContain('Preferred time');
    });
  });
});
