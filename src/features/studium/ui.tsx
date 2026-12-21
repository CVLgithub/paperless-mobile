import React, { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, GlassCircleButton, GlassSurface, Icon, StatusBadge, Text, TextField, type StatusTone } from '../../components';
import { selection } from '../../lib/haptics';
import { STUDIUM_HINT_SHORT, STUDIUM_STATUS_LABELS, type StudiumEventStatus, type StudiumHint } from '../../studium/types';
import { statusIcon } from '../../studium/utils';
import { useTaxonomy } from '../../state/TaxonomyContext';
import { useTheme } from '../../theme';
import { dayKeyToInput, inputToDayKey } from './logic';

// ---------------------------------------------------------------------------
// Chips & small pieces
// ---------------------------------------------------------------------------

export function statusTone(status: StudiumEventStatus): StatusTone {
  if (status === 'documented') return 'success';
  if (status === 'gap') return 'warn';
  if (status === 'pending') return 'accent';
  return 'neutral';
}

/** Status capsule of an event (`Lücke`, `Dokumentiert` …). */
export function StatusChip({ status, style }: { status: StudiumEventStatus; style?: StyleProp<ViewStyle> }) {
  return <StatusBadge label={STUDIUM_STATUS_LABELS[status]} tone={statusTone(status)} icon={statusIcon(status)} style={style} />;
}

/** Amber chip of an active hint (`Datum weicht ab` …). */
export function HintChip({ hint }: { hint: StudiumHint }) {
  return <StatusBadge label={STUDIUM_HINT_SHORT[hint]} tone="warn" icon="warning" />;
}

/** Document type of an assigned document; accent + check icon when it counts as the note. */
export function DocTypeChip({ typeId, isNote }: { typeId: number | null; isNote: boolean }) {
  const { documentTypeById } = useTaxonomy();
  const { colors, radius, space } = useTheme();
  if (typeId === null) return null;
  const name = documentTypeById(typeId)?.name ?? '…';
  const bg = isNote ? colors.accentSoft : colors.pill;
  const fg = isNote ? colors.accent : colors.textSecondary;
  return (
    <View
      accessible
      accessibilityLabel={isNote ? `${name}, zählt als Mitschrift` : name}
      style={[styles.docTypeChip, { backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: space.xs }]}
    >
      {isNote ? <Icon name="check" size={10} rawColor={fg} weight="bold" /> : null}
      <Text variant="caption2" rawColor={fg} weight="600" numberOfLines={1} style={styles.shrink}>
        {name}
      </Text>
    </View>
  );
}

export function ColorDot({ color, size = 10 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

/** Wrapping row with gaps (chips, buttons). */
export function Row({ children, gap, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  const { space } = useTheme();
  return <View style={[styles.wrapRow, { gap: gap ?? space.xs }, style]}>{children}</View>;
}

/** Surface card of the Studium screens. */
export function Card({ children, style, accent }: { children: ReactNode; style?: StyleProp<ViewStyle>; accent?: string }) {
  const { colors, radius, space, isDark } = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderRadius: radius.card,
          borderCurve: 'continuous',
          borderWidth: isDark ? 0 : StyleSheet.hairlineWidth,
          borderColor: colors.borderSubtle,
          padding: space.md,
          gap: space.sm,
          overflow: 'hidden',
        },
        accent ? { borderLeftWidth: 3, borderLeftColor: accent } : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Pressable text link in the accent colour. */
export function LinkText({
  label,
  onPress,
  icon,
  numberOfLines = 2,
  variant = 'subheadline',
}: {
  label: string;
  onPress: () => void;
  icon?: string;
  numberOfLines?: number;
  variant?: 'subheadline' | 'footnote' | 'body' | 'headline';
}) {
  const { space } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="link"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.row, { gap: space.xxs + 2, opacity: pressed ? 0.6 : 1 }]}
    >
      {icon ? <Icon name={icon} size={14} color="accent" /> : null}
      <Text variant={variant} color="accent" weight="600" numberOfLines={numberOfLines} style={styles.shrink}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Loading / error / empty line inside a card or list. */
export function InlineState({
  loading = false,
  error,
  message,
  onRetry,
  icon,
}: {
  loading?: boolean;
  error?: string | null;
  message?: string;
  onRetry?: () => void;
  icon?: string;
}) {
  const { colors, space } = useTheme();
  return (
    <View style={[styles.state, { gap: space.xs, paddingVertical: space.md }]}>
      <View style={[styles.row, { gap: space.xs }]}>
        {loading ? <ActivityIndicator size="small" color={colors.textSecondary} /> : null}
        {!loading && icon ? <Icon name={icon} size={16} color={error ? 'danger' : 'textSecondary'} /> : null}
        <Text variant="subheadline" color={error ? 'danger' : 'textSecondary'} align="center" style={styles.shrink}>
          {error ?? message ?? ''}
        </Text>
      </View>
      {error && onRetry ? <Button label="Erneut versuchen" variant="secondary" size="small" onPress={onRetry} /> : null}
    </View>
  );
}

/** Thin progress bar (bulk actions). */
export function ProgressBar({ value, max }: { value: number; max: number }) {
  const { colors, radius } = useTheme();
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max, now: value }}
      style={{ height: 6, borderRadius: radius.pill, backgroundColor: colors.subtle, overflow: 'hidden' }}
    >
      <View style={{ width: `${ratio * 100}%`, height: '100%', backgroundColor: colors.accent, borderRadius: radius.pill }} />
    </View>
  );
}

