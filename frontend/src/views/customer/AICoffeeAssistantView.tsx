import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography, shadows } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { BentoCard } from '../../components/BentoCard';
import { Badge } from '../../components/Badge';
import { AIModel } from '../../models/AIModel';
import { useAppDispatch } from '../../store';
import { addToCart } from '../../store/slices/menuSlice';
import { AICoffeeRecommendation } from '../../types';

interface Message {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  recommendation?: AICoffeeRecommendation;
}

const QUICK_MOODS: { label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { label: 'Cần tỉnh táo tập trung cao độ', icon: 'flash-outline' },
  { label: 'Thư giãn nhẹ nhàng, ít ngọt', icon: 'leaf-outline' },
  { label: 'Tìm cà phê đặc sản vị béo ngậy', icon: 'cafe-outline' },
  { label: 'Thanh mát giải nhiệt mùa hè', icon: 'sunny-outline' },
  { label: 'Thức uống kèm bánh ngọt hẹn hò', icon: 'restaurant-outline' },
];

export const AICoffeeAssistantView: React.FC<{ navigation: any }> = ({ navigation }) => {
  const dispatch = useAppDispatch();
  const responsive = useResponsive();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      sender: 'ai',
      text: 'Xin chào! Tôi là Trợ Lý Pam AI Sommelier. Hãy chia sẻ tâm trạng, sở thích vị giác hoặc nhu cầu lúc này của bạn để tôi gợi ý món phù hợp nhất nhé!',
    },
  ]);

  const handleSend = async (userPrompt: string) => {
    const prompt = userPrompt || inputText;
    if (!prompt.trim()) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      sender: 'user',
      text: prompt,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setLoading(true);

    try {
      const rec = await AIModel.getRecommendation(prompt);
      const aiMsg: Message = {
        id: (Date.now() + 1).toString(),
        sender: 'ai',
        text: rec.moodAnalysis,
        recommendation: rec,
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch {
      const errorMsg: Message = {
        id: (Date.now() + 1).toString(),
        sender: 'ai',
        text: 'Rất tiếc, Pam AI tạm thời chưa thể kết nối. Bạn hãy thử chọn lại từ các gợi ý tâm trạng bên dưới nhé!',
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handlePickDrink = (drinkName: string, price: number, menuItemId?: number) => {
    dispatch(
      addToCart({
        menuItemId: menuItemId ?? Date.now(),
        name: drinkName,
        price,
        quantity: 1,
      })
    );
    navigation.navigate('Booking');
  };

  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      {/* Header */}
      <View
        style={[
          styles.headerOuter,
          { paddingTop: Math.max(insets.top, 16) + spacing.xs },
        ]}
      >
        <View style={[styles.header, { paddingHorizontal: responsive.horizontalPadding }, responsive.pageContainerStyle]}>
          <View style={styles.headerLeft}>
            <View style={styles.sparkleWrap}>
              <Ionicons name="sparkles" size={20} color={colors.primaryDark} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle} accessibilityRole="header">Pam AI Coffee Sommelier</Text>
              <Text style={styles.headerSub}>Tư vấn thức uống thông minh theo cảm xúc</Text>
            </View>
          </View>
          <Badge label="AI BASIC" variant="amber" />
        </View>
      </View>

      {/* Messages Feed */}
      <ScrollView
        ref={scrollRef}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        contentContainerStyle={[
          styles.messagesScroll,
          { paddingHorizontal: responsive.horizontalPadding },
          responsive.pageContainerStyle,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {messages.map((msg) => (
          <View
            key={msg.id}
            style={[styles.msgWrapper, msg.sender === 'user' ? styles.msgUser : styles.msgAI]}
          >
            {msg.sender === 'ai' ? (
              <View style={styles.aiBubbleContainer}>
                <View style={styles.aiAvatar}>
                  <Ionicons name="sparkles" size={14} color={colors.textInverse} />
                </View>
                <View style={styles.aiBubble}>
                  <Text style={styles.aiBubbleText}>{msg.text || 'Pam AI gợi ý đồ uống dành cho bạn:'}</Text>

                  {/* Recommendation Card */}
                  {msg.recommendation && (
                    <View style={styles.recContainer}>
                      <Text style={styles.recHeading}>Gợi ý từ Barista cho bạn:</Text>
                      {(msg.recommendation.recommendedDrinks || []).map((drink, i) => (
                        <BentoCard key={drink.id || i} variant="elevated" padding="md" style={styles.recDrinkCard}>
                          <View style={styles.recDrinkHeader}>
                            <Text style={styles.recDrinkName}>{drink.name}</Text>
                            <Text style={styles.recDrinkPrice}>
                              {(drink.price || 0).toLocaleString('vi-VN')} đ
                            </Text>
                          </View>
                          {drink.reason ? (
                            <Text style={styles.recDrinkReason}>{drink.reason}</Text>
                          ) : null}

                          <View style={styles.flavorRow}>
                            {(drink.flavorNotes || []).map((note, idx) => (
                              <View key={idx} style={styles.flavorBadge}>
                                <Text style={styles.flavorText}>{note}</Text>
                              </View>
                            ))}
                            {drink.suggestedSweetness ? (
                              <View style={styles.sweetnessBadge}>
                                <Text style={styles.sweetnessText}>{drink.suggestedSweetness}</Text>
                              </View>
                            ) : null}
                          </View>

                          <AnimatedScaleButton
                            onPress={() => handlePickDrink(drink.name, drink.price || 0, drink.id)}
                            style={styles.pickDrinkBtn}
                            accessibilityLabel={`Đặt bàn chọn món ${drink.name}`}
                          >
                            <Ionicons name="add-circle-outline" size={16} color={colors.textInverse} />
                            <Text style={styles.pickDrinkBtnText}>Đặt Bàn Chọn Món Này</Text>
                          </AnimatedScaleButton>
                        </BentoCard>
                      ))}

                      {msg.recommendation.baristaTip ? (
                        <View style={styles.tipBox}>
                          <Ionicons name="bulb-outline" size={16} color={colors.primaryDark} />
                          <Text style={styles.tipText}>
                            <Text style={{ fontWeight: '700' }}>Lời khuyên Barista: </Text>
                            {msg.recommendation.baristaTip}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  )}
                </View>
              </View>
            ) : (
              <View style={styles.userBubble}>
                <Text style={styles.userBubbleText}>{msg.text}</Text>
              </View>
            )}
          </View>
        ))}

        {loading && (
          <View style={styles.loadingBubble}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingText}>Pam AI đang cảm thụ và pha chế gợi ý...</Text>
          </View>
        )}
      </ScrollView>

      {/* Quick Mood Chips */}
      <View style={styles.quickMoodContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.moodScroll,
            { paddingHorizontal: responsive.horizontalPadding },
            responsive.pageContainerStyle,
          ]}
        >
          {QUICK_MOODS.map((mood, idx) => (
            <AnimatedScaleButton
              key={idx}
              onPress={() => handleSend(mood.label)}
              style={styles.moodChip}
              disabled={loading}
              accessibilityLabel={`Gợi ý theo tâm trạng: ${mood.label}`}
            >
              <Ionicons name={mood.icon} size={15} color={colors.primaryDark} />
              <Text style={styles.moodChipText}>{mood.label}</Text>
            </AnimatedScaleButton>
          ))}
        </ScrollView>
      </View>

      {/* Input Box */}
      <View style={styles.inputAreaOuter}>
        <View
          style={[
            styles.inputArea,
            {
              paddingHorizontal: responsive.horizontalPadding,
              paddingBottom: Math.max(insets.bottom, spacing.md),
            },
            responsive.pageContainerStyle,
          ]}
        >
          <TextInput
            style={styles.input}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Nói với Pam AI tâm trạng hoặc món bạn muốn..."
            placeholderTextColor={colors.textMuted}
            onSubmitEditing={() => handleSend(inputText)}
            accessibilityLabel="Nhập tâm trạng hoặc loại đồ uống bạn muốn"
          />
          <AnimatedScaleButton
            onPress={() => handleSend(inputText)}
            style={styles.sendBtn}
            disabled={loading || !inputText.trim()}
            accessibilityLabel="Gửi yêu cầu tư vấn tới Pam AI"
          >
            <Ionicons name="send" size={18} color={colors.textInverse} />
          </AnimatedScaleButton>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerOuter: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  sparkleWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...typography.h3,
    fontWeight: '800',
  },
  headerSub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  messagesScroll: {
    paddingVertical: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  msgWrapper: {
    marginBottom: spacing.md,
  },
  msgAI: {
    alignItems: 'flex-start',
  },
  msgUser: {
    alignItems: 'flex-end',
  },
  aiBubbleContainer: {
    flexDirection: 'row',
    gap: spacing.xs,
    maxWidth: '92%',
  },
  aiAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  aiBubble: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    ...shadows.soft,
  },
  aiBubbleText: {
    ...typography.body,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  userBubble: {
    backgroundColor: colors.espresso,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    maxWidth: '80%',
  },
  userBubbleText: {
    ...typography.body,
    color: colors.textInverse,
  },
  recContainer: {
    marginTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  recHeading: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.primaryDark,
    marginBottom: spacing.xs,
  },
  recDrinkCard: {
    marginVertical: spacing.xs,
    borderRadius: radius.md,
  },
  recDrinkHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  recDrinkName: {
    ...typography.bodyLarge,
    fontWeight: '800',
    color: colors.espresso,
    flex: 1,
  },
  recDrinkPrice: {
    ...typography.bodyLarge,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  recDrinkReason: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginTop: 4,
    lineHeight: 20,
  },
  flavorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginVertical: spacing.xs,
  },
  flavorBadge: {
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  flavorText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  sweetnessBadge: {
    backgroundColor: colors.primarySubtle,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  sweetnessText: {
    ...typography.caption,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  pickDrinkBtn: {
    backgroundColor: colors.primary,
    minHeight: 44,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  pickDrinkBtnText: {
    ...typography.bodySmall,
    color: colors.textInverse,
    fontWeight: '700',
  },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    backgroundColor: colors.primarySubtle,
    padding: spacing.sm,
    borderRadius: radius.sm,
    marginTop: spacing.sm,
  },
  tipText: {
    ...typography.caption,
    color: colors.espresso,
    flex: 1,
    lineHeight: 18,
  },
  loadingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.sm,
  },
  loadingText: {
    ...typography.caption,
    color: colors.textMuted,
    fontStyle: 'italic',
  },
  quickMoodContainer: {
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  moodScroll: {
    gap: spacing.sm,
  },
  moodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  moodChipText: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  inputAreaOuter: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  inputArea: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  input: {
    flex: 1,
    minHeight: 48,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.full,
    paddingHorizontal: spacing.lg,
    ...typography.body,
    color: colors.textPrimary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.soft,
  },
});

export default AICoffeeAssistantView;

