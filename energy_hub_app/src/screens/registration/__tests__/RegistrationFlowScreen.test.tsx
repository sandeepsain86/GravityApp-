import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { describe, expect, it, jest } from '@jest/globals';
import { RegistrationFlowScreen } from '../RegistrationFlowScreen';
import { RegistrationProvider } from '../../../providers/RegistrationProvider';
import { UserPreferencesProvider } from '../../../providers/UserPreferencesProvider';
import { RootStackParamList } from '../../../navigation/RootNavigator';
import { DOCUMENTS_BY_ROLE } from '../../../utils/profileCompletion';

jest.mock('../../../providers/UserPreferencesProvider', () => ({
  useUserPreferences: () => ({ colors: { background: '#ffffff' } }),
  UserPreferencesProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('../../../providers/RegistrationProvider', () => ({
  useRegistration: () => ({
    draft: null,
    isReady: true,
    saveDraft: mockSaveDraft,
    loadDraft: jest.fn(async () => null),
    clearDraft: jest.fn(async () => undefined),
  }),
  RegistrationProvider: ({ children }: { children: React.ReactNode }) => children,
}));

const mockSavePersonalDetails = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockSaveProfessionalDetails = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockSaveDraft = jest.fn<(...args: unknown[]) => Promise<void>>();
const mockGetDocumentChecklist = jest.fn(() => Promise.resolve({ data: [] as Array<{ type: string; uploaded?: boolean }> }));
const mockLookupPincode = jest.fn<(pincode: string) => Promise<{ data: { locations: Array<{ name: string; district: string; state: string; pincode: string }> } }>>();
const mockGetRegistration = jest.fn<() => Promise<{ data: Record<string, unknown> }>>();
const mockLogout = jest.fn<() => Promise<void>>();

jest.mock('../../../services/api', () => ({
  apiService: {
    getDocumentChecklist: () => mockGetDocumentChecklist(),
    lookupPincode: (pincode: string) => mockLookupPincode(pincode),
    getRegistration: () => mockGetRegistration(),
    savePersonalDetails: (...args: unknown[]) => mockSavePersonalDetails(...args),
    saveProfessionalDetails: (...args: unknown[]) => mockSaveProfessionalDetails(...args),
    saveBankDetails: () => Promise.resolve({}),
    saveServiceArea: () => Promise.resolve({}),
  },
}));

jest.mock('../../../services/imagePicker', () => ({
  launchCameraAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file://portrait.jpg', base64: 'cGhvdG8=', mimeType: 'image/jpeg' }],
  })),
}));

jest.mock('../../../providers/AuthProvider', () => ({
  useAuth: () => ({ logout: mockLogout }),
}));

const Stack = createNativeStackNavigator<RootStackParamList>();
const HomeFallbackScreen = ({ navigation }: { navigation: { navigate: (route: 'PersonalInfo') => void } }) => (
  <Text onPress={() => navigation.navigate('PersonalInfo')}>Partner home fallback</Text>
);

