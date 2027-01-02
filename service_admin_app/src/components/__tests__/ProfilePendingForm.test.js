import React from 'react';
import { act, create } from 'react-test-renderer';
import { Text as NativeText } from 'react-native';
import { ProfilePendingForm } from '../ProfilePendingForm';

global.IS_REACT_ACT_ENVIRONMENT = true;

const mockGetProfile = jest.fn();
const mockUpdateProfile = jest.fn();
const mockRefreshAccount = jest.fn();
const mockUpdateCompany = jest.fn();
const mockListSites = jest.fn();
const mockCreateSite = jest.fn();
const mockUpdateSite = jest.fn();

jest.mock('../../api/resources', () => ({
  profileApi: {
    get: (...args) => mockGetProfile(...args),
    update: (...args) => mockUpdateProfile(...args),
  },
  companyApi: {
    create: jest.fn(),
    mine: jest.fn(),
    update: (...args) => mockUpdateCompany(...args),
  },
  siteApi: {
    create: (...args) => mockCreateSite(...args),
    list: (...args) => mockListSites(...args),
    update: (...args) => mockUpdateSite(...args),
  },
}));

jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ refreshAccount: mockRefreshAccount }),
}));

jest.mock('../../theme/ThemeContext', () => ({
  useTheme: () => ({ colors: {} }),
}));

jest.mock('../../flows/useCatalog', () => ({
  useCatalog: () => ({ groups: { industry: [] } }),
}));

jest.mock('../../utils/companyIndustries', () => ({
  companyIndustryOptions: () => [{ value: 'solar', label: 'Solar' }],
}));

jest.mock('../../utils/format', () => ({
  formatCoordinate: () => '',
}));

jest.mock('../../utils/gst', () => ({
  isValidGstin: () => true,
  normalizeGstin: (value) => value,
}));

jest.mock('../../location/gps', () => ({
  captureCurrentLocation: jest.fn(),
}));

jest.mock('../../utils/pickPhoto', () => ({
  pickProfilePhoto: jest.fn().mockResolvedValue(`data:image/jpeg;base64,${'A'.repeat(100)}`),
}));

jest.mock('../TextField', () => ({
  TextField: ({ label, ...props }) => {
    const ReactRuntime = require('react');
    const { TextInput } = require('react-native');
    return ReactRuntime.createElement(TextInput, { ...props, accessibilityLabel: label });
  },
}));

jest.mock('../Banner', () => ({ Banner: () => null }));
jest.mock('../Glyph', () => ({ Glyph: () => null }));
jest.mock('../ui/Button', () => ({
  Button: ({ title, onPress }) => {
    const ReactRuntime = require('react');
    const { Pressable: RNPressable, Text } = require('react-native');
    return ReactRuntime.createElement(
      RNPressable,
      { accessibilityRole: 'button', accessibilityLabel: title, onPress },
      ReactRuntime.createElement(Text, null, title),
    );
  },
}));
jest.mock('../ui/Select', () => ({
  Select: ({ label, options = [], onChange }) => {
    const ReactRuntime = require('react');
    const { Pressable: RNPressable, Text } = require('react-native');
    return ReactRuntime.createElement(
      RNPressable,
      {
        accessibilityRole: 'button',
        accessibilityLabel: label,
        onPress: () => onChange(options[0] ? options[0].value : 'other'),
      },
      ReactRuntime.createElement(Text, null, label),
    );
  },
}));
jest.mock('../ui/LocationCard', () => ({ LocationCard: () => null }));

