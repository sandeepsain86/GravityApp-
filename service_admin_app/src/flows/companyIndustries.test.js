import { companyIndustryOptions, DEFAULT_COMPANY_INDUSTRIES } from '../utils/companyIndustries';

describe('company industry options', () => {
  it('provides a broad local industry list when the backend catalog is empty', () => {
    const options = companyIndustryOptions([]);
    const labels = options.map((option) => option.label);

    expect(labels).toEqual(expect.arrayContaining(DEFAULT_COMPANY_INDUSTRIES));
    expect(labels).toContain('Agriculture & Allied Activities');
    expect(labels).toContain('Healthcare & Hospitals');
    expect(labels).toContain('Telecommunications');
    expect(options[options.length - 1]).toEqual({ value: 'Other', label: 'Other' });
  });

  it('merges backend choices without dropping local industries or duplicate labels', () => {
    const options = companyIndustryOptions([
      { label: 'Automotive' },
      { label: 'healthcare' },
      { label: 'Renewable Energy & Clean Technology' },
    ]);
    const labels = options.map((option) => option.label);

    expect(labels).toContain('Automotive');
    expect(labels).toContain('Manufacturing');
    expect(labels.filter((label) => label.toLowerCase() === 'healthcare')).toHaveLength(1);
    expect(options[options.length - 1]).toEqual({ value: 'Other', label: 'Other' });
  });
});
