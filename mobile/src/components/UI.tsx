import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { colors, fonts, radius, shadow } from '../theme';

export function Card({
  children,
  style,
  soft = false,
  onPress,
}: {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  soft?: boolean;
  onPress?: () => void;
}) {
  const baseStyle = [styles.card, soft ? styles.cardSoft : shadow.soft, style];
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [baseStyle, pressed && { opacity: 0.92, transform: [{ scale: 0.99 }] }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={baseStyle}>{children}</View>;
}

export function PillButton({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  style,
  small = false,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'dark';
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  small?: boolean;
}) {
  const bg =
    variant === 'primary'
      ? colors.mint
      : variant === 'secondary'
        ? colors.mintSoft
        : variant === 'danger'
          ? colors.coralSoft
          : variant === 'dark'
            ? colors.ink
            : '#FFFFFF';
  const textColor =
    variant === 'primary' || variant === 'dark'
      ? '#FFFFFF'
      : variant === 'secondary'
        ? colors.mintDeep
        : variant === 'danger'
          ? colors.coral
          : colors.ink;
  const borderColor =
    variant === 'outline' ? colors.border : variant === 'secondary' ? colors.mintBorder : 'transparent';

  return (
    <Pressable
      disabled={disabled || loading}
      onPress={() => {
        if (Platform.OS !== 'web') {
          Haptics.selectionAsync().catch(() => {});
        }
        onPress();
      }}
      style={({ pressed }) => [
        styles.btn,
        small && styles.btnSmall,
        { backgroundColor: bg, borderColor, borderWidth: variant === 'outline' || variant === 'secondary' ? 1 : 0 },
        variant === 'primary' && shadow.mint,
        (disabled || loading) && { opacity: 0.55 },
        pressed && !disabled && { transform: [{ scale: 0.98 }] },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} size="small" />
      ) : (
        <View style={styles.btnInner}>
          {icon ? <Ionicons name={icon} size={small ? 15 : 18} color={textColor} style={{ marginRight: 6 }} /> : null}
          <Text style={[styles.btnLabel, small && { fontSize: 13 }, { color: textColor }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function ProvenancePill({ type }: { type: 'actual' | 'statement' | 'estimate' }) {
  const meta =
    type === 'statement'
      ? { label: 'STATEMENT DATA', bg: colors.mintSoft, fg: colors.mintDeep, icon: 'document-text-outline' as const }
      : type === 'actual'
        ? { label: 'LOGGED ACTUAL', bg: colors.greenSoft, fg: '#15803D', icon: 'checkmark-circle-outline' as const }
        : { label: 'ESTIMATE · YOUR INPUT', bg: colors.goldSoft, fg: '#9A6700', icon: 'create-outline' as const };
  return (
    <View style={[styles.pill, { backgroundColor: meta.bg }]}>
      <Ionicons name={meta.icon} size={11} color={meta.fg} style={{ marginRight: 4 }} />
      <Text style={[styles.pillText, { color: meta.fg }]}>{meta.label}</Text>
    </View>
  );
}

export function Badge({
  label,
  tone = 'mint',
  style,
}: {
  label: string;
  tone?: 'mint' | 'gold' | 'coral' | 'lavender' | 'neutral';
  style?: ViewStyle;
}) {
  const map = {
    mint: { bg: colors.mintSoft, fg: colors.mintDeep },
    gold: { bg: colors.goldSoft, fg: '#9A6700' },
    coral: { bg: colors.coralSoft, fg: colors.coral },
    lavender: { bg: colors.lavenderSoft, fg: colors.lavender },
    neutral: { bg: colors.surfaceSoft, fg: colors.inkSoft },
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: map.bg }, style]}>
      <Text style={[styles.badgeText, { color: map.fg }]}>{label}</Text>
    </View>
  );
}

export function InputField({
  label,
  prefix,
  error,
  rightIcon,
  onRightPress,
  containerStyle,
  ...props
}: TextInputProps & {
  label?: string;
  prefix?: string;
  error?: string;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  onRightPress?: () => void;
  containerStyle?: ViewStyle;
}) {
  return (
    <View style={[{ marginBottom: 14 }, containerStyle]}>
      {label ? <Text style={styles.inputLabel}>{label}</Text> : null}
      <View style={[styles.inputWrap, error ? { borderColor: colors.coral } : null]}>
        {prefix ? <Text style={styles.inputPrefix}>{prefix}</Text> : null}
        <TextInput
          placeholderTextColor={colors.faint}
          style={[styles.input, props.multiline && { minHeight: 84, textAlignVertical: 'top', paddingTop: 12 }]}
          {...props}
        />
        {rightIcon ? (
          <Pressable onPress={onRightPress} hitSlop={10} style={{ paddingLeft: 8 }}>
            <Ionicons name={rightIcon} size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.inputError}>{error}</Text> : null}
    </View>
  );
}

export function SectionHeader({
  title,
  actionLabel,
  onAction,
  subtitle,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.secRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.secTitle}>{title}</Text>
        {subtitle ? <Text style={styles.secSub}>{subtitle}</Text> : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={styles.secAction}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  actionLabel,
  onAction,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.emptyWrap}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={28} color={colors.mintDeep} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
      {actionLabel && onAction ? (
        <PillButton label={actionLabel} onPress={onAction} small style={{ marginTop: 14 }} />
      ) : null}
    </View>
  );
}

export function SheetModal({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const isWideWeb = Platform.OS === 'web';
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable style={styles.modalBackdrop} onPress={onClose} />
        <View style={[styles.modalSheet, isWideWeb && styles.modalSheetWeb]}>
          <View style={styles.modalHandle} />
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{title}</Text>
            <Pressable onPress={onClose} style={styles.modalClose} hitSlop={8}>
              <Ionicons name="close" size={20} color={colors.inkSoft} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function ToastBar({ message, tone }: { message: string; tone: 'mint' | 'coral' | 'gold' | 'ink' }) {
  const insets = useSafeAreaInsets();
  const bg =
    tone === 'mint'
      ? colors.mintDeep
      : tone === 'coral'
        ? colors.coral
        : tone === 'gold'
          ? '#B7791F'
          : colors.ink;
  return (
    <View pointerEvents="none" style={[styles.toastWrap, { top: Math.max(insets.top + 10, 16) }]}>
      <View style={[styles.toastBox, { backgroundColor: bg }]}>
        <Text style={styles.toastText}>{message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  cardSoft: {
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
  },
  btn: {
    borderRadius: radius.pill,
    paddingVertical: 15,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSmall: {
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  btnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnLabel: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  pillText: {
    fontFamily: fonts.extraBold,
    fontSize: 10,
    letterSpacing: 0.4,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
  },
  inputLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.inkSoft,
    marginBottom: 6,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    minHeight: 50,
  },
  inputPrefix: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.inkSoft,
    marginRight: 6,
  },
  input: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.ink,
    paddingVertical: 12,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  inputError: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.coral,
    marginTop: 5,
  },
  secRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    marginTop: 6,
  },
  secTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
    color: colors.ink,
  },
  secSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
    marginTop: 1,
  },
  secAction: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.mintDeep,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.mintSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.ink,
  },
  emptyBody: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 19,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(20, 32, 36, 0.36)',
  },
  modalSheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    maxHeight: '88%',
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  modalSheetWeb: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
  },
  modalHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 19,
    color: colors.ink,
  },
  modalClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastWrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 9999,
  },
  toastBox: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: radius.pill,
    ...shadow.card,
  },
  toastText: {
    color: '#FFFFFF',
    fontFamily: fonts.bold,
    fontSize: 13,
    textAlign: 'center',
  },
});