describe('ProfilePendingForm', () => {
  beforeEach(() => {
    mockGetProfile.mockReset().mockResolvedValue({
      profile: {},
      profileDetails: {},
    });
    mockUpdateProfile.mockReset().mockResolvedValue({ user: { id: 'user-1' } });
    mockRefreshAccount.mockReset().mockResolvedValue({});
    mockUpdateCompany.mockReset().mockResolvedValue({});
    mockListSites.mockReset().mockResolvedValue({ sites: [] });
    mockCreateSite.mockReset().mockResolvedValue({});
    mockUpdateSite.mockReset().mockResolvedValue({});
  });

  it('does not overwrite typed fields when the saved profile request finishes late', async () => {
    let resolveProfile;
    mockGetProfile.mockReturnValueOnce(new Promise((resolve) => {
      resolveProfile = resolve;
    }));

    let tree;
    act(() => {
      tree = create(
        <ProfilePendingForm
          onSubmitted={jest.fn()}
          submitting={false}
          setSubmitting={jest.fn()}
          formError=""
          setFormError={jest.fn()}
        />,
      );
    });

    act(() => {
      tree.root.findByProps({ accessibilityLabel: 'First name *' }).props.onChangeText('Typed');
    });
    expect(tree.root.findByProps({ accessibilityLabel: 'First name *' }).props.value).toBe('Typed');

    await act(async () => {
      resolveProfile({
        profile: { fullName: 'Saved Account Name' },
        profileDetails: {},
      });
      await Promise.resolve();
    });

    expect(tree.root.findByProps({ accessibilityLabel: 'First name *' }).props.value).toBe('Typed');
    expect(tree.root.findByProps({ accessibilityLabel: 'Last name *' }).props.value).toBe('Name');
    act(() => tree.unmount());
  });

  it('sends entered fields to the draft-save endpoint', async () => {
    let tree;
    await act(async () => {
      tree = create(
        <ProfilePendingForm
          onSubmitted={jest.fn()}
          submitting={false}
          setSubmitting={jest.fn()}
          formError=""
          setFormError={jest.fn()}
        />,
      );
      await Promise.resolve();
    });

    act(() => {
      tree.root.findByProps({ accessibilityLabel: 'First name *' }).props.onChangeText('Typed');
    });
    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Save Draft' }).props.onPress();
    });

    expect(mockUpdateProfile).toHaveBeenCalledWith(expect.objectContaining({
      profileDetails: expect.objectContaining({ firstName: 'Typed' }),
    }));
    expect(tree.root.findAllByType(NativeText)
      .some((node) => node.props.children === 'Draft saved. You can finish and submit it later.')).toBe(true);
    act(() => tree.unmount());
  });

  it('submits pending-company profile details without calling approval-gated site APIs', async () => {
    mockGetProfile.mockResolvedValue({
      profile: {},
      profileDetails: {},
      company: { id: 'company-1', approvalStatus: 'pending' },
    });
    mockUpdateCompany.mockResolvedValue({
      company: { id: 'company-1', approvalStatus: 'pending' },
    });

    let tree;
    await act(async () => {
      tree = create(
        <ProfilePendingForm
          onSubmitted={jest.fn()}
          submitting={false}
          setSubmitting={jest.fn()}
          formError=""
          setFormError={jest.fn()}
        />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    function fill(label, value) {
      act(() => {
        tree.root.findByProps({ accessibilityLabel: label }).props.onChangeText(value);
      });
    }

    function select(label) {
      act(() => {
        tree.root.findByProps({ accessibilityLabel: label }).props.onPress();
      });
    }

    function openTab(label) {
      const tab = tree.root.findAllByProps({ accessibilityRole: 'tab' })
        .find((node) => node.findAllByType(NativeText)
          .some((text) => String(text.props.children).startsWith(label)));
      act(() => tab.props.onPress());
    }

    fill('First name *', 'Ada');
    fill('Last name *', 'Lovelace');
    fill('Mobile number *', '9876543210');
    fill('Email *', 'ada@example.com');
    select('Gender *');
    fill('Date of birth *', '1990-01-01');
    fill('Full address *', '123 Main Road');
    fill('City *', 'Jaipur');
    select('State *');
    fill('Pincode *', '302001');

    openTab('Professional');
    fill('Profession / occupation *', 'Engineer');
    select('Experience *');

    openTab('Business');
    fill('Company / business name *', 'Solar Works');
    select('Industry type *');
    fill('GST number *', '27AAPFU0939F1ZV');
    select('Business type *');
    fill('PAN number *', 'ABCDE1234F');

    openTab('Documents');
    fill('Aadhaar number *', '123456789012');
    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: '+ Upload Aadhaar card photo *' }).props.onPress();
    });

    openTab('Sites');
    fill('Site name *', 'Plant One');
    fill('Site address *', '120 Industrial Road');
    fill('Site city *', 'Jaipur');
    fill('Site PIN code *', '302001');
    select('Site type *');
    fill('Nearby landmark *', 'Near main gate');

    openTab('Expertise');
    let expertise = tree.root.findAllByType(NativeText)
      .find((text) => text.props.children === 'Solar Installation');
    while (expertise && typeof expertise.props.onPress !== 'function') expertise = expertise.parent;
    act(() => expertise.props.onPress());

    await act(async () => {
      await tree.root.findByProps({ accessibilityLabel: 'Save & Submit for Approval' }).props.onPress();
    });

    expect(mockUpdateCompany).toHaveBeenCalledWith('company-1', expect.any(Object));
    expect(mockListSites).not.toHaveBeenCalled();
    expect(mockCreateSite).not.toHaveBeenCalled();
    expect(mockUpdateSite).not.toHaveBeenCalled();
    expect(mockUpdateProfile).toHaveBeenCalledTimes(2);
    expect(mockUpdateProfile).toHaveBeenLastCalledWith(expect.objectContaining({
      submitProfile: true,
      profileDetails: expect.objectContaining({ firstName: 'Ada', siteName: 'Plant One' }),
    }));
    expect(mockRefreshAccount).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });
});
