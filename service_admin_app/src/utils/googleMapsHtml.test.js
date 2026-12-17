import { buildLiveTrackMapHtml, buildNearbyPartnersMapHtml } from './googleMapsHtml';

describe('googleMapsHtml', () => {
  const origin = { latitude: 26.9124, longitude: 75.7873 };
  const destination = { latitude: 26.9239, longitude: 75.8267 };

  it('loads the Google Maps JavaScript API with the configured key for live tracking', () => {
    const html = buildLiveTrackMapHtml({
      apiKey: 'TEST_KEY_123',
      mapId: 'TEST_MAP_ID',
      origin,
      destination,
      label: 'Plant 1',
      askRoutes: true,
    });

    expect(html).toContain('https://maps.googleapis.com/maps/api/js?key=TEST_KEY_123');
    expect(html).toContain('libraries=geometry,marker');
    expect(html).toContain('loading=async');
    expect(html).toContain('callback=initLiveMap');
    expect(html).toContain('new google.maps.Map(');
    expect(html).toContain('new google.maps.marker.AdvancedMarkerElement(');
    expect(html).toContain('mapId: data.mapId');
    expect(html).toContain('new google.maps.Polyline(');
    expect(html).toContain('new google.maps.DirectionsService()');
    expect(html).toContain('__gmUpdate');
    expect(html).toContain('Plant 1');
    expect(html).not.toContain('maplibre');
    expect(html).not.toContain('maptiler');
  });

  it('does not request directions when only the job site is known', () => {
    const html = buildLiveTrackMapHtml({
      apiKey: 'TEST_KEY_123',
      mapId: 'TEST_MAP_ID',
      origin: null,
      destination,
      askRoutes: false,
    });

    expect(html).toContain('"partner":null');
    expect(html).toContain('"askRoutes":false');
    expect(html).toContain('window.__gmUpdate = function');
    expect(html).toContain("window.addEventListener('message'");
  });

  it('sanitizes the key and shows a clear fallback when no key is configured', () => {
    const html = buildLiveTrackMapHtml({
      apiKey: '<script>alert(1)</script>',
      mapId: 'TEST_MAP_ID',
      origin,
      destination,
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('"hasKey":true');

    const noKey = buildLiveTrackMapHtml({ apiKey: '', mapId: 'TEST_MAP_ID', origin, destination });
    expect(noKey).toContain('"hasKey":false');
    expect(noKey).not.toContain('maps.googleapis.com');
    expect(noKey).toContain('MISSING_KEY');
  });

  it('reports Google Maps auth failures to React Native', () => {
    const html = buildLiveTrackMapHtml({ apiKey: 'TEST_KEY_123', mapId: 'TEST_MAP_ID', origin, destination });
    expect(html).toContain('window.gm_authFailure');
    expect(html).toContain('ReactNativeWebView.postMessage');
  });

  it('builds the nearby partners map on Google Maps', () => {
    const html = buildNearbyPartnersMapHtml({
      apiKey: 'TEST_KEY_123',
      mapId: 'TEST_MAP_ID',
      site: destination,
      nearbyPartners: [origin],
      assigned: { location: { ...origin, latitude: 26.9, longitude: 75.8 } },
    });

    expect(html).toContain('https://maps.googleapis.com/maps/api/js?key=TEST_KEY_123');
    expect(html).toContain('callback=initNearbyMap');
    expect(html).toContain('"site":{"latitude":26.9239,"longitude":75.8267}');
    expect(html).toContain('"nearbyPartners":[{"latitude":26.9124,"longitude":75.7873}]');
    expect(html).toContain('"assigned":{"latitude":26.9,"longitude":75.8}');
    expect(html).not.toContain('maplibre');
    expect(html).not.toContain('maptiler');
  });

  it('ignores invalid coordinates instead of sending them to Google Maps', () => {
    const html = buildLiveTrackMapHtml({
      apiKey: 'TEST_KEY_123',
      mapId: 'TEST_MAP_ID',
      origin: { latitude: 999, longitude: 75.8 },
      destination: { latitude: 'not-a-number', longitude: 75.8 },
    });
    expect(html).toContain('"partner":null');
    expect(html).toContain('"site":null');
  });
});
