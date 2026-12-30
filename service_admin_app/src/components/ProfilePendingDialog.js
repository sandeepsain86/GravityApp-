import { useState } from 'react';
import { Modal as RNModal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { Glyph } from './Glyph';
import { Button } from './ui/Button';
import { ProfilePendingForm } from './ProfilePendingForm';

/**
 * Full-screen modal shown while the account profile is still pending.
 * Header (lower height) · profile icon + "Your profile is pending" title · fill gauge ·
 * tabbed form (one tab open at a time) · Save draft / Save & Submit for approval.
 */
export function ProfilePendingDialog({ visible, onClose }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const handleClose = () => {
    if (submitting) return;
  };

  return (
    <RNModal visible={visible} transparent animationType="fade" onRequestClose={handleClose} statusBarTranslucent>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close profile dialog"
        onPress={handleClose}
        style={[styles.backdrop, { backgroundColor: colors.overlay, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}
      >
        <Pressable
          accessibilityViewIsModal
          onPress={() => { }}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderStrong,
              shadowColor: colors.primary,
            },
          ]}
        >
          <ProfilePendingForm
            onSubmitted={onClose}
            submitting={submitting}
            setSubmitting={setSubmitting}
            formError={formError}
            setFormError={setFormError}
          />
        </Pressable>
      </Pressable>
    </RNModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '96%',
    borderRadius: 22,
    borderWidth: 1,
  },
  reviewBody: {
    padding: 24,
    alignItems: 'center',
    gap: 14,
  },
  reviewIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewTitle: {
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
  },
  reviewCopy: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
});