/** Label + value line of an info block (`Wann`, `Ort`, `Nummer`). */
export function InfoLine({ label, value }: { label: string; value: string }) {
  const { space } = useTheme();
  return (
    <View style={[styles.row, { gap: space.sm, alignItems: 'flex-start' }]}>
      <Text variant="footnote" color="textSecondary" weight="600" style={{ width: 70 }}>
        {label}
      </Text>
      <Text variant="subheadline" style={styles.shrink} selectable>
        {value}
      </Text>
    </View>
  );
}

/** Small uppercase caption above a group of controls. */
export function FieldLabel({ children }: { children: string }) {
  return (
    <Text variant="footnote" color="textSecondary" weight="600">
      {children}
    </Text>
  );
}

/** Toggle pill (multi-select chips in forms and filters). */
export function TogglePill({
  label,
  selected,
  onPress,
  disabled = false,
  dotColor,
  trailing,
}: {
  label: string;
  selected: boolean;
  onPress?: () => void;
  disabled?: boolean;
  dotColor?: string;
  trailing?: ReactNode;
}) {
  const { colors, radius, space, motion } = useTheme();
  return (
    <Pressable
      onPress={
        onPress && !disabled
          ? () => {
              selection();
              onPress();
            }
          : undefined
      }
      disabled={disabled || !onPress}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: 32,
          paddingHorizontal: space.sm,
          gap: space.xxs + 2,
          borderRadius: radius.pill,
          backgroundColor: selected ? colors.accentSoft : colors.pill,
          borderWidth: 1,
          borderColor: selected ? colors.accentRing : colors.transparent,
          opacity: disabled ? motion.disabledOpacity : pressed ? 0.7 : 1,
        },
      ]}
    >
      {dotColor ? <ColorDot color={dotColor} size={8} /> : null}
      {selected ? <Icon name="check" size={12} color="accent" weight="bold" /> : null}
      <Text variant="footnote" weight="600" color={selected ? 'accent' : 'text'} numberOfLines={1}>
        {label}
      </Text>
      {trailing}
    </Pressable>
  );
}

