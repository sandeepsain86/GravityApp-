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
    saveDraft: jest.fn(async () => undefined),
    loadDraft: jest.fn(async () => null),
    clearDraft: jest.fn(async () => undefined),
  }),
  RegistrationProvider: ({ children }: { children: React.ReactNode }) => children,
}));

const mockSavePersonalDetails = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockSaveProfessionalDetails = jest.fn<(...args: unknown[]) => Promise<unknown>>();

jest.mock('../../../services/api', () => ({
  apiService: {
    getDocumentChecklist: () => Promise.resolve({ data: [] as Array<{ type: string; uploaded?: boolean }> }),
    savePersonalDetails: (...args: unknown[]) => mockSavePersonalDetails(...args),
    saveProfessionalDetails: (...args: unknown[]) => mockSaveProfessionalDetails(...args),
  },
}));

const Stack = createNativeStackNavigator<RootStackParamList>();
const HomeFallbackScreen = () => <Text>Partner home fallback</Text>;

describe('RegistrationFlowScreen', () => {
  const renderFlow = (partnerRole?: 'service_partner') => render(
    <UserPreferencesProvider>
      <RegistrationProvider>
        <NavigationContainer>
          <Stack.Navigator id="RegistrationStack">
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
    expect(screen.getAllByText(/Documents/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Review/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Step \d+ of 5/)).toBeTruthy();
    expect(screen.getByText('Current Address')).toBeTruthy();
    expect(screen.getByText('Emergency Contact Name')).toBeTruthy();
    expect(screen.getByText('Emergency Contact Phone')).toBeTruthy();
    expect(screen.getByText('Add profile photo')).toBeTruthy();
    expect(screen.getByText('Tell us about yourself')).toBeTruthy();
  });

  it('returns to Home when onboarding has no previous navigation route', async () => {
    const screen = renderFlow();
    await waitFor(() => expect(screen.getByLabelText('Go back')).toBeTruthy());

    fireEvent.press(screen.getByLabelText('Go back'));

    await waitFor(() => expect(screen.getByText('Partner home fallback')).toBeTruthy());
  });

  it('rejects an invalid emergency contact before saving personal details', async () => {
    mockSavePersonalDetails.mockClear();
    const screen = renderFlow('service_partner');
    await waitFor(() => expect(screen.getByText('Full Name')).toBeTruthy());

    fireEvent.changeText(screen.getByLabelText('Full Name'), 'Test Partner');
    fireEvent.changeText(screen.getByLabelText('Date of Birth'), '01/01/1990');
    fireEvent.changeText(screen.getByLabelText('Current Address'), 'Jaipur');
    fireEvent.changeText(screen.getByLabelText('Emergency Contact Name'), 'Emergency Contact');
    fireEvent.changeText(screen.getByLabelText('Emergency Contact Phone'), '987654321');
    fireEvent.press(screen.getByText('Save personal details'));

    await waitFor(() => expect(screen.getByText('Enter a valid 10-digit Indian emergency contact mobile number.')).toBeTruthy());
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
    fireEvent.changeText(screen.getByLabelText('Emergency Contact Phone'), '9876543210');
    fireEvent.press(screen.getByText('Save personal details'));

    await waitFor(() => expect(screen.getByText('Enter a valid date of birth in DD/MM/YYYY format.')).toBeTruthy());
    expect(mockSavePersonalDetails).not.toHaveBeenCalled();
  });

  it('lets a partner select experience and qualification without saving before final submission', async () => {
    mockSavePersonalDetails.mockResolvedValue({});
    mockSaveProfessionalDetails.mockResolvedValue({});
    const screen = renderFlow('service_partner');
    await waitFor(() => expect(screen.getByText('Full Name')).toBeTruthy());

    fireEvent.changeText(screen.getByLabelText('Full Name'), 'Test Partner');
    fireEvent.changeText(screen.getByLabelText('Date of Birth'), '01/01/1990');
    fireEvent.changeText(screen.getByLabelText('Current Address'), 'Jaipur');
    fireEvent.changeText(screen.getByLabelText('Emergency Contact Name'), 'Emergency Contact');
    fireEvent.changeText(screen.getByLabelText('Emergency Contact Phone'), '9876543210');
    fireEvent.press(screen.getByText('Save personal details'));
    await waitFor(() => expect(screen.getByText('Professional 2')).toBeTruthy());

    fireEvent.press(screen.getByLabelText('Electrician'));
    fireEvent.press(screen.getByLabelText('PLC / SCADA'));
    fireEvent.press(screen.getByLabelText('1 – 3 years'));
    fireEvent.press(screen.getByLabelText('ITI — Electrician Trade'));
    expect(screen.getByText('Years of Experience')).toBeTruthy();
    expect(screen.getByText('Highest Qualification')).toBeTruthy();
    fireEvent.press(screen.getByText('Save professional details'));

    await waitFor(() => expect(screen.getByText('Documents 3')).toBeTruthy());
    expect(mockSaveProfessionalDetails).not.toHaveBeenCalled();
  });
});
