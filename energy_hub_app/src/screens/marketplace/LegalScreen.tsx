import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppHeader, goBackOrHome } from '../../components/AppHeader';
import { theme } from '../../components/theme';

const DOCUMENTS = [
  ['Partner Terms & Conditions', 'Roles, eligibility, KYC, safety, work approval, commission, cancellations and payouts.'],
  ['Privacy Policy', 'Account, document, location, job, payment and support-data handling.'],
  ['Cancellation Policy', 'Cancellation stages, travel estimates, partner cancellation and disputes.'],
  ['Refund Policy', 'Refund eligibility, marketplace orders, processing time and chargebacks.'],
  ['Disclaimer', 'Safety, independent-work, technical guidance, location, payment and platform limits.'],
  ['Acceptable Use Policy', 'Prohibited conduct, evidence misuse, unsafe work and enforcement.'],
  ['Data Retention & Deletion', 'Retention periods, deletion requests and lawful exceptions.'],
];

export const LegalScreen: React.FC<{ navigation: any }> = ({ navigation }) => (
  <View style={styles.root}>
    <AppHeader title="Legal documents" onBack={() => goBackOrHome(navigation)} />
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.date}>Effective date: 2 January 2027 · Version 1.0</Text>
      {DOCUMENTS.map(([title, description]) => (
        <View key={title} style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.description}>{description}</Text>
        </View>
      ))}
      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>Business details pending</Text>
        <Text style={styles.description}>
          The final entity name, registered address, support email, support phone and governing-court details must be added before public release.
        </Text>
      </View>
    </ScrollView>
  </View>
);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 16, gap: 10, paddingBottom: 32 },
  date: { color: theme.colors.textSecondary, fontSize: 12, marginBottom: 4 },
  card: { borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, padding: 14, gap: 5 },
  title: { color: theme.colors.text, fontSize: 15, fontWeight: '700' },
  description: { color: theme.colors.textSecondary, fontSize: 13, lineHeight: 19 },
  notice: { borderRadius: 12, borderWidth: 1, borderColor: theme.colors.warning, backgroundColor: theme.colors.warningLight, padding: 14, gap: 5, marginTop: 4 },
  noticeTitle: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
});
