import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader, goBackOrHome } from '../../components/AppHeader';
import { apiService } from '../../services/api';
import { useUserPreferences } from '../../providers/UserPreferencesProvider';

export const ChatListScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useUserPreferences();
  const [tab, setTab] = useState<'support' | 'job'>('support');
  const [items, setItems] = useState<any[]>([]);
  const load = useCallback(async () => {
    const payload = await apiService.listChats();
    setItems(payload?.data || []);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const visible = items.filter((item) => item.type === tab);
  const unread = (type: string) => items.filter((item) => item.type === type).reduce((sum, item) => sum + (item.unreadCount || 0), 0);
  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <AppHeader title="Chats" onBack={() => goBackOrHome(navigation)} />
      <View style={styles.tabs}>
        <TouchableOpacity onPress={() => setTab('support')}><Text style={styles.tab}>Help ({unread('support')})</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => setTab('job')}><Text style={styles.tab}>My Jobs ({unread('job')})</Text></TouchableOpacity>
      </View>
      <ScrollView>
        {visible.map((item) => (
          <TouchableOpacity key={item.chatId} style={styles.row} onPress={() => navigation.navigate('ChatScreen', { type: item.type, chatId: item.chatId, jobId: item.jobId })}>
            <Text>{item.type === 'support' ? 'Admin help' : `Job #${item.jobId}`}</Text>
            <Text>{item.unreadCount || 0} unread · {item.status}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};
const styles = StyleSheet.create({
  screen: { flex: 1 },
  tabs: { flexDirection: 'row', justifyContent: 'space-around', padding: 12 },
  tab: { fontWeight: '700' },
  row: { padding: 14, borderBottomWidth: 1, borderColor: '#ddd' },
});
