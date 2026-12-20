import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from './Button';
import { useTheme } from '../theme/ThemeContext';

/** Backdrop and Android back only dismiss the completed-job review through its explicit Cancel action. */
export function CompletionRatingPopup({
  visible,
  partnerName,
  average = 0,
  reviewCount = 0,
  selectedRating = 0,
  feedback = '',
  loading = false,
  submitted = false,
  error = '',
  onSelect,
  onFeedback,
  onSubmit,
  onDiscard,
  onAcknowledge,
  onCancel,
}) {
  const { colors, type } = useTheme();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const confirm = () => {
    if (submitted) setConfirmCancel(false);
    else setConfirmCancel(true);
  };
  const handleCancel = () => {
    if (loading) return;
    confirm();
  };
  const close = () => {
    setConfirmCancel(false);
    if (onDiscard) onDiscard();
    else onCancel();
  };
  const acknowledge = () => {
    setConfirmCancel(false);
    if (onAcknowledge) onAcknowledge();
    else onCancel();
  };
  const averageText = reviewCount > 0
    ? `${Number(average || 0).toFixed(1)} / 5 (${reviewCount} ${reviewCount === 1 ? 'review' : 'reviews'})`
    : 'No customer reviews yet';

  if (!visible) return null;
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => { if (!loading) confirm(); }}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} pointerEvents="auto" />
        <View style={styles.center} pointerEvents="box-none">
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 16, maxHeight: '92%' }]} accessibilityViewIsModal>
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
              <Text style={[type.display, styles.title, { color: colors.text }]} accessibilityRole="header">
                {submitted ? 'Job complete' : confirmCancel ? 'Cancel rating?' : 'How was your service?'}
              </Text>
              <Text style={[type.muted, styles.copy, { color: colors.textSecondary }]}>
                {confirmCancel && submitted
                  ? 'The rating was saved. Close this prompt to continue.'
                  : confirmCancel
                    ? 'No rating saved yet. The job can still be rated later from its details.'
                    : `${partnerName || 'Your specialist'} completed the job. Rate the service before leaving.`}
              </Text>

              {submitted ? (
                <View style={styles.stars} accessibilityLabel={`${selectedRating} out of 5 stars`}>
                  {Array.from({ length: 5 }, (_, index) => (
                    <Text key={index} style={[styles.star, { color: index < selectedRating ? '#E5A317' : colors.borderStrong }]}>★</Text>
                  ))}
                </View>
              ) : null}

              {!submitted && !confirmCancel ? (
                <>
                  <Text style={[type.muted, { color: colors.textSecondary }]}>Partner rating: {averageText}</Text>
                  <View style={styles.stars} accessibilityRole="radiogroup" accessibilityLabel="Choose a star rating">
                    {Array.from({ length: 5 }, (_, index) => {
                      const value = index + 1;
                      return (
                        <Pressable
                          key={value}
                          accessibilityRole="radio"
                          accessibilityLabel={`${value} star${value === 1 ? '' : 's'}`}
                          accessibilityState={{ checked: selectedRating === value, disabled: loading }}
                          disabled={loading}
                          onPress={() => onSelect(value)}
                          hitSlop={8}
                        >
                          <Text style={[styles.star, { color: value <= selectedRating ? '#E5A317' : colors.borderStrong }]}>★</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <TextInput
                    accessibilityLabel="Optional feedback"
                    placeholder="Add a comment (optional)"
                    placeholderTextColor={colors.textTertiary}
                    value={feedback}
                    onChangeText={onFeedback}
                    maxLength={1000}
                    multiline
                    editable={!loading}
                    style={[styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }]}
                  />
                </>
              ) : null}

              {error ? <Text style={[type.small, { color: colors.danger }]} accessibilityRole="alert">{error}</Text> : null}
              {confirmCancel && !submitted ? (
                <Text style={[type.muted, { color: colors.danger }]}>
                  Press Cancel again to exit without saving a rating.
                </Text>
              ) : null}

              {submitted ? (
                confirmCancel ? (
                  <Button title="Close" disabled={loading} onPress={acknowledge} />
                ) : (
                  <>
                    <Button title="Cancel" variant="secondary" onPress={handleCancel} />
                    <Button title="Close" disabled={loading} onPress={acknowledge} />
                  </>
                )
              ) : confirmCancel ? (
                <>
                  <Button title="Keep rating" variant="secondary" onPress={() => setConfirmCancel(false)} />
                  <Button title="Cancel" variant="danger" loading={loading} onPress={close} />
                </>
              ) : (
                <>
                  <Button title="Submit rating" loading={loading} disabled={!selectedRating || loading} onPress={onSubmit} />
                  <Button title="Cancel" variant="secondary" onPress={handleCancel} />
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 440, alignSelf: 'center', borderWidth: 1, overflow: 'hidden' },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 21, textAlign: 'center' },
  copy: { textAlign: 'center', lineHeight: 20 },
  stars: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  star: { fontSize: 35, lineHeight: 40 },
  input: { minHeight: 80, borderRadius: 10, borderWidth: 1, padding: 12, textAlignVertical: 'top' },
});
