import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { minimumPriorityOffer } from '../flows/priorityOffer';

export function PriorityOfferSlider({
  priority,
  value,
  helperText = 'This fixed extra charge is included in the final service estimate and bill.',
}) {
  const { colors, radius, type } = useTheme();
  const amount = Number.isInteger(value) ? value : minimumPriorityOffer(priority);

  if (!priority || priority === 'standard' || amount <= 0) return null;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.primaryLight,
          borderColor: colors.primary,
          borderRadius: radius.md,
        },
      ]}
      accessibilityRole="text"
      accessibilityLabel={`Priority extra charge ₹${amount}`}
    >
      <View style={styles.heading}>
        <Text style={type.heading}>Extra charge</Text>
        <Text style={[type.heading, { color: colors.primary }]}>₹{amount}</Text>
      </View>
      <Text style={type.small}>
        {priority === 'critical'
          ? 'Critical priority has a fixed extra charge of ₹200.'
          : 'Urgent priority has a fixed extra charge of ₹150.'}
      </Text>
      <Text style={type.muted}>{helperText}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
