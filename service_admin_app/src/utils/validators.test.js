import {
  companyPayload, sitePayload, validateCompany, validateSite,
} from './validators';

const validSite = {
  siteName: 'Plant 1',
  fullAddress: 'Plot 12, MIDC Road',
  city: 'Pune',
  pincode: '411001',
  siteType: 'plant',
  latitude: '',
  longitude: '',
  landmark: 'Near main gate',
};

describe('company registration validation', () => {
  it('requires GSTIN and accepts cities outside the previous preset list', () => {
    const company = {
      companyName: 'Acme Steel',
      gst: '',
      industry: 'Manufacturing',
      city: 'Ahmedabad',
    };

    expect(validateCompany(company).gst).toBe('GSTIN is required.');
    expect(validateCompany({ ...company, gst: '27AAPFU0939F1ZV' })).toEqual({});
    expect(companyPayload({ ...company, gst: '27aapfu0939f1zv' })).toMatchObject({
      gst: '27AAPFU0939F1ZV',
      city: 'Ahmedabad',
    });
  });
});

describe('site registration validation and payload', () => {
  it('includes the site PIN and omits an empty landmark when GPS coordinates are present', () => {
    const values = {
      ...validSite,
      pincode: '411001',
      latitude: '18.52',
      longitude: '73.85',
      landmark: '',
    };

    expect(validateSite(values)).toEqual({});
    expect(sitePayload(values)).toMatchObject({
      pincode: '411001',
      latitude: 18.52,
      longitude: 73.85,
    });
    expect(sitePayload(values).landmark).toBeUndefined();
  });

  it('requires a nearby landmark when GPS coordinates are absent', () => {
    expect(validateSite({ ...validSite, landmark: '' }).landmark)
      .toBe('Add a nearby landmark or use GPS.');
  });

  it('requires both coordinate fields and validates their ranges', () => {
    const partialCoordinates = validateSite({
      ...validSite,
      landmark: '',
      latitude: '18.52',
      longitude: '',
    });
    expect(partialCoordinates.longitude).toBe('Enter longitude with latitude.');

    expect(validateSite({
      ...validSite,
      latitude: '91',
      longitude: '73.85',
    }).latitude).toBe('Latitude must be between -90 and 90.');
  });

  it('rejects an invalid PIN code', () => {
    expect(validateSite({ ...validSite, pincode: '4110' }).pincode)
      .toBe('Enter a 6-digit PIN code.');
  });
});
