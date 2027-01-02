import React from 'react';
import { act, create } from 'react-test-renderer';
import { CompanyForm } from './CompanyForm';

jest.mock('../../flows/useCatalog', () => ({
  useCatalog: () => ({ groups: { industry: [] } }),
}));
jest.mock('../../theme/ThemeContext', () => ({
  useTheme: () => ({ colors: { success: '#008000' } }),
}));
jest.mock('../Banner', () => ({ Banner: () => null }));
jest.mock('../Button', () => ({ Button: () => null }));
jest.mock('../ui/Select', () => ({ Select: () => null }));
jest.mock('../TextField', () => ({
  TextField: ({ label, ...props }) => {
    const ReactRuntime = require('react');
    const { TextInput } = require('react-native');
    return ReactRuntime.createElement(TextInput, { ...props, accessibilityLabel: label });
  },
}));

describe('CompanyForm', () => {
  it('requires GSTIN and accepts a typed city instead of a preset city list', () => {
    let tree;
    act(() => {
      tree = create(<CompanyForm submitLabel="Continue" onSubmit={jest.fn()} />);
    });

    const gstin = tree.root.findByProps({ accessibilityLabel: 'GST number (required)' });
    expect(gstin.props.maxLength).toBe(15);

    const city = tree.root.findByProps({ accessibilityLabel: 'City' });
    expect(city.props.placeholder).toContain('Ahmedabad');
    expect(city.props.autoCapitalize).toBe('words');

    act(() => tree.unmount());
  });
});
