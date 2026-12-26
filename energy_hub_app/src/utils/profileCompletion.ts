import { UserRole } from '../types';

export const DOCUMENTS_BY_ROLE: Record<UserRole, Array<{ id: string; label: string; required: boolean }>> = {
  service_partner: [
    { id: 'id_proof', label: 'Aadhaar Card (ID Proof)', required: true },
    { id: 'address_proof', label: 'Address Proof', required: true },
    { id: 'educational_certificate', label: 'Educational Certificate', required: true },
    { id: 'certification', label: 'Professional Certifications', required: true },
    { id: 'cancelled_cheque', label: 'Cancelled Cheque', required: true },
  ],
  repairing_partner: [
    { id: 'business_registration', label: 'Business Registration', required: true },
    { id: 'gst', label: 'GST Certificate', required: true },
    { id: 'workshop_address', label: 'Workshop Address Proof', required: true },
    { id: 'owner_id', label: "Owner's ID Proof", required: true },
    { id: 'oem_certificate', label: 'Brand / OEM Certifications', required: false },
  ],
  panel_maker: [
    { id: 'gst', label: 'GST Certificate', required: true },
    { id: 'shop_license', label: 'Shop License', required: true },
    { id: 'fabrication_unit_address', label: 'Fabrication Unit Address Proof', required: true },
    { id: 'owner_id', label: "Owner's ID Proof", required: true },
    { id: 'oem_certificate', label: 'Brand / OEM Certifications', required: false },
  ],
  supplier: [
    { id: 'gst', label: 'GST Certificate', required: true },
    { id: 'shop_license', label: 'Shop License', required: true },
    { id: 'address_proof', label: 'Business Address Proof', required: true },
    { id: 'owner_id', label: "Owner's ID Proof", required: true },
  ],
};

export interface ProfileCompletionData {
  role?: string;
  fullName?: string;
  dateOfBirth?: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContact?: string;
  yearsExperience?: string | number;
  businessName?: string;
  qualification?: string;
  qualificationDetails?: string;
  specializationStatus?: string;
  documents?: Array<{ type?: string; status?: string }>;
  serviceAreas?: string[];
  serviceAreaDetails?: Array<{ name?: string; pincode?: string }>;
  bankDetails?: {
    accountHolderName?: string;
    accountNumberMasked?: string;
    ifscCode?: string;
  };
}

export type ProfileCompletionItemId =
  | 'photo'
  | 'personal'
  | 'professional'
  | 'specialization'
  | 'serviceArea'
  | 'bank'
  | 'documents';

export interface ProfileCompletionItem {
  id: ProfileCompletionItemId;
  title: string;
  complete: boolean;
}

const hasValue = (value: unknown) => value !== undefined && value !== null && String(value).trim().length > 0;

export function calculateProfileCompletion(
  profile: ProfileCompletionData | null,
  hasProfilePhoto: boolean,
  hasSpecialization: boolean,
) {
  const data = profile || {};
  const role = (data.role || 'service_partner') as UserRole;
  const requiredDocuments = DOCUMENTS_BY_ROLE[role] || DOCUMENTS_BY_ROLE.service_partner;
  const uploadedDocuments = Array.isArray(data.documents) ? data.documents : [];
  const documentsComplete = requiredDocuments
    .filter((document) => document.required)
    .every((required) => uploadedDocuments.some((document) => (
      !!document
      &&
      document.type === required.id && document.status !== 'rejected'
    )));
  const serviceAreaDetails = Array.isArray(data.serviceAreaDetails) ? data.serviceAreaDetails : [];
  const serviceAreas = Array.isArray(data.serviceAreas) ? data.serviceAreas : [];
  const hasServiceArea = Boolean(serviceAreaDetails.some((area) => (
    !!area
    && hasValue(area.name)
    && (!hasValue(area.pincode) || /^\d{6}$/.test(String(area.pincode)))
  )) || serviceAreas.some(hasValue));
  const needsServiceArea = role === 'service_partner' || role === 'repairing_partner';
  const specializationComplete = hasSpecialization
    || data.specializationStatus === 'pending'
    || data.specializationStatus === 'approved';

  const items: ProfileCompletionItem[] = [
    { id: 'photo', title: 'Profile photo', complete: hasProfilePhoto },
    {
      id: 'personal',
      title: 'Personal & contact details',
      complete: [data.fullName, data.dateOfBirth, data.address, data.emergencyContactName, data.emergencyContact].every(hasValue),
    },
    {
      id: 'professional',
      title: 'Professional details',
      complete: hasValue(data.businessName)
        && hasValue(data.yearsExperience)
        && hasValue(data.qualification || data.qualificationDetails),
    },
    { id: 'specialization', title: 'Specialization & skills', complete: specializationComplete },
    ...(needsServiceArea
      ? [{ id: 'serviceArea' as const, title: 'Service areas', complete: hasServiceArea }]
      : []),
    {
      id: 'bank',
      title: 'Bank & payout details',
      complete: hasValue(data.bankDetails?.accountHolderName)
        && hasValue(data.bankDetails?.accountNumberMasked)
        && hasValue(data.bankDetails?.ifscCode),
    },
    { id: 'documents', title: 'Required documents', complete: documentsComplete },
  ];
  const completedCount = items.filter((item) => item.complete).length;

  return {
    items,
    completedCount,
    totalCount: items.length,
    percentage: Math.round((completedCount / items.length) * 100),
  };
}
