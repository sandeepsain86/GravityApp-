import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DatePickerField } from '../../../components/DatePickerField';
import { customerApi } from '../../../api/resources';
import { getErrorMessage } from '../../../utils/errors';
import { useTheme } from '../../../theme/ThemeContext';

const PRIORITIES = [
  { value: 'critical', label: 'Critical' },
  { value: 'urgent', label: 'Urgent' },
  { value: 'standard', label: 'Standard' },
];
const URGENT_HOURS = [2, 5];

export function ServicePriorityFields({
  priorityLevel,
  priorityOffer,
  requestedWithinHours,
  preferredDate,
  preferredTime,
  siteId,
  categoryId,
  categoryCode,
  categoryName,
  onPriorityChange,
  onPriorityOfferChange,
  onRequestedWithinHoursChange,
  onPreferredDateChange,
  onPreferredTimeChange,
}) {
  const { colors, radius, type } = useTheme();
  const [slots, setSlots] = useState([]);
  const [slotError, setSlotError] = useState('');
  const [slotLoading, setSlotLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (priorityLevel !== 'standard' || !siteId || !preferredDate) {
      setSlots([]);
      setSlotError('');
      setSlotLoading(false);
      return undefined;
    }
    setSlotLoading(true);
    setSlotError('');
    customerApi.serviceAvailability({
      siteId,
      date: preferredDate,
      categoryId,
      categoryCode,
      categoryName,
    }).then((result) => {
      if (cancelled) return;
      const nextSlots = Array.isArray(result?.slots) ? result.slots : [];
      setSlots(nextSlots);
      if (preferredTime && !nextSlots.some((slot) => slot.value === preferredTime)) {
        onPreferredTimeChange('');
      }
    }).catch((error) => {
      if (cancelled) return;
      setSlots([]);
      setSlotError(getErrorMessage(error));
    }).finally(() => {
      if (!cancelled) setSlotLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [priorityLevel, siteId, preferredDate, categoryId, categoryCode, categoryName]);

  return (
    <View style={styles.container}>
      <Text style={type.heading}>Service priority</Text>
      <View style={styles.priorityGrid} accessibilityRole="radiogroup" accessibilityLabel="Service priority">
        {PRIORITIES.map((option) => {
          const selected = priorityLevel === option.value;
          const critical = option.value === 'critical';
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={option.label}
              onPress={() => onPriorityChange(option.value)}
              style={[
                styles.priority,
                {
                  borderColor: selected ? (critical ? colors.danger : colors.primary) : colors.border,
                  backgroundColor: selected ? (critical ? colors.dangerSurface : colors.primaryLight) : colors.surface,
                  borderRadius: radius.md,
                },
              ]}
            >
              <Text style={[type.heading, {
                color: selected ? (critical ? colors.danger : colors.primary) : colors.text,
              }]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {!priorityLevel ? (
        <Text style={type.small}>Choose one to set the right timing for this visit.</Text>
      ) : null}

      {priorityLevel === 'urgent' ? (
        <View style={styles.timing}>
          <Text style={type.label}>When do you need service?</Text>
          <View style={styles.timeGrid} accessibilityRole="radiogroup" accessibilityLabel="Urgent response time">
            {URGENT_HOURS.map((hours) => {
              const selected = Number(requestedWithinHours) === hours;
              return (
                <Pressable
                  key={hours}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Within ${hours} hours`}
                  onPress={() => onRequestedWithinHoursChange(hours)}
                  style={[
                    styles.time,
                    {
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected ? colors.primaryLight : colors.surface,
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <Text style={[type.small, { color: selected ? colors.primary : colors.text }]}>
                    Within {hours}h
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {priorityLevel === 'standard' ? (
        <View style={styles.timing}>
          <Text style={type.heading}>Date &amp; Time</Text>
          <DatePickerField
            label="Preferred date"
            value={preferredDate || ''}
            onChange={onPreferredDateChange}
            hint="Optional"
          />
          <Text style={type.label}>Preferred time</Text>
          {!siteId ? (
            <Text style={type.muted}>Choose a site first. Times appear only when a partner is available in that area.</Text>
          ) : null}
          {siteId && !preferredDate ? (
            <Text style={type.muted}>Choose a date to see times when a partner can come.</Text>
          ) : null}
          {slotLoading ? <Text style={type.muted}>Checking partner availability…</Text> : null}
          {slotError ? <Text style={[type.small, { color: colors.danger }]}>{slotError}</Text> : null}
          {siteId && preferredDate && !slotLoading && !slotError && slots.length === 0 ? (
            <Text style={type.muted}>No partner is available for this area, category, and date. Pick another date.</Text>
          ) : null}
          <View style={styles.timeGrid} accessibilityRole="radiogroup" accessibilityLabel="Preferred time">
            {slots.map((slot) => {
              const selected = preferredTime === slot.value;
              return (
                <Pressable
                  key={slot.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => onPreferredTimeChange(slot.value)}
                  style={[
                    styles.time,
                    {
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected ? colors.primaryLight : colors.surface,
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <Text style={[type.small, { color: selected ? colors.primary : colors.text }]}>
                    {slot.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  priorityGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  priority: {
    flex: 1,
    minWidth: '30%',
    minHeight: 72,
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderWidth: 1,
  },
  timing: {
    gap: 8,
  },
  timeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  time: {
    width: '48%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderWidth: 1,
  },
});
