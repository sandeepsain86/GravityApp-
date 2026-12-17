// Builds self-contained HTML pages that render Google Maps (Maps JavaScript API)
// inside a WebView. Two variants are supported:
//   - buildLiveTrackMapHtml: live partner tracking with route, ETA and auto-follow
//   - buildNearbyPartnersMapHtml: job site + nearby specialists + assigned partner
//
// The page loads the Google Maps JS loader with the key from GOOGLE_MAPS_API_KEY.
// Rendering errors (bad key, API not enabled, billing missing, referer blocked)
// are reported back to React Native through window.ReactNativeWebView.postMessage.

function validCoordinate(point) {
  if (!point) return null;
  const latitude = Number(point.latitude ?? point.lat);
  const longitude = Number(point.longitude ?? point.lng ?? point.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}

function safeJson(value) {
  return JSON.stringify(value).replace(/[<>&]/g, (character) => ({
    '<': '\\u003c',
    '>': '\\u003e',
    '&': '\\u0026',
  }[character]));
}

function safeKey(value) {
  return String(value || '').replace(/[^A-Za-z0-9_-]/g, '');
}

function googleMapsLoaderScript(apiKey, callbackName) {
  const key = safeKey(apiKey);
  return `https://maps.googleapis.com/maps/api/js?key=${key}&libraries=geometry,marker&loading=async&callback=${callbackName}`;
}

function bridgeScript() {
  // Error handlers must run before the Google loader is injected so SDK
  // configuration errors are captured instead of only hitting the console.
  return `
window.__mapsReport = function (message) {
  try {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(String(message));
    }
  } catch (error) { /* ignore bridge errors */ }
};
window.gm_authFailure = function () {
  window.__mapsReport('Google Maps API key was rejected. Check GOOGLE_MAPS_API_KEY, API restrictions and billing.');
};
window.addEventListener('error', function (event) {
  var text = (event && (event.message || (event.error && event.error.message))) || '';
  if (text && /google|maps|api key|billing|referer/i.test(text)) window.__mapsReport(text);
});
window.addEventListener('unhandledrejection', function (event) {
  var reason = event && event.reason;
  var text = (reason && (reason.message || String(reason))) || '';
  if (text && /google|maps|api key|billing|referer/i.test(text)) window.__mapsReport(text);
});`;
}

function baseStyles() {
  return `
html, body, #map { height: 100%; margin: 0; padding: 0; overflow: hidden; background: #e8eef5; }
#map { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
#fallback { display: none; position: absolute; inset: 0; z-index: 10; align-items: center; justify-content: center; text-align: center; padding: 20px; color: #334155; font: 13px/1.45 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #e8eef5; }
#fallback.show { display: flex; }
#fallback button { display: none; }
.pin-label { white-space: nowrap; padding: 2px 7px; border-radius: 999px; font: 700 11px/1.3 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #ffffff; color: #0f172a; border: 1px solid #cbd5e1; box-shadow: 0 1px 4px rgba(15, 23, 42, 0.25); }
.pin-dot { width: 16px; height: 16px; border-radius: 50%; border: 3px solid #ffffff; box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.25), 0 1px 6px rgba(15, 23, 42, 0.45); }
.pin-dot.site { background: #2563eb; }
.pin-dot.nearby { background: #f97316; width: 12px; height: 12px; }
.pin-dot.partner { background: #16a34a; }
.pin-dot.partner.live { box-shadow: 0 0 0 6px rgba(22, 163, 74, 0.28), 0 1px 6px rgba(15, 23, 42, 0.45); }
.pin-dot.partner.stale { background: #64748b; box-shadow: 0 0 0 4px rgba(100, 116, 139, 0.25), 0 1px 6px rgba(15, 23, 42, 0.45); }
.pin-vehicle { width: 30px; height: 30px; border-radius: 50%; border: 3px solid #ffffff; background: #16a34a; box-shadow: 0 0 0 7px rgba(22, 163, 74, 0.22), 0 2px 8px rgba(15, 23, 42, 0.45); display: flex; align-items: center; justify-content: center; }
.pin-vehicle.stale { background: #64748b; box-shadow: 0 0 0 5px rgba(100, 116, 139, 0.22), 0 2px 8px rgba(15, 23, 42, 0.45); }
.pin-vehicle svg { width: 14px; height: 14px; display: block; }
.follow-toggle { position: absolute; z-index: 5; right: 12px; bottom: 12px; padding: 7px 12px; border: 1px solid #cbd5e1; border-radius: 999px; background: #ffffff; color: #0f172a; font: 700 11px/1.2 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.22); }
.follow-toggle[data-on="true"] { background: #16a34a; border-color: #16a34a; color: #ffffff; }`;
}

function fallbackElement(message) {
  return `<div id="fallback"><div><div id="fallbackText">${message || 'Loading map…'}</div></div></div>`;
}

/**
 * Live tracking map HTML (partner marker + route to the job site).
 *
 * @param {object} options
 * @param {string} options.apiKey Google Maps API key
 * @param {string} options.mapId Google Maps JavaScript map ID (required for Advanced Markers)
 * @param {{latitude:number,longitude:number}|null} [options.origin] partner position
 * @param {{latitude:number,longitude:number}|null} [options.destination] job site
 * @param {{latitude:number,longitude:number}|null} [options.fallbackCenter] center when only the site is known
 * @param {string} [options.label] job site label
 * @param {boolean} [options.stale] partner coordinates are stale
 * @param {boolean} [options.askRoutes] true when a real driving route should be requested (Directions API)
 */
export function buildLiveTrackMapHtml({
  apiKey,
  mapId,
  origin,
  destination,
  fallbackCenter,
  label = '',
  stale = false,
  askRoutes = false,
}) {
  const partner = validCoordinate(origin);
  const site = validCoordinate(destination) || validCoordinate(fallbackCenter);
  const data = {
    partner,
    site,
    label: String(label || ''),
    stale: Boolean(stale),
    askRoutes: Boolean(askRoutes),
    hasKey: Boolean(safeKey(apiKey)),
    mapId: safeKey(mapId),
  };

  const script = data.hasKey
    ? `<script>${bridgeScript()}</script>
<script>${liveMapInitScript(data)}</script>
<script async src="${googleMapsLoaderScript(apiKey, 'initLiveMap')}"></script>`
    : `<script>${liveMapInitScript(data)}</script>`;

  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>${baseStyles()}</style>
</head><body>
<div id="map"></div>
${fallbackElement('Loading live map…')}
<script>window.__LIVE_TRACK__=${safeJson(data)};${data.hasKey ? '' : "window.__mapsReport && window.__mapsReport('MISSING_KEY');"}</script>
${script}
</body></html>`;
}

function liveMapInitScript(data) {
  return `
(function () {
  var data = window.__LIVE_TRACK__ || ${safeJson(data)};
  var fallback = document.getElementById('fallback');
  var fallbackText = document.getElementById('fallbackText');
  function showFallback(message) {
    if (fallbackText && message) fallbackText.textContent = message;
    if (fallback) fallback.className = 'show';
    if (window.__mapsReport) window.__mapsReport(message);
  }
  window.initLiveMap = function () { try { start(); } catch (error) { showFallback('Google Maps could not start. Check GOOGLE_MAPS_API_KEY and that the Maps JavaScript API is enabled.'); } };
  function start() {
    if (!data.hasKey) {
      if (fallback) fallback.className = 'show';
      return;
    }
    if (!data.mapId) {
      showFallback('Google Maps needs GOOGLE_MAPS_MAP_ID for the live markers.');
      return;
    }
    if (!data.partner && !data.site) {
      showFallback('Location is not available for live tracking.');
      return;
    }
    if (!window.google || !window.google.maps) {
      showFallback('Google Maps could not load. Check the internet connection and GOOGLE_MAPS_API_KEY.');
      return;
    }
    var map = new google.maps.Map(document.getElementById('map'), {
      center: data.site || data.partner,
      zoom: 15,
      disableDefaultUI: true,
      zoomControl: true,
      gestureHandling: 'greedy',
      clickableIcons: false,
      mapId: data.mapId,
    });
    var bounds = new google.maps.LatLngBounds();
    var siteMarker = null;
    var partnerMarker = null;
    var routeLine = null;
    var follow = true;

    if (data.site) {
      var sitePin = document.createElement('div');
      sitePin.className = 'pin-dot site';
      siteMarker = new google.maps.marker.AdvancedMarkerElement({
        map: map,
        position: data.site,
        title: data.label || 'Job location',
        content: sitePin,
        zIndex: 2,
      });
      if (data.label) {
        var label = document.createElement('div');
        label.className = 'pin-label';
        label.textContent = data.label;
        new google.maps.marker.AdvancedMarkerElement({
          map: map,
          position: data.site,
          content: label,
          zIndex: 1,
        });
      }
      bounds.extend(data.site);
    }
    function createPartnerMarker(position) {
      var pin = document.createElement('div');
      pin.className = 'pin-vehicle' + (data.stale ? ' stale' : '');
      pin.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17h14v-5l-2-4H7l-2 4z"/><circle cx="8" cy="18" r="1.7"/><circle cx="16" cy="18" r="1.7"/></svg>';
      partnerMarker = new google.maps.marker.AdvancedMarkerElement({
        map: map,
        position: position,
        title: 'Partner live location',
        content: pin,
        zIndex: 3,
      });
      return partnerMarker;
    }
    if (data.partner) {
      createPartnerMarker(data.partner);
      bounds.extend(data.partner);
    }
    function ensureRouteLine() {
      if (routeLine || !siteMarker || !partnerMarker || !data.site) return routeLine;
      routeLine = new google.maps.Polyline({
        path: [data.partner, data.site],
        geodesic: true,
        strokeColor: '#16a34a',
        strokeOpacity: 0.9,
        strokeWeight: 4,
        map: map,
      });
      return routeLine;
    }
    if (siteMarker && partnerMarker) {
      ensureRouteLine();
      if (data.askRoutes && google.maps.DirectionsService) {
        try {
          new google.maps.DirectionsService().route({
            origin: data.partner,
            destination: data.site,
            travelMode: google.maps.TravelMode.DRIVING,
          }, function (result, status) {
            if (status === 'OK' && result && result.routes && result.routes[0]) {
              var path = (result.routes[0].overview_path || []).map(function (point) {
                return { lat: point.lat(), lng: point.lng() };
              });
              if (path.length > 1) {
                routeLine.setPath(path);
                map.fitBounds(bounds, 40);
              }
            }
          });
        } catch (routeError) { /* route is optional, straight line is the fallback */ }
      }
    }
    if (bounds.isEmpty()) {
      map.setCenter(data.partner || data.site);
    } else if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
      map.setCenter(bounds.getCenter());
      map.setZoom(15);
    } else {
      map.fitBounds(bounds, 40);
    }

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'follow-toggle';
    toggle.setAttribute('data-on', 'true');
    toggle.textContent = 'Live follow on';
    toggle.style.display = partnerMarker ? 'block' : 'none';
    document.body.appendChild(toggle);
    toggle.addEventListener('click', function (event) {
      event.stopPropagation();
      follow = !follow;
      toggle.setAttribute('data-on', follow ? 'true' : 'false');
      toggle.textContent = follow ? 'Live follow on' : 'Live follow off';
      if (follow) {
        if (partnerMarker && data.partner) map.panTo(partnerMarker.position);
        else if (bounds && !bounds.isEmpty()) map.fitBounds(bounds, 40);
      }
    });
    map.addListener('dragstart', function () {
      if (!follow) return;
      follow = false;
      toggle.setAttribute('data-on', 'false');
      toggle.textContent = 'Live follow off';
    });
    window.__gmUpdate = function (message) {
      try {
        var payload = JSON.parse(message);
        if (!payload || payload.type !== 'partner' || !payload.position) return;
        var next = payload.position;
        if (typeof next.latitude !== 'number' || typeof next.longitude !== 'number') return;
        var latLng = { lat: next.latitude, lng: next.longitude };
        if (!partnerMarker) {
          createPartnerMarker(latLng);
          ensureRouteLine();
          toggle.style.display = 'block';
        } else {
          partnerMarker.position = latLng;
        }
        data.partner = next;
        if (routeLine && data.site) routeLine.setPath([next, data.site]);
        if (follow) map.panTo(latLng);
      } catch (error) { /* ignore malformed bridge messages */ }
    };
    window.addEventListener('message', function (event) {
      window.__gmUpdate(event && event.data);
    });
    document.addEventListener('message', function (event) {
      window.__gmUpdate(event && event.data);
    });
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage('READY');
    }
  }
  if (data.hasKey) window.initLiveMap();
})();`;
}

/**
 * Nearby partners map HTML (job site, nearby partners and assigned partner).
 */
export function buildNearbyPartnersMapHtml({ apiKey, mapId, site, nearbyPartners = [], assigned }) {
  const data = {
    site: validCoordinate(site),
    nearbyPartners: (nearbyPartners || []).map(validCoordinate).filter(Boolean),
    assigned: assigned && validCoordinate(assigned.location) ? validCoordinate(assigned.location) : null,
    hasKey: Boolean(safeKey(apiKey)),
    mapId: safeKey(mapId),
  };
  const script = data.hasKey
    ? `<script>${bridgeScript()}</script>
