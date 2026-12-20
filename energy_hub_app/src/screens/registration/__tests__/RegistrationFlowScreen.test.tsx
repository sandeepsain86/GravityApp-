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
const mockLogout = jest.fn<() => Promise<void>>();

jest.mock('../../../services/api', () => ({
  apiService: {
    getDocumentChecklist: () => mockGetDocumentChecklist(),
    savePersonalDetails: (...args: unknown[]) => mockSavePersonalDetails(...args),
    saveProfessionalDetails: (...args: unknown[]) => mockSaveProfessionalDetails(...args),
    saveBankDetails: () => Promise.resolve({}),
    saveServiceArea: () => Promise.resolve({}),
  },
}));

jest.mock('../../../providers/AuthProvider', () => ({
  useAuth: () => ({ logout: mockLogout }),
}));

const Stack = createNativeStackNavigator<RootStackParamList>();
const HomeFallbackScreen = ({ navigation }: { navigation: { navigate: (route: 'PersonalInfo') => void } }) => (
  <Text onPress={() => navigation.navigate('PersonalInfo')}>Partner home fallback</Text>
);

describe('RegistrationFlowScreen', () => {
  const renderFlow = (partnerRole?: 'service_partner', startAtHome = false) => render(
    <UserPreferencesProvider>
      <RegistrationProvider>
        <NavigationContainer>
          <Stack.Navigator id="RegistrationStack" initialRouteName={startAtHome ? 'Home' : 'PersonalInfo'}>
            <Stack.Screen
              name="PersonalInfo"
              component={RegistrationFlowScreen}
              initialParams={{ registrationId: 'reg-1', mobile: '9876543210', email: 'partner@example.com', partnerRole }}
            />
            <Stack.Screen name="Home" component={HomeFallbackScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </RegistrationProvider>
    </UserPreferencesProvider>
  );

  it('shows registration sections with stepper matching example.html', async () => {
    const screen = renderFlow();

    expect(screen.getByText('Full Name')).toBeTruthy();
    expect(screen.getAllByText(/Professional/).length).toBeGreaterThan(0);
    expect(screen.getByText('Personal 1')).toBeTruthy();
    expect(screen.queryByText('Professional 2')).toBeNull();
    expect(screen.queryByText('Documents 3')).toBeNull();
    expect(screen.queryByText('Review 5')).toBeNull();
    expect(screen.getByText(/Step \d+ of 5/)).toBeTruthy();
    expect(screen.getByText('Current Address')).toBeTruthy();
    expect(screen.getByText('Emergency Contact Name')).toBeTruthy();
    expect(screen.getByText('Alternative Number (required · different from registered number)')).toBeTruthy();
    expect(screen.getByText('Add profile photo')).toBeTruthy();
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
    await waitFor(() => expect(screen.getByText('Full Name')).toBeTruthy());

    fireEvent.changeText(screen.getByLabelText('Full Name'), 'Test Partner');
    fireEvent.changeText(screen.getByLabelText('Date of Birth'), '01/01/1990');
    fireEvent.changeText(screen.getByLabelText('Current Address'), 'Jaipur');
    fireEvent.changeText(screen.getByLabelText('Emergency Contact Name'), 'Emergency Contact');
    fireEvent.changeText(screen.getByLabelText('Alternative Number (required · different from registered number)'), '987654321');
    fireEvent.press(screen.getByText('Save personal details'));

    await waitFor(() => expect(screen.getByText('Enter a valid 10-digit Indian alternative (emergency contact) mobile number.')).toBeTruthy());
    expect(mockSavePersonalDetails).not.toHaveBeenCalled();
  });

  it('rejects an invalid date of birth before saving personal details', async () => {
    mockSavePersonalDetails.mockClear();
    const screen = renderFlow('service_partner');
    await waitFor(() => expect(screen.getByText('Full Name')).toBeTruthy());

    fireEvent.changeText(screen.getByLabelText('Full Name'), 'Test Partner');
    fireEvent.changeText(screen.getByLabelText('Date of Birth'), '31/02/1990');
    fireEvent.changeText(screen.getByLabelText('Current Address'), 'Jaipur');
    fireEvent.changeText(screen.getByLabelText('Emergency Contact Name'), 'Emergency Contact');
    fireEvent.changeText(screen.getByLabelText('Alternative Number (required · different from registered number)'), '9876543201');
    fireEvent.press(screen.getByText('Save personal details'));

    await waitFor(() => expect(screen.getByText('Enter a valid date of birth in DD/MM/YYYY format.')).toBeTruthy());
    expect(mockSavePersonalDetails).not.toHaveBeenCalled();
  });

  it('saves validated details after each registration section is continued', async () => {
    mockSavePersonalDetails.mockResolvedValue({});
    mockSaveProfessionalDetails.mockResolvedValue({});
    const screen = renderFlow('service_partner');
    await waitFor(() => expect(screen.getByText('Full Name')).toBeTruthy());

    fireEvent.changeText(screen.getByLabelText('Full Name'), 'Test Partner');
    fireEvent.changeText(screen.getByLabelText('Date of Birth'), '01/01/1990');
    fireEvent.changeText(screen.getByLabelText('Current Address'), 'Jaipur');
    fireEvent.changeText(screen.getByLabelText('Emergency Contact Name'), 'Emergency Contact');
    fireEvent.changeText(screen.getByLabelText('Alternative Number (required · different from registered number)'), '9876543201');
    fireEvent.press(screen.getByText('Save personal details'));
    await waitFor(() => expect(screen.getByText('Professional 2')).toBeTruthy());
    expect(screen.queryByText('Documents 3')).toBeNull();
    expect(mockSavePersonalDetails).toHaveBeenCalledTimes(1);
    expect(mockSaveDraft).toHaveBeenCalledWith(expect.objectContaining({ currentStep: 2 }));

    fireEvent.press(screen.getByLabelText('Electrician'));
    fireEvent.press(screen.getByLabelText('PLC / SCADA'));
    fireEvent.press(screen.getByLabelText('1 – 3 years'));
    fireEvent.press(screen.getByLabelText('ITI — Electrician Trade'));
    expect(screen.getByText('Years of Experience')).toBeTruthy();
    expect(screen.getByText('Highest Qualification')).toBeTruthy();
    fireEvent.press(screen.getByText('Save professional details'));

    await waitFor(() => expect(screen.getByText('Documents 3')).toBeTruthy());
    expect(screen.queryByText('Review 5')).toBeNull();
    expect(mockSaveProfessionalDetails).toHaveBeenCalledTimes(1);
    expect(mockSaveDraft).toHaveBeenLastCalledWith(expect.objectContaining({ currentStep: 3 }));
  });
});
