import { describe, expect, it } from '@jest/globals';
import { getContactNameError, sanitizeNameInput, splitPersonName } from '../nameInput';

describe('partner name helpers', () => {
  it('strips digits from person names', () => {
    expect(sanitizeNameInput('Ramesh 98765')).toBe('Ramesh ');
  });

  it('requires an emergency contact name that is not the partner name', () => {
    expect(getContactNameError('Asha Partner', 'Asha Partner')).toBe(
      'Emergency contact name must be different from your profile name.',
    );
    expect(getContactNameError('Ravi Kumar', 'Asha Partner')).toBeUndefined();
  });

  it('splits an existing full name without losing multi-part middle names', () => {
    expect(splitPersonName('Asha Devi Sharma')).toEqual({
      firstName: 'Asha',
      middleName: 'Devi',
      lastName: 'Sharma',
    });
    expect(splitPersonName('Asha')).toEqual({
      firstName: 'Asha',
      middleName: '',
      lastName: '',
    });
  });
});
