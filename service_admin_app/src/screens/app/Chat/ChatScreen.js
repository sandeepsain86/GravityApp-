import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { chatApi } from '../../../api/resources';
import { getAccessToken } from '../../../api/client';
import { chatSystem } from '../../../services/chat';
import { useTheme } from '../../../theme/ThemeContext';
import { Button } from '../../../components/ui/Button';

export function ChatScreen({ route }) {
  const { colors, radius, type } = useTheme();
  const chatType = route.params?.type;
  const jobId = route.params?.jobId;
  const [chat, setChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const sendLockRef = useRef(false);

  const open = useCallback(async () => {
    try {
      const data = chatType === 'support' ? await chatApi.openSupport() : await chatApi.openJob(jobId);
      setChat(data);
      setError('');
    } catch (openError) {
      setError(openError.message || 'Chat could not be opened.');
    }
  }, [chatType, jobId]);

  useFocusEffect(useCallback(() => { void open(); }, [open]));

  useEffect(() => {
    if (!chat?.chatId) return;
    chatSystem.setActiveChat(chat.chatId);
    void chatSystem.connect(getAccessToken());
    const unsubscribe = chatSystem.listen(chatType, chat.chatId, {
      onMessage: (message) => setMessages((current) =>
        current.some((item) => item.clientMsgId === message.clientMsgId) ? current : [...current, message]),
      onDelivered: () => setMessages((current) => current.map((item) =>
        item.mine && item.status === 'sent' ? { ...item, status: 'delivered' } : item)),
      onRead: () => setMessages((current) => current.map((item) =>
        item.mine && ['sent', 'delivered'].includes(item.status) ? { ...item, status: 'read' } : item)),
    });
    chatApi.list(chatType, chat.chatId).then((data) => {
      setMessages(data.messages || []);
      setChat(data.chat || chat);
    }).catch((loadError) => setError(loadError.message || 'Messages could not be loaded.'));
    return () => {
      unsubscribe();
      chatSystem.setActiveChat(null);
    };
  }, [chat?.chatId, chatType]);

  async function send() {
    if (sendLockRef.current) return;
    const body = draft.trim();
    if (!body || !chat?.chatId || chat.status === 'closed') return;
    sendLockRef.current = true;
    setDraft('');
    const localId = chatSystem.clientMsgId();
    setMessages((current) => [...current, { clientMsgId: localId, body, status: 'sending', mine: true }]);
    try {
      await chatSystem.send({
        type: chatType,
        chatId: chat.chatId,
        body,
        clientMsgId: localId,
        onUpdate: (update) => setMessages((current) => current.map((item) =>
          item.clientMsgId === localId ? { ...item, ...update } : item)),
      });
    } finally {
      sendLockRef.current = false;
    }
  }

  const statusText = (status) => status === 'read' ? '✓✓ blue' : status === 'delivered' ? '✓✓' : status === 'sent' ? '✓' : '…';
  return (
    <KeyboardAvoidingView style={[styles.screen, { backgroundColor: colors.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Text style={[type.heading, { color: colors.text }]}>{chatType === 'support' ? 'Help chat' : 'Job chat'}</Text>
      <ScrollView contentContainerStyle={styles.messages}>
        {messages.map((message) => (
          <View key={message.clientMsgId} style={[styles.bubble, { borderRadius: radius.card, backgroundColor: message.mine ? colors.primaryLight : colors.surfaceVariant }]}>
            <Text style={[type.body, { color: colors.text }]}>{message.body}</Text>
            <Text style={[type.small, { color: message.status === 'read' ? '#1976D2' : colors.textTertiary }]}>{message.mine ? statusText(message.status) : ''}</Text>
          </View>
        ))}
      </ScrollView>
      {error ? <Text style={[type.small, { color: colors.danger }]}>{error}</Text> : null}
      {chat?.status === 'closed' ? <Text style={[type.small, { color: colors.textSecondary }]}>Closed. Read only.</Text> : null}
      <TextInput value={draft} onChangeText={setDraft} editable={chat?.status !== 'closed'} placeholder="Write a message" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
      <Button title="Send" onPress={send} disabled={!draft.trim() || chat?.status === 'closed'} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 14 },
  messages: { flexGrow: 1, gap: 8, paddingVertical: 10 },
  bubble: { maxWidth: '88%', padding: 9 },
  input: { borderWidth: 1, minHeight: 46, padding: 10, marginBottom: 8 },
});