<script>${nearbyMapInitScript(data)}</script>
<script async src="${googleMapsLoaderScript(apiKey, 'initNearbyMap')}"></script>`
    : `<script>${nearbyMapInitScript(data)}</script>`;
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>${baseStyles()}</style>
</head><body>
<div id="map"></div>
${fallbackElement('Loading map…')}
<script>window.__NEARBY_MAP__=${safeJson(data)};${data.hasKey ? '' : "window.__mapsReport && window.__mapsReport('MISSING_KEY');"}</script>
${script}
</body></html>`;
}

function nearbyMapInitScript(data) {
  return `
(function () {
  var data = window.__NEARBY_MAP__ || ${safeJson(data)};
  var fallback = document.getElementById('fallback');
  var fallbackText = document.getElementById('fallbackText');
  window.initNearbyMap = function () { try { start(); } catch (error) {
    if (fallbackText) fallbackText.textContent = 'Google Maps could not start. Check GOOGLE_MAPS_API_KEY and that the Maps JavaScript API is enabled.';
    if (fallback) fallback.className = 'show';
    if (window.__mapsReport) window.__mapsReport(error && error.message ? error.message : 'Google Maps could not start.');
  } };
  function start() {
    if (!data.hasKey) {
      if (fallback) fallback.className = 'show';
      return;
    }
    if (!data.mapId) {
      if (fallbackText) fallbackText.textContent = 'Google Maps needs GOOGLE_MAPS_MAP_ID for the live markers.';
      if (fallback) fallback.className = 'show';
      if (window.__mapsReport) window.__mapsReport('MISSING_MAP_ID');
      return;
    }
    if (!window.google || !window.google.maps) {
      if (fallbackText) fallbackText.textContent = 'Google Maps could not load. Check the internet connection and GOOGLE_MAPS_API_KEY.';
      if (fallback) fallback.className = 'show';
      if (window.__mapsReport) window.__mapsReport('Google Maps could not load.');
      return;
    }
    var center = data.site || data.assigned || data.nearbyPartners[0] || { latitude: 0, longitude: 0 };
    var map = new google.maps.Map(document.getElementById('map'), {
      center: center,
      zoom: 12,
      disableDefaultUI: true,
      zoomControl: true,
      gestureHandling: 'greedy',
      clickableIcons: false,
      mapId: data.mapId,
    });
    var bounds = new google.maps.LatLngBounds();
    function pin(point, kind, title) {
      var dot = document.createElement('div');
      dot.className = 'pin-dot ' + kind;
      new google.maps.marker.AdvancedMarkerElement({
        map: map,
        position: point,
        title: title,
        content: dot,
      });
      bounds.extend(point);
    }
    if (data.site) pin(data.site, 'site', 'Job site');
    data.nearbyPartners.forEach(function (point) { pin(point, 'nearby', 'Nearby specialist'); });
    if (data.assigned) {
      pin(data.assigned, 'partner', 'Assigned specialist');
      if (data.site) {
        new google.maps.Polyline({
          map: map,
          path: [data.assigned, data.site],
          geodesic: true,
          strokeColor: '#16a34a',
          strokeOpacity: 0.9,
          strokeWeight: 3,
        });
      }
    }
    if (!bounds.isEmpty()) map.fitBounds(bounds, 40);
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage('READY');
    }
  }
  if (data.hasKey) window.initNearbyMap();
})();`;
}
