import { Modal as RNModal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { Button } from './Button';

export function Modal({
  visible,
  title,
  description,
  onClose,
  primaryAction,
  secondaryAction,
  children,
}) {
  const { colors, radius, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = width < 360;
  return (
    <RNModal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close dialog"
        onPress={onClose}
        style={[
          styles.backdrop,
          {
            backgroundColor: colors.overlay,
            paddingHorizontal: compact ? 12 : 24,
            paddingVertical: Math.max(insets.top, insets.bottom, 16),
          },
        ]}
      >
        <Pressable
          accessibilityViewIsModal
          onPress={() => {}}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.modal,
              borderWidth: 1,
              borderColor: colors.borderStrong,
              maxHeight: Math.max(220, height - insets.top - insets.bottom - 32),
              shadowColor: colors.primary,
              shadowOffset: { width: 0, height: 18 },
              shadowOpacity: 0.26,
              shadowRadius: 32,
            },
          ]}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={styles.content}
            contentContainerStyle={styles.contentInner}
          >
            {title ? <Text style={type.section} accessibilityRole="header">{title}</Text> : null}
            {description ? <Text style={type.body}>{description}</Text> : null}
            {children}
          </ScrollView>
          {secondaryAction || primaryAction ? (
            <View style={[styles.actions, compact && styles.compactActions]}>
              {secondaryAction ? (
                <View style={[styles.action, compact && styles.compactAction]}>
                  <Button
                    title={secondaryAction.label}
                    variant={secondaryAction.variant || 'secondary'}
                    onPress={secondaryAction.onPress}
                  />
                </View>
              ) : null}
              {primaryAction ? (
                <View style={[styles.action, compact && styles.compactAction]}>
                  <Button
                    title={primaryAction.label}
                    variant={primaryAction.variant || 'primary'}
                    onPress={primaryAction.onPress}
                    loading={primaryAction.loading}
                  />
                </View>
              ) : null}
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </RNModal>
  );
}

export function ConfirmDialog({
  visible,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onClose,
}) {
  return (
    <Modal
      visible={visible}
      title={title}
      description={description}
      onClose={onClose}
      secondaryAction={{ label: cancelLabel, onPress: onClose }}
      primaryAction={{
        label: confirmLabel,
        variant: destructive ? 'danger' : 'primary',
        onPress: onConfirm,
      }}
    />
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
  },
  sheet: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 520,
    padding: 20,
    gap: 12,
  },
  content: {
    flexShrink: 1,
  },
  contentInner: {
    gap: 12,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 4,
  },
  compactActions: {
    flexDirection: 'column',
  },
  action: {
    flex: 1,
  },
  compactAction: {
    flex: 0,
  },
});
