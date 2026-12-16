import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DatePickerField } from '../../../components/DatePickerField';
import { PriorityOfferSlider } from '../../../components/PriorityOfferSlider';
import { useTheme } from '../../../theme/ThemeContext';
import { SERVICE_TIME_SLOTS } from '../../../flows/serviceFlow';

const PRIORITIES = [
  { value: 'critical', label: 'Critical', detail: 'No date or time' },
  { value: 'urgent', label: 'Urgent', detail: 'Within 2h or 5h' },
  { value: 'standard', label: 'Standard', detail: 'Choose date and time' },
];
const URGENT_HOURS = [2, 5];

export function ServicePriorityFields({
  priorityLevel,
  priorityOffer,
  requestedWithinHours,
  preferredDate,
  preferredTime,
  onPriorityChange,
  onPriorityOfferChange,
  onRequestedWithinHoursChange,
  onPreferredDateChange,
  onPreferredTimeChange,
}) {
  const { colors, radius, type } = useTheme();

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
              accessibilityLabel={`${option.label}. ${option.detail}`}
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
              <Text style={type.small}>{option.detail}</Text>
            </Pressable>
          );
        })}
      </View>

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

      {priorityLevel === 'critical' ? (
        <Text style={[type.small, { color: colors.danger }]}>
          Critical requests do not ask for a date or time.
        </Text>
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
          <View style={styles.timeGrid} accessibilityRole="radiogroup" accessibilityLabel="Preferred time">
            {SERVICE_TIME_SLOTS.map((slot) => {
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

      {priorityLevel !== 'standard' ? (
        <PriorityOfferSlider
          priority={priorityLevel}
          value={priorityOffer}
          onChange={onPriorityOfferChange}
          helperText="This charge is included in the final service estimate and bill."
        />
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
