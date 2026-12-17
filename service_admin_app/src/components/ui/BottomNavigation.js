import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { Glyph } from '../Glyph';

export function BottomNavigation({ items, active, onChange }) {
  const { colors, radius } = useTheme();
  const centerId = 'QuickServices';
  // One animated value per tab drives BOTH the bubble and the icon beneath it:
  // the bubble floats up and the icon tints through it, so switching tabs feels
  // like a water bubble rising in one slot and sinking in the other (soft
  // bouncy springs, no instant jumps).
  const bubbles = useRef(
    items.reduce((map, item) => {
      map[item.id] = new Animated.Value(item.id === active ? 1 : 0);
      return map;
    }, {}),
  ).current;

  useEffect(() => {
    items.forEach((item) => {
      Animated.spring(bubbles[item.id], {
        toValue: item.id === active ? 1 : 0,
        friction: 5,
        tension: 70,
        useNativeDriver: true,
      }).start();
    });
  }, [active, bubbles, items]);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.dockBackground,
          borderColor: colors.dockBorder,
          borderRadius: radius.card,
          shadowColor: colors.primary,
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.28,
          shadowRadius: 18,
          elevation: 12,
        },
      ]}
    >
      {items.map((item) => {
        const selected = item.id === active;
        const isCenter = item.id === centerId;
        const bubble = bubbles[item.id];
        const tint = selected ? colors.dockActive : colors.dockInactive;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={item.accessibilityLabel || item.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(item.id)}
            style={styles.item}
          >
            <View style={styles.iconSlot}>
              <Animated.View
                style={[
                  styles.floatBubble,
                  isCenter && styles.floatBubbleCenter,
                  {
                    opacity: bubble.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
                    transform: [
                      { translateY: bubble.interpolate({ inputRange: [0, 1], outputRange: [0, -23] }) },
                      { scale: bubble.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
                    ],
                  },
                ]}
              >
                <Glyph name={item.glyph} color={colors.dockActive} size={isCenter ? 22 : 20} />
              </Animated.View>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.iconWrap,
                  {
                    opacity: bubble.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                    transform: [
                      {
                        scale: bubble.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.14, 1.06] }),
                      },
                      {
                        translateY: bubble.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }),
                      },
                    ],
                  },
                ]}
              >
                <Glyph name={item.glyph} color={tint} size={20} />
              </Animated.View>
            </View>
            <Text
              style={[
                styles.label,
                selected && styles.labelSelected,
                { color: tint },
              ]}
              numberOfLines={1}
            >
              {isCenter ? 'Book' : item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    borderWidth: 1,
    minHeight: 54,
    marginHorizontal: 9,
    marginBottom: 1,
    paddingHorizontal: 4,
    paddingVertical: 3,
    overflow: 'visible',
  },
  item: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 0,
    paddingHorizontal: 3,
  },
  iconSlot: {
    width: 40,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatBubble: {
    position: 'absolute',
    top: -14,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: 'rgba(21, 94, 239, 0.14)',
    borderWidth: 1.5,
    borderColor: 'rgba(21, 94, 239, 0.6)',
    shadowColor: '#155EEF',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.28,
    shadowRadius: 9,
    elevation: 6,
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatBubbleCenter: {
    top: -6,
  },
  label: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '500',
  },
  labelSelected: {
    fontWeight: '700',
  },
});
