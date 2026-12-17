import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { EmergencyScreen } from './EmergencyScreen';

const mockNavigation = { goBack: jest.fn(), getParent: jest.fn(), navigate: jest.fn() };

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
  useFocusEffect: () => {},
}));

jest.mock('../../../api/resources', () => ({ customerApi: {} }));
jest.mock('../../../constants/supportContact', () => ({
  dialPhone: jest.fn(),
  supportPhoneFromEnv: () => '0000000000',
}));
jest.mock('../../../components/AppBar', () => ({ AppBar: () => null }));
jest.mock('../../../components/Banner', () => ({ Banner: () => null }));
jest.mock('../../../components/Button', () => {
  const ReactNative = require('react-native');
  return {
    Button: ({ title, onPress }) => (
      <ReactNative.Pressable accessibilityRole="button" onPress={onPress}>
        <ReactNative.Text>{title}</ReactNative.Text>
      </ReactNative.Pressable>
    ),
  };
});
jest.mock('../../../components/DatePickerField', () => ({
  DatePickerField: ({ label }) => {
    const { Text: NativeText } = require('react-native');
    return <NativeText>{label}</NativeText>;
  },
}));
jest.mock('../../../components/Glyph', () => ({ Glyph: () => null }));
jest.mock('../../../components/PriorityOfferSlider', () => ({
  PriorityOfferSlider: ({ priority }) => {
    const { Text: NativeText } = require('react-native');
    return <NativeText>{`Charge options for ${priority}`}</NativeText>;
  },
}));
jest.mock('../../../components/Screen', () => ({
  Screen: ({ children }) => {
    const { View } = require('react-native');
    return <View>{children}</View>;
  },
}));
jest.mock('../../../components/TextField', () => ({
  TextField: ({ label }) => {
    const { Text: NativeText } = require('react-native');
    return <NativeText>{label}</NativeText>;
  },
}));
jest.mock('../../../components/ui/Select', () => ({
  Select: ({ label }) => {
    const { Text: NativeText } = require('react-native');
    return <NativeText>{label}</NativeText>;
  },
}));
jest.mock('../../../components/ui/Card', () => ({
  Card: ({ children }) => {
    const { View } = require('react-native');
    return <View>{children}</View>;
  },
}));
jest.mock('../../../components/ui/PhotoPreviewGrid', () => ({ PhotoPreviewGrid: () => null }));
jest.mock('../../../components/forms/FormNavigation', () => ({
  useFormNavigationField: () => ({ advance: jest.fn() }),
}));
jest.mock('../../../flows/useCatalog', () => ({
  useCatalog: () => ({
    groups: {
      emergency_problem: [{ code: 'other', label: 'Other', meta: { custom: true } }],
    },
    loading: false,
    error: '',
  }),
}));
jest.mock('../../../flows/useCompanySites', () => ({
  useCompanySites: () => ({
    sites: [{ id: 'site-1', siteName: 'Plant 1', isPrimary: true, latitude: 26.9, longitude: 75.8 }],
    reload: jest.fn(),
  }),
}));
jest.mock('../../../theme/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      background: '#fff',
      border: '#ccc',
      borderStrong: '#999',
      danger: '#c00',
      dangerSolid: '#900',
      dangerSurface: '#fee',
      muted: '#666',
      onAccent: '#fff',
      onDanger: '#fff',
      primary: '#06c',
      primaryLight: '#def',
      success: '#080',
      successSurface: '#efe',
      surface: '#fff',
      text: '#111',
    },
    radius: { button: 8, card: 8, chip: 8, md: 8, sm: 8 },
    type: { body: {}, heading: {}, label: {}, small: {} },
  }),
}));
jest.mock('../../../utils/pickAttachments', () => ({ pickAttachmentPhotos: jest.fn() }));

describe('EmergencyScreen priority flow', () => {
  it('starts without an implicit priority and reveals the matching inputs on selection', () => {
    let tree;
    act(() => {
      tree = renderer.create(<EmergencyScreen />);
    });
    const press = (label) => {
      const target = tree.root.find((node) => node.props.accessibilityLabel === label);
      act(() => target.props.onPress());
    };
    const labels = () => tree.root.findAllByType(Text)
      .map((node) => node.props.children)
      .filter((child) => typeof child === 'string');

    expect(labels()).toContain('Service priority');
    expect(labels()).not.toContain('Production downtime = direct loss');
    expect(labels()).toContain('Critical');
    expect(labels()).toContain('Urgent');
    expect(labels()).toContain('Standard');
    expect(labels()).not.toContain('Charge options for critical');
    expect(labels()).not.toContain('Preferred date');

    press('Critical');
    expect(labels()).toContain('Charge options for critical');
    expect(labels()).not.toContain('Preferred date');

    press('Urgent');
    expect(tree.root.find((node) => node.props.accessibilityLabel === 'Within 2 hours')).toBeTruthy();
    expect(tree.root.find((node) => node.props.accessibilityLabel === 'Within 5 hours')).toBeTruthy();
    expect(labels()).toContain('Charge options for urgent');
    expect(labels()).not.toContain('Preferred date');

    press('Standard');
    expect(labels()).toContain('Preferred date');
    expect(tree.root.find((node) => node.props.accessibilityLabel === 'Preferred time')).toBeTruthy();
    expect(labels()).not.toContain('Charge options for urgent');
    expect(() => tree.root.find((node) => node.props.accessibilityLabel === 'Within 2 hours')).toThrow();
    act(() => tree.unmount());
  });
});
