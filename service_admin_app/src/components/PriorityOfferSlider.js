import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { priorityOfferAmounts } from '../flows/priorityOffer';

export function PriorityOfferSlider({ priority, value, onChange }) {
  const { colors, radius, type } = useTheme();
  const amounts = priorityOfferAmounts(priority);

  if (!amounts.length) return null;

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <Text style={type.heading}>Priority offer</Text>
        <Text style={[type.heading, { color: colors.primary }]}>₹{value}</Text>
      </View>
      <Text style={type.small}>
        Choose the offer amount to include with this request.
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
        nestedScrollEnabled
        accessibilityLabel="Scroll to choose a priority offer amount"
        contentContainerStyle={styles.amounts}
      >
        {amounts.map((amount) => {
          const selected = amount === value;
          return (
            <Pressable
              key={amount}
              accessibilityRole="radio"
              accessibilityLabel={`Priority offer ₹${amount}`}
              accessibilityState={{ selected }}
              onPress={() => onChange(amount)}
              style={[
                styles.amount,
                {
                  borderColor: selected ? colors.primary : colors.border,
                  backgroundColor: selected ? colors.primaryLight : colors.surface,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Text style={[type.small, { color: selected ? colors.primary : colors.text }]}>
                ₹{amount}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Text style={type.muted}>
        The offer is recorded with the request; matching does not use it yet, and no payment is collected here.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  amounts: {
    gap: 8,
    paddingVertical: 2,
  },
  amount: {
    minWidth: 68,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
  },
});
