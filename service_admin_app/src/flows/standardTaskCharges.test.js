import { formatCharge, standardTaskCharge } from './standardTaskCharges';

describe('standardTaskCharge', () => {
  it('returns null when no choice has been made yet', () => {
    expect(standardTaskCharge({ trail: [] })).toBeNull();
    expect(standardTaskCharge(null)).toBeNull();
  });

  it('maps an electrician wire-fix choice to its standard charge', () => {
    const draft = {
      trail: [
        { type: 'choice', stepTitle: 'Service type', optionName: 'Electrician' },
        { type: 'choice', stepTitle: 'Problem', optionName: 'Wire fix / rewiring' },
      ],
    };
    const result = standardTaskCharge(draft);
    expect(result.charge).toBe(499);
    expect(result.label).toContain('Wire fix');
  });

  it('maps a VFD service choice to the VFD charge', () => {
    const draft = {
      trail: [{ type: 'choice', optionName: 'VFD repair', optionSummary: 'Drive troubleshooting' }],
    };
    expect(standardTaskCharge(draft).charge).toBe(1199);
  });

  it('maps an emergency problem to the emergency visit charge', () => {
    const draft = {
      trail: [{ type: 'choice', optionName: 'Machine down — power failure' }],
    };
    expect(standardTaskCharge(draft).charge).toBe(899);
  });

  it('falls back to the general visit charge for unknown options', () => {
    const draft = { trail: [{ type: 'choice', optionName: 'Something unusual' }] };
    const result = standardTaskCharge(draft);
    expect(result.charge).toBe(499);
    expect(result.label).toBe('General service visit');
  });

  it('formats the charge in rupees', () => {
    expect(formatCharge(1499)).toBe('₹1,499');
    expect(formatCharge(0)).toBe('₹0');
    expect(formatCharge(undefined)).toBe('₹0');
  });

  it('prioritizes new panel work over the generic panel service matcher', () => {
    const result = standardTaskCharge({
      trail: [{ type: 'choice', optionName: 'New panel fabrication and installation' }],
    });
    expect(result).toEqual({ charge: 2499, label: 'Panel · New panel work' });
  });
});
