import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { AppButton } from '../../components/AppButton';
import { AppHeader, goBackOrHome } from '../../components/AppHeader';
import { registerThemeStyles, theme } from '../../components/theme';
import { apiService } from '../../services/api';
import { chatSystem } from '../../services/chat';
import { useUserPreferences } from '../../providers/UserPreferencesProvider';

type ChatType = 'support' | 'job';
type Message = { id?: number; clientMsgId: string; body: string; status: string; mine: boolean; createdAt?: string };

export const ChatScreen: React.FC<{ route: any; navigation: any }> = ({ route, navigation }) => {
  const { colors } = useUserPreferences();
  const type: ChatType = route.params?.type || 'job';
  const jobId = route.params?.jobId;
  const [chat, setChat] = useState<any>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const sendLockRef = useRef(false);

  const open = useCallback(async () => {
    try {
      const payload = type === 'support'
        ? await apiService.openSupportChat()
        : await apiService.openJobChat(jobId);
      setChat(payload?.data || payload);
      setError('');
    } catch (openError: any) {
      setError(openError.response?.data?.message || 'Chat could not be opened.');
    }
  }, [jobId, type]);

  const load = useCallback(async (chatId: string) => {
    try {
      const payload = await apiService.listChat(type, chatId);
      const data = payload?.data || payload;
      setMessages(data?.messages || []);
      setChat(data?.chat || chat);
      setError('');
    } catch (loadError: any) {
      setError(loadError.response?.data?.message || 'Messages could not be loaded.');
    }
  }, [chat, type]);

  useFocusEffect(useCallback(() => {
    void open();
  }, [open]));

  useEffect(() => {
    if (!chat?.chatId) return;
    chatSystem.setActiveChat(chat.chatId);
    const token = apiService.getToken();
    void token.then((value) => chatSystem.connect(value));
    const unsubscribe = chatSystem.listen(type, chat.chatId, {
      onMessage: (message: Message) => setMessages((current) =>
        current.some((item) => item.clientMsgId === message.clientMsgId) ? current : [...current, message]),
      onDelivered: () => setMessages((current) => current.map((item) =>
        item.mine && item.status === 'sent' ? { ...item, status: 'delivered' } : item)),
      onRead: () => setMessages((current) => current.map((item) =>
        item.mine && ['sent', 'delivered'].includes(item.status) ? { ...item, status: 'read' } : item)),
    });
    void load(chat.chatId);
    return () => {
      unsubscribe();
      chatSystem.setActiveChat(null);
    };
  }, [chat?.chatId, load, type]);

  const send = async () => {
    if (sendLockRef.current) return;
    const body = draft.trim();
    if (!body || !chat?.chatId || chat.status === 'closed') return;
    sendLockRef.current = true;
    setDraft('');
    const localId = chatSystem.clientMsgId();
    setMessages((current) => [...current, { clientMsgId: localId, body, status: 'sending', mine: true }]);
    try {
      await chatSystem.send({
        type,
        chatId: chat.chatId,
        body,
        clientMsgId: localId,
        onUpdate: (update: any) => setMessages((current) => current.map((item) =>
          item.clientMsgId === localId ? { ...item, ...update } : item)),
      });
    } finally {
      sendLockRef.current = false;
    }
  };

  const statusPresentation = (status: string) => {
    if (status === 'read') return { icon: 'checkmark-done', color: '#1976D2', label: 'read' };
    if (status === 'delivered') return { icon: 'checkmark-done', color: colors.secondaryText, label: 'delivered' };
    if (status === 'sent') return { icon: 'checkmark', color: colors.secondaryText, label: 'sent' };
    if (status === 'sending') return { icon: 'time-outline', color: colors.secondaryText, label: 'sending' };
    return { icon: 'alert-circle-outline', color: colors.error, label: 'not sent' };
  };

  return (
    <SafeAreaView edges={['bottom']} style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader title={type === 'support' ? 'Help chat' : 'Job chat'} subtitle={type === 'support' ? 'Admin support' : `Job #${jobId}`} onBack={() => goBackOrHome(navigation)} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {messages.map((message) => (
            <View key={message.clientMsgId} style={[styles.bubble, message.mine ? styles.mine : styles.theirs]}>
              <Text style={styles.message}>{message.body}</Text>
              {message.mine ? (
                <View
                  accessible
                  accessibilityRole="text"
                  accessibilityLabel={`Message status: ${statusPresentation(message.status).label}`}
                  style={styles.status}
                >
                  <Ionicons
                    name={statusPresentation(message.status).icon}
                    size={15}
                    color={statusPresentation(message.status).color}
                  />
                </View>
              ) : null}
            </View>
          ))}
          {!messages.length ? <Text style={styles.empty}>No messages yet.</Text> : null}
        </ScrollView>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {chat?.status === 'closed' ? <Text style={styles.closed}>This job chat is closed. You can only read messages.</Text> : null}
        <TextInput value={draft} onChangeText={setDraft} editable={chat?.status !== 'closed'} placeholder="Write a message" style={styles.input} />
        <AppButton title="Send" onPress={send} disabled={!draft.trim() || chat?.status === 'closed'} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const build_styles = () => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primaryBackground },
  flex: { flex: 1, padding: theme.spacing.md },
  messages: { flexGrow: 1, gap: theme.spacing.sm },
  bubble: { maxWidth: '88%', padding: theme.spacing.sm, borderRadius: theme.borderRadius.md },
  mine: { alignSelf: 'flex-end', backgroundColor: theme.colors.primaryLight },
  theirs: { alignSelf: 'flex-start', backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border },
  message: { color: theme.colors.mainText, fontSize: 13 },
  status: { alignSelf: 'flex-end', minWidth: 16, minHeight: 16, alignItems: 'center', justifyContent: 'center' },
  empty: { color: theme.colors.secondaryText, textAlign: 'center', marginTop: theme.spacing.lg },
  error: { color: theme.colors.error },
  closed: { color: theme.colors.secondaryText },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.borderRadius.md, padding: theme.spacing.sm, marginBottom: theme.spacing.sm },
});
let styles = build_styles();
registerThemeStyles(() => { styles = build_styles(); });
