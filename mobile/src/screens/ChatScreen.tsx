import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import { apiRequest } from '../api';
import { shortDate } from '../constants';
import { useApp } from '../context/AppContext';
import { colors, fonts, radius, shadow } from '../theme';
import { ChatCard, ChatMessage, ConversationItem, NemoMood } from '../types';
import { ProgressBar } from '../components/Charts';
import { NemoMascot } from '../components/NemoMascot';
import { Badge, Card, EmptyState, SheetModal } from '../components/UI';

const DEFAULT_PROMPTS = [
  'How much money do I have left this month?',
  'Where am I spending most of my money?',
  'How much should I save from my paycheck?',
  'Can I afford a $300 weekend trip?',
  'How much am I spending on subscriptions?',
  'How can I reduce my monthly expenses?',
];

function EmbeddedChatCard({ card }: { card: ChatCard }) {
  const toneColor = (t?: string) =>
    t === 'mint' ? colors.mintDeep : t === 'coral' ? colors.coral : t === 'gold' ? '#B7791F' : t === 'lavender' ? colors.lavender : colors.ink;

  return (
    <View style={styles.embedCard}>
      <View style={styles.embedHead}>
        <Text style={styles.embedTitle}>{card.title}</Text>
        {card.badge ? <Badge label={card.badge} tone="lavender" /> : null}
        {card.type === 'affordability' && card.verdict ? (
          <Badge
            label={card.verdict === 'yes' ? 'Fits comfortably' : card.verdict === 'tight' ? 'Tight cushion' : 'Over budget'}
            tone={card.verdict === 'yes' ? 'mint' : card.verdict === 'tight' ? 'gold' : 'coral'}
          />
        ) : null}
      </View>

      {card.type === 'bars' && card.items ? (
        <View style={{ gap: 9, marginTop: 6 }}>
          {card.items.map((item) => (
            <View key={item.label}>
              <View style={styles.barLabelRow}>
                <Text style={styles.embedLabel}>{item.label}</Text>
                <Text style={styles.embedVal}>{item.value} ({item.pct}%)</Text>
              </View>
              <ProgressBar pct={item.pct} color={item.color} height={7} />
            </View>
          ))}
        </View>
      ) : null}

      {card.rows ? (
        <View style={{ gap: 6, marginTop: 6 }}>
          {card.rows.map((r, i) => (
            <View key={`${r.label}-${i}`} style={styles.embedRow}>
              <Text style={styles.embedLabel} numberOfLines={1}>{r.label}</Text>
              <Text style={[styles.embedVal, { color: toneColor(r.tone) }]}>{r.value}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function ChatScreen() {
  const {
    snapshot,
    pendingChatPrompt,
    clearPendingChatPrompt,
    showToast,
  } = useApp();

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [convTitle, setConvTitle] = useState('Chat with Nemo');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mood, setMood] = useState<NemoMood>(snapshot?.nemoMood || 'wave');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [readAloud, setReadAloud] = useState(false);

  const scrollRef = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();

  const scrollToEnd = () => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
  };

  const loadConversations = async () => {
    const res = await apiRequest<{ conversations: ConversationItem[] }>('/api/chat/conversations');
    setConversations(res.conversations || []);
    return res.conversations || [];
  };

  const openConversation = async (id: string) => {
    const res = await apiRequest<{ conversation: ConversationItem; messages: ChatMessage[] }>(
      `/api/chat/conversations/${id}`
    );
    setActiveConvId(id);
    setConvTitle(res.conversation.title || 'Chat with Nemo');
    setMood(res.conversation.mood || snapshot?.nemoMood || 'wave');
    setMessages(res.messages || []);
    setHistoryOpen(false);
    scrollToEnd();
  };

  const startNewConversation = async () => {
    const res = await apiRequest<{ conversation: ConversationItem; messages: ChatMessage[] }>(
      '/api/chat/conversations',
      { method: 'POST', body: JSON.stringify({ title: 'New chat with Nemo' }) }
    );
    setActiveConvId(res.conversation.id);
    setConvTitle(res.conversation.title);
    setMood(res.conversation.mood || 'wave');
    setMessages(res.messages || []);
    setHistoryOpen(false);
    await loadConversations();
    scrollToEnd();
    return res.conversation.id;
  };

  const deleteConversation = async (id: string) => {
    try {
      await apiRequest(`/api/chat/conversations/${id}`, { method: 'DELETE' });
      const list = await loadConversations();
      if (id === activeConvId) {
        if (list.length > 0) await openConversation(list[0].id);
        else await startNewConversation();
      }
      showToast('Conversation deleted', 'ink');
    } catch (err: any) {
      showToast(err?.message || 'Delete failed', 'coral');
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const list = await loadConversations();
        if (list.length > 0) {
          await openConversation(list[0].id);
        } else {
          await startNewConversation();
        }
      } catch (err: any) {
        showToast(err?.message || 'Could not load chat', 'coral');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;
    setInput('');
    setSending(true);
    setMood('thinking');

    let targetConv = activeConvId;
    if (!targetConv) {
      targetConv = await startNewConversation();
    }

    const tempUser: ChatMessage = {
      id: `temp_${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUser]);
    scrollToEnd();

    try {
      const res = await apiRequest<{
        conversationTitle: string;
        userMessage: ChatMessage;
        assistantMessage: ChatMessage;
      }>(`/api/chat/conversations/${targetConv}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: text }),
      });

      setConvTitle(res.conversationTitle);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempUser.id),
        res.userMessage,
        res.assistantMessage,
      ]);
      const nextMood = res.assistantMessage.mood || 'wave';
      setMood(nextMood);

      if (readAloud && Platform.OS !== 'web') {
        Speech.stop();
        Speech.speak(res.assistantMessage.content, { rate: 1.02 });
      }
      await loadConversations();
      scrollToEnd();
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id !== tempUser.id));
      setMood('check');
      showToast(err?.message || 'Nemo couldn’t reply right now', 'coral');
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (pendingChatPrompt && !loading && activeConvId) {
      const q = pendingChatPrompt;
      clearPendingChatPrompt();
      sendMessage(q);
    }
  }, [pendingChatPrompt, loading, activeConvId]);

  const toggleVoiceInput = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SR) {
        const rec = new SR();
        rec.lang = 'en-US';
        setListening(true);
        setMood('listening');
        rec.onresult = (ev: any) => {
          const spoken = ev.results?.[0]?.[0]?.transcript;
          if (spoken) setInput(spoken);
        };
        rec.onend = () => {
          setListening(false);
          setMood(snapshot?.nemoMood || 'wave');
        };
        rec.onerror = () => {
          setListening(false);
          setMood(snapshot?.nemoMood || 'wave');
          showToast('Mic not available — try typing your question', 'gold');
        };
        rec.start();
        return;
      }
    }
    showToast('Voice dictation works best in Chrome web or device keyboard mic', 'gold');
  };

  const latestFollowups = (() => {
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
    if (lastAssistant?.followups && lastAssistant.followups.length > 0) {
      return lastAssistant.followups;
    }
    return DEFAULT_PROMPTS.slice(0, 3);
  })();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        {/* Live Animated Nemo Header */}
        <View style={styles.header}>
          <Pressable onPress={() => setHistoryOpen(true)} style={styles.hBtn} hitSlop={8}>
            <Ionicons name="time-outline" size={20} color={colors.ink} />
          </Pressable>

          <View style={styles.hCenter}>
            <NemoMascot mood={mood} size={52} showHalo={sending || listening} />
            <View style={{ marginLeft: 8 }}>
              <Text style={styles.hTitle}>Nemo</Text>
              <Text style={styles.hStatus}>
                {sending ? 'Checking your numbers…' : listening ? 'Listening…' : convTitle}
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Pressable onPress={() => setReadAloud(!readAloud)} style={styles.hBtn} hitSlop={8}>
              <Ionicons
                name={readAloud ? 'volume-high' : 'volume-mute-outline'}
                size={18}
                color={readAloud ? colors.mintDeep : colors.muted}
              />
            </Pressable>
            <Pressable onPress={startNewConversation} style={styles.hBtn} hitSlop={8}>
              <Ionicons name="create-outline" size={19} color={colors.ink} />
            </Pressable>
          </View>
        </View>

        {loading ? (
          <View style={styles.center}>
            <NemoMascot mood="thinking" size={110} />
            <ActivityIndicator color={colors.mint} style={{ marginTop: 12 }} />
          </View>
        ) : (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.messagesScroll}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.disclaimerPill}>
              <Ionicons name="shield-checkmark-outline" size={13} color={colors.mintDeep} style={{ marginRight: 5 }} />
              <Text style={styles.disclaimerText}>Grounded in your Nemo data · Educational only</Text>
            </View>

            {messages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <View key={m.id} style={[styles.msgRow, isUser ? styles.msgRight : styles.msgLeft]}>
                  <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAi]}>
                    <Text style={[styles.bubbleText, isUser && { color: '#FFFFFF' }]}>{m.content}</Text>
                    {!isUser && m.card ? <EmbeddedChatCard card={m.card} /> : null}
                  </View>
                  {!isUser ? (
                    <Text style={styles.aiCaption}>Nemo · based on your financial profile</Text>
                  ) : null}
                </View>
              );
            })}

            {sending ? (
              <View style={[styles.msgRow, styles.msgLeft]}>
                <View style={[styles.bubble, styles.bubbleAi, styles.typingBubble]}>
                  <ActivityIndicator size="small" color={colors.mint} />
                  <Text style={styles.typingText}>Thinking with your numbers…</Text>
                </View>
              </View>
            ) : null}

            {/* Contextual Quick Prompts */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.promptStrip}>
              {latestFollowups.map((p) => (
                <Pressable key={p} onPress={() => sendMessage(p)} style={styles.promptChip}>
                  <Text style={styles.promptText}>{p}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </ScrollView>
        )}

        {/* Composer */}
        <View style={[styles.composerBar, { marginBottom: Math.max(insets.bottom, 12) + 74 }]}>
          <Pressable
            onPress={toggleVoiceInput}
            style={[styles.micMini, listening && { backgroundColor: colors.coralSoft }]}
          >
            <Ionicons name={listening ? 'stop' : 'mic-outline'} size={20} color={listening ? colors.coral : colors.mintDeep} />
          </Pressable>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask Nemo about your money…"
            placeholderTextColor={colors.faint}
            style={styles.composerInput}
            onSubmitEditing={() => sendMessage()}
            returnKeyType="send"
          />
          <Pressable
            onPress={() => sendMessage()}
            disabled={!input.trim() || sending}
            style={[styles.sendBtn, (!input.trim() || sending) && { opacity: 0.45 }]}
          >
            <Ionicons name="arrow-up" size={20} color="#FFFFFF" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {/* Conversation History Modal */}
      <SheetModal visible={historyOpen} title="Conversations" onClose={() => setHistoryOpen(false)}>
        <Pressable onPress={startNewConversation} style={styles.newChatBtn}>
          <Ionicons name="add-circle" size={20} color={colors.mintDeep} />
          <Text style={styles.newChatText}>Start a new conversation</Text>
        </Pressable>

        {conversations.length > 0 ? (
          <View style={{ gap: 10 }}>
            {conversations.map((c) => {
              const active = c.id === activeConvId;
              return (
                <Card
                  key={c.id}
                  onPress={() => openConversation(c.id)}
                  style={[styles.histRow, active && { borderColor: colors.mint, backgroundColor: colors.surfaceTint }] as any}
                >
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.histTitle} numberOfLines={1}>{c.title}</Text>
                      {active ? <Badge label="Active" tone="mint" /> : null}
                    </View>
                    <Text style={styles.histPreview} numberOfLines={1}>{c.lastMessage || 'Empty conversation'}</Text>
                    <Text style={styles.histMeta}>{shortDate(c.updatedAt)} · {c.messageCount} messages</Text>
                  </View>
                  <Pressable onPress={() => deleteConversation(c.id)} hitSlop={10} style={styles.histDel}>
                    <Ionicons name="trash-outline" size={18} color={colors.coral} />
                  </Pressable>
                </Card>
              );
            })}
          </View>
        ) : (
          <EmptyState icon="chatbubbles-outline" title="No saved chats" body="Your conversations with Nemo will appear here." />
        )}
      </SheetModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: colors.borderLight,
  },
  hBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginHorizontal: 8,
  },
  hTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.ink,
  },
  hStatus: {
    fontFamily: fonts.semiBold,
    fontSize: 11.5,
    color: colors.muted,
    maxWidth: 150,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messagesScroll: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  disclaimerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.mintSoft,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
    marginBottom: 14,
  },
  disclaimerText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.mintDeep,
  },
  msgRow: {
    marginBottom: 12,
    maxWidth: '88%',
  },
  msgLeft: {
    alignSelf: 'flex-start',
  },
  msgRight: {
    alignSelf: 'flex-end',
  },
  bubble: {
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  bubbleAi: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 6,
    ...shadow.soft,
  },
  bubbleUser: {
    backgroundColor: colors.mint,
    borderBottomRightRadius: 6,
  },
  bubbleText: {
    fontFamily: fonts.semiBold,
    fontSize: 14.5,
    color: colors.ink,
    lineHeight: 21,
  },
  aiCaption: {
    fontFamily: fonts.semiBold,
    fontSize: 10.5,
    color: colors.faint,
    marginTop: 4,
    marginLeft: 6,
  },
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  typingText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.muted,
  },
  embedCard: {
    marginTop: 10,
    backgroundColor: colors.surfaceSoft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: 12,
  },
  embedHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  embedTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 12.5,
    color: colors.ink,
  },
  embedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  barLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  embedLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.inkSoft,
    flex: 1,
    marginRight: 8,
  },
  embedVal: {
    fontFamily: fonts.extraBold,
    fontSize: 12.5,
    color: colors.ink,
  },
  promptStrip: {
    gap: 8,
    paddingTop: 6,
    paddingBottom: 4,
  },
  promptChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: colors.mintBorder,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  promptText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.mintDeep,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    marginHorizontal: 14,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    ...shadow.card,
  },
  micMini: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.mintSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerInput: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.ink,
    paddingHorizontal: 10,
    paddingVertical: 6,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.mintSoft,
    borderWidth: 1,
    borderColor: colors.mintBorder,
    borderRadius: radius.lg,
    padding: 13,
    gap: 8,
    marginBottom: 14,
  },
  newChatText: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: colors.mintDeep,
  },
  histRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
  },
  histTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: colors.ink,
    flexShrink: 1,
  },
  histPreview: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.muted,
    marginTop: 2,
  },
  histMeta: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.faint,
    marginTop: 3,
  },
  histDel: {
    padding: 8,
  },
});
