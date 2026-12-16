import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { theme } from './theme';

interface AuthBackButtonProps {
  navigation: {
    canGoBack: () => boolean;
    goBack: () => void;
    replace: (screen: 'GetStarted') => void;
  };
}

export const AuthBackButton: React.FC<AuthBackButtonProps> = ({ navigation }) => {
  const goBack = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.replace('GetStarted');
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Go back"
      onPress={goBack}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Ionicons name="arrow-back" size={20} color={theme.colors.mainText} />
      <Text style={styles.label}>Back</Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  button: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: theme.spacing.md,
    marginTop: theme.spacing.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  pressed: {
    opacity: 0.65,
  },
  label: {
    color: theme.colors.mainText,
    fontSize: 14,
    fontWeight: '700',
  },
});
