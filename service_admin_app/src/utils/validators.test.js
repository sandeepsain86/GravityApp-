import { sitePayload, validateSite } from './validators';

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

  it('rejects an invalid PIN code', () => {
    expect(validateSite({ ...validSite, pincode: '4110' }).pincode)
      .toBe('Enter a 6-digit PIN code.');
  });
});
