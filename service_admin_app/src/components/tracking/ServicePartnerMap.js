import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { config } from '../../config/env';
import { useTheme } from '../../theme/ThemeContext';
import { buildNearbyPartnersMapHtml } from '../../utils/googleMapsHtml';

export function ServicePartnerMap({ site, nearbyPartners = [], assigned }) {
  const { colors, radius, type } = useTheme();
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState('');
  const mapKey = config.googleMapsApiKey;
  const mapId = config.googleMapsMapId;
  const siteLat = site ? site.latitude : null;
  const siteLng = site ? site.longitude : null;
  const assignedLat = assigned && assigned.location ? assigned.location.latitude : null;
  const assignedLng = assigned && assigned.location ? assigned.location.longitude : null;
  const nearbySignature = (nearbyPartners || [])
    .map((point) => (point ? `${point.latitude},${point.longitude}` : ''))
    .join(';');
  const html = useMemo(
    () => buildNearbyPartnersMapHtml({ apiKey: mapKey, mapId, site, nearbyPartners, assigned }),
    // The parent re-renders every few seconds with fresh object references;
    // rebuild only when the actual values change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mapKey, mapId, siteLat, siteLng, nearbySignature, assignedLat, assignedLng],
  );
  if (!mapKey || !mapId) {
    return (
      <View style={[styles.message, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.card }]}>
        <Text style={[type.body, { color: colors.textSecondary }]}>
          Map unavailable. Set GOOGLE_MAPS_API_KEY and GOOGLE_MAPS_MAP_ID in service_admin_app/.env to enable Google Maps.
        </Text>
      </View>
    );
  }
  if (failed) {
    return (
      <View style={[styles.message, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.card }]}>
        <Text style={[type.body, { color: colors.textSecondary }]}>
          {message || 'Map tiles could not load. Check the network and Google Maps API key.'}
        </Text>
      </View>
    );
  }
  return (
    <View style={[styles.container, { borderRadius: radius.card, borderColor: colors.border }]}>
      <WebView
        source={{ html }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        onMessage={(event) => {
          const data = event && event.nativeEvent ? String(event.nativeEvent.data || '') : '';
          if (data && data !== 'READY') setMessage(data);
        }}
        onError={() => setFailed(true)}
        onHttpError={(event) => {
          if (event.nativeEvent.statusCode >= 400) setFailed(true);
        }}
        style={styles.map}
      />
      {message ? (
        <Text style={[type.small, styles.caption, { color: colors.danger || '#b91c1c', backgroundColor: colors.surface }]}>
          {message}
        </Text>
      ) : (
        <Text style={[type.small, styles.caption, { color: colors.textSecondary, backgroundColor: colors.surface }]}>
          Nearby locations are approximate. Precise live location is shared only after assignment.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { height: 245, overflow: 'hidden', borderWidth: 1 },
  map: { flex: 1 },
  caption: { paddingHorizontal: 10, paddingVertical: 6 },
  message: { padding: 14, borderWidth: 1 },
});
