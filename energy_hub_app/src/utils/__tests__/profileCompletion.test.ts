import { calculateProfileCompletion, DOCUMENTS_BY_ROLE } from '../profileCompletion';
import { describe, expect, it } from '@jest/globals';

describe('calculateProfileCompletion', () => {
  it('requires five service partner verification documents', () => {
    expect(DOCUMENTS_BY_ROLE.service_partner.filter((document) => document.required)).toHaveLength(5);
    expect(DOCUMENTS_BY_ROLE.service_partner.find((document) => document.id === 'id_proof')?.label)
      .toContain('Aadhaar');
    expect(DOCUMENTS_BY_ROLE.service_partner.find((document) => document.id === 'cancelled_cheque')?.required)
      .toBe(true);
  });

  it('counts required profile sections and role-specific documents', () => {
    const result = calculateProfileCompletion({
      role: 'supplier',
      fullName: 'Asha Partner',
      dateOfBirth: '1990-01-01',
      address: 'Jaipur',
      emergencyContactName: 'Ravi',
      emergencyContact: '9876543210',
      yearsExperience: 5,
      businessName: 'Asha Services',
      qualification: 'ITI',
      specializationStatus: 'pending',
      documents: [
        { type: 'gst', status: 'pending' },
        { type: 'shop_license', status: 'uploaded' },
        { type: 'address_proof', status: 'verified' },
        { type: 'owner_id', status: 'pending' },
      ],
      bankDetails: {
        accountHolderName: 'Asha Partner',
        accountNumberMasked: '•••• 1234',
        ifscCode: 'ABCD0123456',
      },
    }, true, false);

    expect(result.percentage).toBe(100);
    expect(result.completedCount).toBe(result.totalCount);
  });

  it('reports missing required documents and includes service area only for relevant roles', () => {
    const result = calculateProfileCompletion({
      role: 'service_partner',
      documents: [{ type: 'id_proof', status: 'rejected' }],
    }, false, false);

    expect(result.items.map((item) => item.id)).toContain('serviceArea');
    expect(result.items.find((item) => item.id === 'documents')?.complete).toBe(false);
    expect(result.percentage).toBeLessThan(100);
  });

  it('requires a business name to complete professional details', () => {
    const result = calculateProfileCompletion({
      role: 'service_partner',
      yearsExperience: 5,
      qualification: 'ITI',
    }, true, true);

    expect(result.items.find((item) => item.id === 'professional')?.complete).toBe(false);
  });
});
