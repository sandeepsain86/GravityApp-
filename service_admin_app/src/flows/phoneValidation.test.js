import { normalizePhone } from '../utils/phone';
import { validateSecondaryPhone } from '../utils/validators';

describe('Indian mobile number normalization', () => {
  it('normalizes a valid 10-digit Indian mobile number', () => {
    expect(normalizePhone('9876543210')).toBe('+919876543210');
  });

  it('rejects a 10-digit number that cannot be an Indian mobile instead of treating it as a country code', () => {
    expect(() => normalizePhone('2134567890')).toThrow('Enter a valid 10-digit mobile number');
  });

  it('rejects short local numbers and invalid Indian numbers with an explicit country code', () => {
    expect(() => normalizePhone('987654321')).toThrow('Enter a valid 10-digit mobile number');
    expect(() => normalizePhone('+91 12345 67890')).toThrow('Enter a valid 10-digit mobile number');
  });

  it('normalizes valid zero-prefixed and country-code-prefixed Indian numbers', () => {
    expect(normalizePhone('09876543210')).toBe('+919876543210');
    expect(normalizePhone('91 98765 43210')).toBe('+919876543210');
  });

  it('accepts explicit international numbers but rejects unprefixed non-Indian lengths', () => {
    expect(normalizePhone('+1 415 555 2671')).toBe('+14155552671');
    expect(() => normalizePhone('14155552671')).toThrow('Enter a valid 10-digit mobile number');
  });

  it('rejects an alternate phone that matches the registered phone after normalization', () => {
    expect(validateSecondaryPhone('+91 98765 43210', '09876543210'))
      .toBe('Alternate mobile number must be different from your registered mobile number.');
    expect(validateSecondaryPhone('+91 98765 43210', '9876543211')).toBe('');
  });
});