describe('RegistrationFlowScreen', () => {
  const renderFlow = (partnerRole?: 'service_partner', startAtHome = false, startAtServiceArea = false, startAtDocuments = false) => render(
    <UserPreferencesProvider>
      <RegistrationProvider>
        <NavigationContainer>
          <Stack.Navigator id="RegistrationStack" initialRouteName={startAtHome ? 'Home' : 'PersonalInfo'}>
            <Stack.Screen
              name="PersonalInfo"
              component={RegistrationFlowScreen}
              initialParams={{
                registrationId: 'reg-1',
                mobile: '9876543210',
                email: 'partner@example.com',
                partnerRole,
                initialSection: startAtServiceArea ? 'serviceArea' : startAtDocuments ? 'documents' : undefined,
                resumeFromProfile: startAtServiceArea || startAtDocuments,
              }}
            />
            <Stack.Screen name="Home" component={HomeFallbackScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </RegistrationProvider>
    </UserPreferencesProvider>
  );

  it('shows registration sections with stepper matching example.html', async () => {
    const screen = renderFlow();

    expect(screen.getByText('First name')).toBeTruthy();
    expect(screen.getByText('Middle name (optional)')).toBeTruthy();
    expect(screen.getByText('Last name')).toBeTruthy();
    expect(screen.getByLabelText('First name').props.placeholder).toBe('e.g. Rohit');
    expect(screen.getByLabelText('Middle name (optional)').props.placeholder).toBe('e.g. Kumar');
    expect(screen.getByLabelText('Last name').props.placeholder).toBe('e.g. Saini');
    expect(screen.getAllByText(/Professional/).length).toBeGreaterThan(0);
    expect(screen.getByText('Personal Details')).toBeTruthy();
    expect(screen.queryByText('Professional Details 2')).toBeNull();
    expect(screen.queryByText('Documents 3')).toBeNull();
    expect(screen.queryByText('Application Summary 5')).toBeNull();
    expect(screen.getByText(/Step \d+ of 5/)).toBeTruthy();
    expect(screen.getByText('Current Address')).toBeTruthy();
    expect(screen.getByText('Take profile photo')).toBeTruthy();
    expect(screen.getByText('Emergency contact')).toBeTruthy();
    expect(screen.getByText('Emergency contact name')).toBeTruthy();
    expect(screen.getByText('Emergency contact number')).toBeTruthy();
    expect(screen.queryByText('Enter a person\'s name and a different mobile number. The name box does not accept numbers.')).toBeNull();
    expect(screen.getByText('Tell us about yourself')).toBeTruthy();
  });

  it('does not show a document-checklist loading error on the initial personal-details section', async () => {
    mockGetDocumentChecklist.mockRejectedValueOnce(new Error('Could not load the document checklist.'));
    const screen = renderFlow('service_partner');

    expect(await screen.findByText('Current Address')).toBeTruthy();
    expect(screen.queryByText('Could not load the document checklist.')).toBeNull();
    expect(screen.queryByText('Please correct the highlighted personal details.')).toBeNull();

    fireEvent.press(screen.getByText('Save personal details'));
    expect(await screen.findByText('Please correct the highlighted personal details.')).toBeTruthy();
  });

  it('lets partners continue without uploading documents or entering bank details', async () => {
    mockGetRegistration.mockResolvedValueOnce({
      data: {
        personalDetails: {
          fullName: 'Test Partner',
          dateOfBirth: '01/01/1990',
          address: 'Jaipur',
          emergencyContactName: 'Emergency Contact',
          emergencyContact: '9876543201',
          profilePhoto: 'https://example.com/profile.jpg',
        },
        professionalDetails: {
          partnerType: 'service_partner',
          experience: '1 – 3 years',
          qualification: 'ITI — Electrician Trade',
          businessName: 'Test Services',
          categories: ['Electrician'],
        },
        bankDetails: {},
      },
    });
    const screen = renderFlow('service_partner', false, false, true);

    const continueButton = await screen.findByText('Save & continue (documents optional)');
    fireEvent.press(continueButton);

    await waitFor(() => expect(screen.getByText('Area Details')).toBeTruthy());
  });

  it('returns to sign-in instead of opening Home when registration has no previous route', async () => {
    mockLogout.mockClear();
    const screen = renderFlow();
    await waitFor(() => expect(screen.getByLabelText('Go back')).toBeTruthy());

    fireEvent.press(screen.getByLabelText('Go back'));

    await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Partner home fallback')).toBeNull();
  });

  it('returns to the previous screen when registration has navigation history', async () => {
    mockLogout.mockClear();
    const screen = renderFlow(undefined, true);
    fireEvent.press(screen.getByText('Partner home fallback'));
    await waitFor(() => expect(screen.getByLabelText('Go back')).toBeTruthy());

    fireEvent.press(screen.getByLabelText('Go back'));

    await waitFor(() => expect(screen.getByText('Partner home fallback')).toBeTruthy());
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('rejects an invalid emergency contact before saving personal details', async () => {
    mockSavePersonalDetails.mockClear();
    const screen = renderFlow('service_partner');
    await waitFor(() => expect(screen.getByText('First name')).toBeTruthy());

    fireEvent.changeText(screen.getByLabelText('First name'), 'Test');
    fireEvent.changeText(screen.getByLabelText('Last name'), 'Partner');
    fireEvent.changeText(screen.getByLabelText('Date of Birth'), '01/01/1990');
    fireEvent.changeText(screen.getByLabelText('Current Address'), 'Jaipur');
    fireEvent.changeText(screen.getByLabelText('Emergency contact name'), 'Emergency Contact');
    fireEvent.changeText(screen.getByLabelText('Emergency contact number'), '987654321');
    fireEvent.press(screen.getByText('Save personal details'));

    await waitFor(() => expect(screen.getByText('Enter a valid 10-digit Indian alternative (emergency contact) mobile number.')).toBeTruthy());
    expect(mockSavePersonalDetails).not.toHaveBeenCalled();
  });

  it('rejects an invalid date of birth before saving personal details', async () => {
    mockSavePersonalDetails.mockClear();
    const screen = renderFlow('service_partner');
    await waitFor(() => expect(screen.getByText('First name')).toBeTruthy());

    fireEvent.changeText(screen.getByLabelText('First name'), 'Test');
    fireEvent.changeText(screen.getByLabelText('Last name'), 'Partner');
    fireEvent.changeText(screen.getByLabelText('Date of Birth'), '31/02/1990');
    fireEvent.changeText(screen.getByLabelText('Current Address'), 'Jaipur');
    fireEvent.changeText(screen.getByLabelText('Emergency contact name'), 'Emergency Contact');
    fireEvent.changeText(screen.getByLabelText('Emergency contact number'), '9876543201');
    fireEvent.press(screen.getByText('Save personal details'));

    await waitFor(() => expect(screen.getByText('Enter a valid date of birth in DD/MM/YYYY format.')).toBeTruthy());
    expect(mockSavePersonalDetails).not.toHaveBeenCalled();
  });

  it('requires a profile photo before allowing personal details to continue', async () => {
    mockSavePersonalDetails.mockClear();
    const screen = renderFlow('service_partner');
    await waitFor(() => expect(screen.getByText('First name')).toBeTruthy());

    fireEvent.changeText(screen.getByLabelText('First name'), 'Test');
    fireEvent.changeText(screen.getByLabelText('Last name'), 'Partner');
    fireEvent.changeText(screen.getByLabelText('Date of Birth'), '01/01/1990');
    fireEvent.changeText(screen.getByLabelText('Current Address'), 'Jaipur');
    fireEvent.changeText(screen.getByLabelText('Emergency contact name'), 'Emergency Contact');
    fireEvent.changeText(screen.getByLabelText('Emergency contact number'), '9876543201');
    fireEvent.press(screen.getByText('Save personal details'));

    expect(await screen.findByText('Take a profile photo to continue.')).toBeTruthy();
    expect(mockSavePersonalDetails).not.toHaveBeenCalled();
  });

  it('saves validated details after each registration section is continued', async () => {
    mockSavePersonalDetails.mockResolvedValue({});
    mockSaveProfessionalDetails.mockResolvedValue({});
    const screen = renderFlow('service_partner');
    await waitFor(() => expect(screen.getByText('First name')).toBeTruthy());

    fireEvent.changeText(screen.getByLabelText('First name'), 'Test');
    fireEvent.changeText(screen.getByLabelText('Last name'), 'Partner');
    fireEvent.changeText(screen.getByLabelText('Date of Birth'), '01/01/1990');
    fireEvent.changeText(screen.getByLabelText('Current Address'), 'Jaipur');
    fireEvent.changeText(screen.getByLabelText('Emergency contact name'), 'Emergency Contact');
    fireEvent.changeText(screen.getByLabelText('Emergency contact number'), '9876543201');
    fireEvent.press(screen.getByLabelText('Take profile photo'));
    await waitFor(() => expect(screen.getByLabelText('Retake profile photo')).toBeTruthy());
    fireEvent.press(screen.getByText('Save personal details'));
    await waitFor(() => expect(screen.getByText('Professional Details')).toBeTruthy());
    expect(screen.queryByText('Documents 3')).toBeNull();
    expect(mockSavePersonalDetails).toHaveBeenCalledTimes(1);
    expect(mockSaveDraft).toHaveBeenCalledWith(expect.objectContaining({ currentStep: 2 }));

    fireEvent.press(screen.getByLabelText('Electrician'));
    fireEvent.press(screen.getByLabelText('PLC / SCADA'));
    fireEvent.press(screen.getByLabelText('VFD / Drives'));
    fireEvent.press(screen.getByLabelText('Panel / MCC'));
    expect(await screen.findByText('You can select up to 3 categories.')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('1 – 3 years'));
    fireEvent.changeText(screen.getByLabelText('Business Name'), 'Jaipur Power Works');
    fireEvent.press(screen.getByLabelText('ITI — Electrician Trade'));
    expect(screen.getByText('Years of Experience')).toBeTruthy();
    expect(screen.getByText('Highest Qualification')).toBeTruthy();
    fireEvent.press(screen.getByText('Save professional details'));

    await waitFor(() => expect(screen.getAllByText('Documents').length).toBeGreaterThan(0));
    expect(screen.queryByText('Application Summary 5')).toBeNull();
    expect(mockSaveProfessionalDetails).toHaveBeenCalledTimes(1);
    expect(mockSaveProfessionalDetails).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        categories: ['Electrician', 'PLC / SCADA', 'VFD / Drives'],
        businessName: 'Jaipur Power Works',
      })
    );
    expect(mockSaveDraft).toHaveBeenLastCalledWith(expect.objectContaining({ currentStep: 3 }));
    expect(screen.getByLabelText('Bank Name (optional)')).toBeTruthy();
    const accountHolderInput = screen.getByLabelText('Account Holder Name (same as profile name)');
    expect(accountHolderInput.props.value).toBe('Test Partner');
    expect(accountHolderInput.props.editable).toBe(false);
  });

  it('strips digits from full and emergency contact names', async () => {
    const screen = renderFlow('service_partner');
    await waitFor(() => expect(screen.getByText('First name')).toBeTruthy());

    fireEvent.changeText(screen.getByLabelText('First name'), 'Partner 123');
    fireEvent.changeText(screen.getByLabelText('Emergency contact name'), 'Contact 456');

    expect(screen.getByLabelText('First name').props.value).toBe('Partner ');
    expect(screen.getByLabelText('Emergency contact name').props.value).toBe('Contact ');
  });

  it('requires the emergency contact name to differ from the partner name', async () => {
    mockSavePersonalDetails.mockClear();
    const screen = renderFlow('service_partner');
    await waitFor(() => expect(screen.getByText('First name')).toBeTruthy());

    fireEvent.changeText(screen.getByLabelText('First name'), 'Asha');
    fireEvent.changeText(screen.getByLabelText('Last name'), 'Partner');
    fireEvent.changeText(screen.getByLabelText('Emergency contact name'), '  asha   partner ');

    expect(screen.getByText('Emergency contact name must be different from your profile name.')).toBeTruthy();
    fireEvent.press(screen.getByText('Save personal details'));
    expect(mockSavePersonalDetails).not.toHaveBeenCalled();
  });

  it('looks up PIN-code locations and lets the partner select one as a service area', async () => {
    mockGetRegistration.mockResolvedValueOnce({
      data: {
        personalDetails: {
          fullName: 'Test Partner',
          dateOfBirth: '01/01/1990',
          address: 'Jaipur',
          emergencyContactName: 'Emergency Contact',
          emergencyContact: '9876543201',
          profilePhoto: 'https://example.com/profile.jpg',
        },
        professionalDetails: {
          partnerType: 'service_partner',
          experience: '1 – 3 years',
          qualification: 'ITI — Electrician Trade',
          businessName: 'Test Services',
          categories: ['Electrician'],
        },
        bankDetails: {
          accountNumber: '1234567890',
          ifscCode: 'HDFC0001234',
        },
      },
    });
    mockGetDocumentChecklist.mockResolvedValueOnce({
      data: DOCUMENTS_BY_ROLE.service_partner.map((document) => ({ type: document.id, uploaded: true })),
    });
    mockLookupPincode.mockResolvedValueOnce({
      data: {
        locations: [{ name: 'Devi Nagar', district: 'Jaipur', state: 'Rajasthan', pincode: '302012' }],
      },
    });
    const screen = renderFlow('service_partner', false, true);

    await screen.findByLabelText('PIN code');
    fireEvent.changeText(screen.getByLabelText('PIN code'), '302012');
    expect(await screen.findByText('Select area for PIN 302012')).toBeTruthy();
    expect(mockLookupPincode).toHaveBeenCalledWith('302012');
    fireEvent.press(screen.getByLabelText('Devi Nagar, Jaipur, Rajasthan'));
    expect(screen.getAllByLabelText('Devi Nagar, Jaipur, Rajasthan')[0].props.accessibilityState.checked).toBe(true);
  });

  it('warns when a looked-up PIN area is outside the already selected service areas', async () => {
    mockGetRegistration.mockResolvedValueOnce({
      data: {
        personalDetails: {
          fullName: 'Test Partner',
          dateOfBirth: '01/01/1990',
          address: 'Jaipur',
          emergencyContactName: 'Emergency Contact',
          emergencyContact: '9876543201',
          profilePhoto: 'https://example.com/profile.jpg',
        },
        professionalDetails: {
          partnerType: 'service_partner',
          experience: '1 – 3 years',
          qualification: 'ITI — Electrician Trade',
          businessName: 'Test Services',
          categories: ['Electrician'],
        },
        bankDetails: {
          accountNumber: '1234567890',
          ifscCode: 'HDFC0001234',
        },
        serviceAreas: 'Mansarovar',
      },
    });
    mockGetDocumentChecklist.mockResolvedValueOnce({
      data: DOCUMENTS_BY_ROLE.service_partner.map((document) => ({ type: document.id, uploaded: true })),
    });
    mockLookupPincode.mockResolvedValueOnce({
      data: {
        locations: [{ name: 'Devi Nagar', district: 'Jaipur', state: 'Rajasthan', pincode: '302012' }],
      },
    });
    const screen = renderFlow('service_partner', false, true);

    await screen.findByLabelText('PIN code');
    fireEvent.changeText(screen.getByLabelText('PIN code'), '302012');
    expect(await screen.findByText('You do not work in this PIN code area. You can select: Mansarovar.')).toBeTruthy();
  });
});
