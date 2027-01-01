import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { chatApi } from '../../../api/resources';
import { useTheme } from '../../../theme/ThemeContext';

export function ChatListScreen({ navigation }) {
  const { colors, type } = useTheme();
  const [tab, setTab] = useState('support');
  const [items, setItems] = useState([]);
  useEffect(() => { chatApi.list().then(setItems).catch(() => setItems([])); }, []);
  const visible = items.filter((item) => item.type === tab);
  const unread = (kind) => items.filter((item) => item.type === kind).reduce((sum, item) => sum + (item.unreadCount || 0), 0);
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <Text style={[type.heading, { color: colors.text }]}>Chats</Text>
      <View style={styles.tabs}>
        <TouchableOpacity onPress={() => setTab('support')}><Text>Help ({unread('support')})</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => setTab('job')}><Text>My Jobs ({unread('job')})</Text></TouchableOpacity>
      </View>
      <ScrollView>
        {visible.map((item) => (
          <TouchableOpacity key={item.chatId} style={styles.row} onPress={() => navigation.navigate('ChatScreen', { type: item.type, chatId: item.chatId, jobId: item.jobId })}>
            <Text style={{ color: colors.text }}>{item.type === 'support' ? 'Admin help' : `Job #${item.jobId}`}</Text>
            <Text style={{ color: colors.textSecondary }}>{item.unreadCount || 0} unread · {item.status}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, padding: 14 },
  tabs: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 12 },
  row: { padding: 14, borderBottomWidth: 1, borderColor: '#ddd' },
});
