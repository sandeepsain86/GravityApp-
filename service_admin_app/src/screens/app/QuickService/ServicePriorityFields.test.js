import React, { useState } from 'react';
import renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { ServicePriorityFields } from './ServicePriorityFields';

jest.mock('../../../api/resources', () => ({
  customerApi: {
    serviceAvailability: jest.fn(async () => ({ slots: [] })),
  },
}));

jest.mock('../../../components/DatePickerField', () => ({
  DatePickerField: ({ label }) => {
    const { Text: NativeText } = require('react-native');
    return <NativeText>{label}</NativeText>;
  },
}));

jest.mock('../../../theme/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      border: '#ccc',
      danger: '#c00',
      dangerSurface: '#fee',
      primary: '#06c',
      primaryLight: '#def',
      surface: '#fff',
      text: '#111',
    },
    radius: { md: 8, pill: 20 },
    type: { heading: {}, label: {}, muted: {}, small: {} },
  }),
}));

function PriorityHarness() {
  const [priorityLevel, setPriorityLevel] = useState('');
  const [priorityOffer, setPriorityOffer] = useState(0);
  const [requestedWithinHours, setRequestedWithinHours] = useState(null);
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('');
  return (
    <ServicePriorityFields
      priorityLevel={priorityLevel}
      priorityOffer={priorityOffer}
      requestedWithinHours={requestedWithinHours}
      preferredDate={preferredDate}
      preferredTime={preferredTime}
      onPriorityChange={(value) => {
        setPriorityLevel(value);
        setPriorityOffer(value === 'standard' ? 0 : value === 'critical' ? 200 : 150);
        setRequestedWithinHours(value === 'urgent' ? 2 : null);
      }}
      onPriorityOfferChange={setPriorityOffer}
      onRequestedWithinHoursChange={setRequestedWithinHours}
      onPreferredDateChange={setPreferredDate}
      onPreferredTimeChange={setPreferredTime}
    />
  );
}

describe('ServicePriorityFields', () => {
  it('requires an explicit choice and shows only the fields for that priority', () => {
    let tree;
    act(() => {
      tree = renderer.create(<PriorityHarness />);
    });
    const press = (label) => {
      const target = tree.root.find((node) => node.props.accessibilityLabel === label);
      act(() => target.props.onPress());
    };
    const labels = () => tree.root.findAllByType(Text)
      .map((node) => node.props.children)
      .filter((child) => typeof child === 'string');

    expect(labels()).toContain('Critical');
    expect(labels()).toContain('Urgent');
    expect(labels()).toContain('Standard');
    expect(labels()).not.toContain('Preferred date');
    expect(labels()).not.toContain('Within 2h');

    press('Critical');
    expect(labels()).not.toContain('Extra charge');
    expect(labels()).not.toContain('Preferred date');
    expect(() => tree.root.find((node) => node.props.accessibilityLabel === 'Priority extra charge ₹200')).toThrow();

    press('Urgent');
    expect(tree.root.find((node) => node.props.accessibilityLabel === 'Within 2 hours')).toBeTruthy();
    expect(tree.root.find((node) => node.props.accessibilityLabel === 'Within 5 hours')).toBeTruthy();
    expect(() => tree.root.find((node) => node.props.accessibilityLabel === 'Priority extra charge ₹150')).toThrow();
    expect(labels()).not.toContain('Preferred date');

    press('Standard');
    expect(labels()).toContain('Preferred date');
    expect(tree.root.find((node) => node.props.accessibilityLabel === 'Preferred time')).toBeTruthy();
    expect(labels()).not.toContain('Extra charge');
    expect(() => tree.root.find((node) => node.props.accessibilityLabel === 'Within 2 hours')).toThrow();
    act(() => tree.unmount());
  });
});