/** Small capsule button whose label may wrap (suggestions with long event names). */
export function WrapButton({
  label,
  note,
  onPress,
  primary = false,
  disabled = false,
}: {
  label: string;
  /** muted addition (`hat schon Mitschrift`) */
  note?: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  const { colors, radius, space, motion } = useTheme();
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={note ? `${label}, ${note}` : label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        {
          alignSelf: 'flex-start',
          maxWidth: '100%',
          minHeight: 34,
          justifyContent: 'center',
          paddingHorizontal: space.sm,
          paddingVertical: space.xxs + 2,
          borderRadius: radius.lg,
          borderCurve: 'continuous',
          backgroundColor: primary ? colors.accent : pressed ? colors.pillHover : colors.pill,
          opacity: disabled ? motion.disabledOpacity : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text variant="footnote" weight="600" color={primary ? 'onAccent' : 'text'}>
        {label}
        {note ? (
          <Text variant="footnote" color={primary ? 'onAccent' : 'textSecondary'} weight="400">
            {` · ${note}`}
          </Text>
        ) : null}
      </Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Select field + option sheet
// ---------------------------------------------------------------------------

export interface PickerOption<T extends string | number> {
  value: T;
  label: string;
  subtitle?: string;
  dotColor?: string;
  /** group heading shown above the first option of a section */
  section?: string;
}

/** Button that shows the current choice and opens an `OptionSheet`. */
export function SelectField({
  label,
  value,
  placeholder = 'Alle',
  onPress,
  disabled = false,
  dotColor,
  style,
}: {
  label?: string;
  value: string | null;
  placeholder?: string;
  onPress: () => void;
  disabled?: boolean;
  dotColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, radius, space, motion } = useTheme();
  return (
    <View style={[{ gap: space.xxs }, style]}>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <Pressable
        onPress={disabled ? undefined : onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${label ? `${label}: ` : ''}${value ?? placeholder}`}
        style={({ pressed }) => [
          styles.row,
          {
            minHeight: 40,
            paddingHorizontal: space.sm,
            gap: space.xs,
            borderRadius: radius.sm,
            borderCurve: 'continuous',
            backgroundColor: pressed ? colors.surfaceHover : colors.surface,
            borderWidth: StyleSheet.hairlineWidth * 2,
            borderColor: colors.borderMedium,
            opacity: disabled ? motion.disabledOpacity : 1,
          },
        ]}
      >
        {dotColor ? <ColorDot color={dotColor} size={9} /> : null}
        <Text variant="subheadline" color={value ? 'text' : 'textSecondary'} numberOfLines={1} style={styles.flex}>
          {value ?? placeholder}
        </Text>
        <Icon name="chevronDown" size={12} color="textTertiary" weight="semibold" />
      </Pressable>
    </View>
  );
}

/**
 * Page sheet listing options (single or multiple choice). Single choice
 * closes on tap; multiple choice toggles and closes with "Fertig".
 */
export function OptionSheet<T extends string | number>({
  visible,
  title,
  options,
  selected,
  onSelect,
  onClose,
  multiple = false,
  emptyText = 'Keine Einträge.',
}: {
  visible: boolean;
  title: string;
  options: PickerOption<T>[];
  /** single: the chosen value; multiple: the chosen values */
  selected: T | null | readonly T[];
  onSelect: (value: T) => void;
  onClose: () => void;
  multiple?: boolean;
  emptyText?: string;
}) {
  const { colors, space } = useTheme();
  const isSelected = (value: T) => (Array.isArray(selected) ? (selected as readonly T[]).includes(value) : selected === value);
  return (
    <PageModal visible={visible} title={title} onClose={onClose} closeLabel={multiple ? 'Fertig' : 'Schließen'}>
      {options.length === 0 ? <InlineState message={emptyText} /> : null}
      <View style={{ gap: 0 }}>
        {options.map((option, index) => {
          const showSection = option.section !== undefined && option.section !== options[index - 1]?.section;
          const active = isSelected(option.value);
          return (
            <View key={`${String(option.value)}-${index}`}>
              {showSection ? (
                <Text variant="footnote" color="textSecondary" weight="600" style={{ marginTop: space.md, marginBottom: space.xxs }}>
                  {option.section}
                </Text>
              ) : null}
              <Pressable
                onPress={() => {
                  selection();
                  onSelect(option.value);
                  if (!multiple) onClose();
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={option.label}
                style={({ pressed }) => [
                  styles.row,
                  {
                    minHeight: 48,
                    gap: space.sm,
                    paddingVertical: space.xs,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: colors.separator,
                    opacity: pressed ? 0.6 : 1,
                  },
                ]}
              >
                {option.dotColor ? <ColorDot color={option.dotColor} /> : null}
                <View style={styles.flex}>
                  <Text variant="body" numberOfLines={2} weight={active ? '600' : '400'}>
                    {option.label}
                  </Text>
                  {option.subtitle ? (
                    <Text variant="footnote" color="textSecondary" numberOfLines={2}>
                      {option.subtitle}
                    </Text>
                  ) : null}
                </View>
                {active ? <Icon name="check" size={17} color="accent" weight="semibold" /> : null}
              </Pressable>
            </View>
          );
        })}
      </View>
    </PageModal>
  );
}

// ---------------------------------------------------------------------------
// Modals
// ---------------------------------------------------------------------------

/**
 * Page sheet (iOS) / full screen modal with a title bar. Used for editors,
 * filters and pickers that need more room than a card.
 */
export function PageModal({
  visible,
  title,
  subtitle,
  onClose,
  closeLabel = 'Schließen',
  trailing,
  footer,
  children,
  dismissible = true,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  closeLabel?: string;
  /** primary action in the title bar */
  trailing?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  /** `false` blocks the close button and swipe-down (running jobs) */
  dismissible?: boolean;
}) {
  const { colors, space } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={dismissible ? onClose : () => {}}
      allowSwipeDismissal={dismissible}
    >
      <View style={[styles.flex, { backgroundColor: colors.sheetBase }]}>
        <View style={[styles.row, { paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.sm, gap: space.sm }]}>
          <View style={styles.flex}>
            <Text variant="headline" numberOfLines={2} accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? (
              <Text variant="footnote" color="textSecondary" numberOfLines={2}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {trailing}
          <GlassCircleButton icon="close" size={36} onPress={onClose} accessibilityLabel={closeLabel} disabled={!dismissible} />
        </View>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={{ paddingHorizontal: space.md, paddingBottom: footer ? space.md : insets.bottom + space.lg, gap: space.md }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {children}
        </ScrollView>
        {footer ? (
          <View
            style={{
              paddingHorizontal: space.md,
              paddingTop: space.sm,
              paddingBottom: Math.max(insets.bottom, space.md),
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: colors.separator,
              gap: space.xs,
            }}
          >
            {footer}
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

export interface CardModalAction {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'soft' | 'destructive' | 'plain';
  disabled?: boolean;
  loading?: boolean;
}

/** Centred glass card with free content and stacked actions (questions, progress). */
export function CardModal({
  visible,
  title,
  children,
  actions,
  onClose,
  dismissible = true,
}: {
  visible: boolean;
  title: string;
  children?: ReactNode;
  actions: CardModalAction[];
  onClose: () => void;
  dismissible?: boolean;
}) {
  const { colors, radius, space } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={dismissible ? onClose : () => {}} statusBarTranslucent>
      <Pressable
        style={[styles.scrim, { backgroundColor: colors.scrim, padding: space.lg }]}
        onPress={dismissible ? onClose : undefined}
        accessibilityLabel="Schließen"
      >
        <Pressable onPress={() => {}} style={styles.cardWrap}>
          <GlassSurface radius={radius.xl} solidFallbackColor={colors.surface} style={{ padding: space.lg, gap: space.sm, maxHeight: '100%' }}>
            <Text variant="headline" align="center" accessibilityRole="header">
              {title}
            </Text>
            <ScrollView style={styles.modalBody} contentContainerStyle={{ gap: space.sm }}>
              {children}
            </ScrollView>
            <View style={{ gap: space.xs, marginTop: space.xs }}>
              {actions.map((action) => (
                <Button
                  key={action.label}
                  label={action.label}
                  variant={action.variant ?? 'secondary'}
                  onPress={action.onPress}
                  disabled={action.disabled}
                  loading={action.loading}
                  fullWidth
                />
              ))}
            </View>
          </GlassSurface>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Date input
// ---------------------------------------------------------------------------

/**
 * Date as text (`TT.MM.JJJJ`): reports a day key (`YYYY-MM-DD`) or `''` when
 * empty. Invalid input is shown as an error and not reported.
 */
export function DateField({
  label,
  value,
  onChange,
  disabled = false,
  allowEmpty = true,
  style,
}: {
  label: string;
  /** day key or '' */
  value: string;
  onChange: (key: string) => void;
  disabled?: boolean;
  allowEmpty?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const [text, setText] = useState(() => dayKeyToInput(value));
  const [lastValue, setLastValue] = useState(value);
  // adopt changes from outside (reset) while keeping the user's typing otherwise
  if (value !== lastValue) {
    setLastValue(value);
    if (inputToDayKey(text) !== value) setText(dayKeyToInput(value));
  }
  const parsed = inputToDayKey(text);
  const invalid = parsed === null || (!allowEmpty && parsed === '');
  return (
    <TextField
      label={label}
      value={text}
      editable={!disabled}
      placeholder="TT.MM.JJJJ"
      keyboardType="numbers-and-punctuation"
      autoCorrect={false}
      onChangeText={(next) => {
        setText(next);
        const key = inputToDayKey(next);
        if (key !== null && (allowEmpty || key !== '')) {
          setLastValue(key);
          onChange(key);
        }
      }}
      error={invalid && text.trim() !== ''}
      hint={invalid && text.trim() !== '' ? 'Datum als TT.MM.JJJJ eingeben.' : undefined}
      style={style}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  state: { alignItems: 'center', justifyContent: 'center' },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  cardWrap: { width: '100%', maxWidth: 420, maxHeight: '85%' },
  modalBody: { flexGrow: 0 },
  docTypeChip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', height: 20, gap: 3, maxWidth: '100%' },
});
