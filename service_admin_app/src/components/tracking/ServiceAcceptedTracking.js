import { useEffect, useRef } from 'react';
import {
  Animated, Pressable, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { Glyph } from '../Glyph';
import { ServicePartnerMap } from './ServicePartnerMap';

function initials(name) {
  return String(name || 'Service partner')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

function money(value) {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
    : '';
}

function ProgressStep({ title, detail, state, last }) {
  const { colors, type } = useTheme();
  const complete = state === 'complete';
  const active = state === 'active';
  return (
    <View style={styles.progressStep}>
      <View style={styles.rail}>
        <View style={[
          styles.progressDot,
          {
            backgroundColor: complete ? colors.success : active ? colors.primary : colors.surface,
            borderColor: complete ? colors.success : active ? colors.primary : colors.borderStrong,
          },
        ]}
        >
          {complete ? <Glyph name="check" color="#FFFFFF" size={12} /> : null}
        </View>
        {!last ? <View style={[styles.progressLine, { backgroundColor: complete ? colors.success : colors.border }]} /> : null}
      </View>
      <View style={[styles.progressCopy, { opacity: state === 'pending' ? 0.62 : 1 }]}>
        <Text style={[type.heading, { color: active ? colors.primary : colors.text }]}>{title}</Text>
        {detail ? <Text style={type.small}>{detail}</Text> : null}
      </View>
      <View style={[styles.stepState, { backgroundColor: complete ? colors.successSurface : active ? colors.primaryLight : colors.surfaceMuted }]}>
        <Text style={[type.small, styles.stepStateText, { color: complete ? colors.success : active ? colors.primary : colors.textTertiary }]}>
          {complete ? 'DONE' : active ? 'NOW' : 'NEXT'}
        </Text>
      </View>
    </View>
  );
}

export function ServiceAcceptedTracking({
  request,
  mapData,
  messagesOpen,
  canMessage,
  onToggleMessages,
}) {
  const { colors, radius, type, reduceMotion } = useTheme();
  const { width } = useWindowDimensions();
  const entrance = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const compact = width < 380;
  const assigned = mapData?.assigned;
  const live = Boolean(assigned?.available && assigned?.location);
  const category = request.categoryName || 'Service specialist';
  const serviceBase = request.serviceCharge == null ? null : Number(request.serviceCharge);
  const prioritySurcharge = Number(request.prioritySurcharge || 0);
  const trip = request.tripEstimate;
  const started = request.status === 'in_progress'
    || ['checked_in', 'diagnosed', 'parts_used', 'photos_done'].includes(request.marketplaceJobStage);
  const complete = request.status === 'completed';

  useEffect(() => {
    if (reduceMotion) {
      entrance.setValue(1);
      return undefined;
    }
    entrance.setValue(0);
    const animation = Animated.spring(entrance, {
      toValue: 1,
      useNativeDriver: true,
      friction: 8,
      tension: 55,
    });
    animation.start();
    return () => animation.stop();
  }, [entrance, reduceMotion]);

  const transform = reduceMotion
    ? undefined
    : [{
      translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }),
    }];

  return (
    <Animated.View style={[styles.stack, { opacity: entrance, transform }]}>
      <View style={[
        styles.confirmation,
        {
          backgroundColor: colors.successSurface,
          borderColor: colors.success,
          borderRadius: radius.card,
        },
      ]}
      >
        <View style={[styles.confirmIcon, { backgroundColor: colors.success }]}>
          <Glyph name="check" color="#FFFFFF" size={20} />
        </View>
        <View style={styles.confirmCopy}>
          <Text style={[type.section, styles.confirmTitle, { color: colors.text }]}>Partner accepted</Text>
          <Text style={[type.small, { color: colors.textSecondary }]}>
            Your service request is confirmed
          </Text>
        </View>
        <View style={[styles.requestPill, { backgroundColor: colors.surface }]}>
          <Text style={[type.small, { color: colors.textTertiary }]}>REQUEST</Text>
          <Text style={[type.heading, styles.requestCode, { color: colors.text }]} numberOfLines={1}>
            {request.requestNumber}
          </Text>
        </View>
      </View>

      <View style={[
        styles.partnerCard,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.card },
      ]}
      >
        <View style={[styles.avatar, { backgroundColor: colors.primaryLight, borderRadius: radius.md }]}>
          <Text style={[styles.avatarText, { color: colors.primary }]}>{initials(request.assignedEngineerName)}</Text>
          <View style={[styles.avatarCheck, { backgroundColor: colors.success, borderColor: colors.surface }]}>
            <Glyph name="check" color="#FFFFFF" size={10} />
          </View>
        </View>
        <View style={styles.partnerInfo}>
          <Text style={[type.small, { color: colors.textTertiary }]}>YOUR SERVICE PARTNER</Text>
          <Text style={[type.section, styles.partnerName, { color: colors.text }]} numberOfLines={1}>
            {request.assignedEngineerName || 'Assigned specialist'}
          </Text>
          <Text style={[type.body, { color: colors.textSecondary }]} numberOfLines={1}>{category}</Text>
          <View style={[styles.assignedLabel, { backgroundColor: colors.successSurface }]}>
            <View style={[styles.statusDot, { backgroundColor: colors.success }]} />
            <Text style={[type.small, styles.assignedText, { color: colors.success }]}>Assigned to your request</Text>
          </View>
        </View>
        {canMessage ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={messagesOpen ? 'Hide partner chat' : 'Chat with partner'}
            accessibilityState={{ expanded: messagesOpen }}
            onPress={onToggleMessages}
            style={({ pressed }) => [
              styles.chatButton,
              { backgroundColor: colors.primary, borderRadius: radius.md },
              compact && styles.chatButtonCompact,
              pressed && styles.pressed,
            ]}
          >
            <Glyph name="chat" color="#FFFFFF" size={17} />
            {!compact ? <Text style={styles.chatText}>{messagesOpen ? 'Close chat' : 'Chat now'}</Text> : null}
          </Pressable>
        ) : null}
      </View>

      <View style={[
        styles.sectionCard,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.card },
      ]}
      >
        <View style={styles.sectionHeading}>
          <View style={[styles.headingIcon, { backgroundColor: colors.primaryLight }]}>
            <Glyph name="pin" color={colors.primary} size={17} />
          </View>
          <View style={styles.headingCopy}>
            <Text style={[type.section, styles.sectionTitle, { color: colors.text }]}>Live partner tracking</Text>
            <Text style={type.small} numberOfLines={1}>{request.siteName || 'Your service location'}</Text>
          </View>
          <View style={[
            styles.livePill,
            { backgroundColor: live && !assigned.stale ? colors.successSurface : colors.surfaceMuted },
          ]}
          >
            <View style={[styles.statusDot, {
              backgroundColor: live && !assigned.stale ? colors.success : colors.textTertiary,
            }]}
            />
            <Text style={[type.small, styles.liveText, {
              color: live && !assigned.stale ? colors.success : colors.textSecondary,
            }]}
            >
              {live ? (assigned.stale ? 'LAST LOCATION' : 'LIVE') : 'LOCATION PENDING'}
            </Text>
          </View>
        </View>
        <ServicePartnerMap
          site={mapData?.site || { latitude: request.siteLatitude, longitude: request.siteLongitude }}
          nearbyPartners={[]}
          assigned={assigned || null}
        />
        {request.siteAddress ? (
          <View style={[styles.siteRow, { backgroundColor: colors.surfaceMuted, borderRadius: radius.md }]}>
            <Glyph name="plant" color={colors.textSecondary} size={17} />
            <Text style={[type.small, styles.siteText, { color: colors.textSecondary }]} numberOfLines={2}>
              {[request.siteAddress, request.siteCity].filter(Boolean).join(', ')}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={[
        styles.sectionCard,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.card },
      ]}
      >
        <View style={styles.sectionHeading}>
          <View style={[styles.headingIcon, { backgroundColor: colors.primaryLight }]}>
            <Glyph name="jobs" color={colors.primary} size={17} />
          </View>
          <Text style={[type.section, styles.sectionTitle, { color: colors.text }]}>Request progress</Text>
        </View>
        <View style={styles.timeline}>
          <ProgressStep title="Request submitted" detail={request.requestNumber} state="complete" />
          <ProgressStep
            title="Partner accepted"
            detail={request.assignedEngineerName || 'Specialist assigned'}
            state={started || complete ? 'complete' : 'active'}
          />
          <ProgressStep
            title="Service in progress"
            detail={started ? 'Partner has started the service' : 'Updates will appear here'}
            state={complete ? 'complete' : started ? 'active' : 'pending'}
          />
          <ProgressStep
            title="Service completed"
            detail={complete ? 'Request completed' : 'Pending'}
            state={complete ? 'complete' : 'pending'}
            last
          />
        </View>
      </View>

      {(serviceBase !== null || prioritySurcharge > 0 || trip) ? (
        <View style={[
          styles.sectionCard,
          { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.card },
        ]}
        >
          <View style={styles.sectionHeading}>
            <View style={[styles.headingIcon, { backgroundColor: colors.primaryLight }]}>
              <Glyph name="cart" color={colors.primary} size={17} />
            </View>
            <View style={styles.headingCopy}>
              <Text style={[type.section, styles.sectionTitle, { color: colors.text }]}>Booking summary</Text>
              <Text style={type.small}>Charges shown are estimates until confirmed</Text>
            </View>
          </View>
          {serviceBase !== null ? (
            <View style={[styles.chargeRow, { borderBottomColor: colors.border }]}>
              <Text style={[type.body, styles.chargeLabel]}>Service charge</Text>
              <Text style={[type.heading, { color: colors.text }]}>{money(serviceBase)}</Text>
            </View>
          ) : null}
          {prioritySurcharge > 0 ? (
            <View style={[styles.chargeRow, { borderBottomColor: colors.border }]}>
              <Text style={[type.body, styles.chargeLabel]}>Priority service fee</Text>
              <Text style={[type.heading, { color: colors.text }]}>{money(prioritySurcharge)}</Text>
            </View>
          ) : null}
          {trip ? (
            <>
              <View style={[styles.chargeRow, { borderBottomColor: colors.border }]}>
                <Text style={[type.body, styles.chargeLabel]}>Travel / visit fee</Text>
                <Text style={[type.heading, { color: colors.text }]}>
                  {trip.visitEstimateAmount == null
                    ? `${money(trip.minimumVisitFee)} minimum + ${money(trip.perKmRate)}/km`
                    : money(trip.visitEstimateAmount)}
                </Text>
              </View>
              {Number(trip.travelledKm) > 0 ? (
                <View style={[styles.chargeRow, { borderBottomColor: colors.border }]}>
                  <Text style={[type.body, styles.chargeLabel]}>Travel tracked</Text>
                  <Text style={[type.heading, { color: colors.text }]}>{Number(trip.travelledKm).toFixed(2)} km</Text>
                </View>
              ) : null}
              <View style={[styles.chargeRow, { borderBottomColor: colors.border }]}>
                <Text style={[type.body, styles.chargeLabel]}>GPS tracking</Text>
                <Text style={[type.heading, styles.trackingValue, { color: colors.text }]}>
                  {trip.trackingQuality === 'verified'
                    ? `Verified · ${String(trip.trackingStatus || '').replace(/_/g, ' ')}`
                    : 'Unverified; manual review may be needed'}
                </Text>
              </View>
            </>
          ) : null}
          <Text style={[type.small, styles.chargeNote]}>
            The final service estimate is shared for your approval before additional work or parts.
          </Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  confirmation: {
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    padding: 12,
  },
  confirmIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCopy: { flex: 1, minWidth: 0, gap: 2 },
  confirmTitle: { fontSize: 17, lineHeight: 22 },
  requestPill: {
    maxWidth: '36%',
    minWidth: 80,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 12,
  },
  requestCode: { fontSize: 12, lineHeight: 17 },
  partnerCard: {
    minHeight: 102,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    padding: 12,
  },
  avatar: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 20, fontWeight: '800' },
  avatarCheck: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partnerInfo: { flex: 1, minWidth: 0, gap: 2 },
  partnerName: { fontSize: 17, lineHeight: 21 },
  assignedLabel: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  assignedText: { fontWeight: '700', fontSize: 10 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  chatButton: {
    minHeight: 42,
    minWidth: 88,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  chatButtonCompact: { minWidth: 42, width: 42, paddingHorizontal: 0 },
  chatText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  pressed: { opacity: 0.82 },
  sectionCard: { borderWidth: 1, padding: 14, gap: 12 },
  sectionHeading: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 9 },
  headingIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  headingCopy: { flex: 1, minWidth: 0, gap: 1 },
  sectionTitle: { fontSize: 16, lineHeight: 21 },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 999,
  },
  liveText: { fontWeight: '800', fontSize: 9, letterSpacing: 0.3 },
  siteRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  siteText: { flex: 1 },
  timeline: { paddingTop: 2 },
  progressStep: { minHeight: 50, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  rail: { width: 20, alignItems: 'center', alignSelf: 'stretch' },
  progressDot: {
    width: 19,
    height: 19,
    borderWidth: 2,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressLine: { flex: 1, width: 2, minHeight: 22, marginVertical: 2 },
  progressCopy: { flex: 1, minWidth: 0, paddingBottom: 10, gap: 1 },
  stepState: { marginTop: 1, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999 },
  stepStateText: { fontSize: 9, lineHeight: 13, fontWeight: '800' },
  chargeRow: {
    minHeight: 36,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chargeLabel: { flex: 1 },
  trackingValue: { flexShrink: 1, textAlign: 'right' },
  chargeNote: { lineHeight: 17, paddingTop: 2 },
});
