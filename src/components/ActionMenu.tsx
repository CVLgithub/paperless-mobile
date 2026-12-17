import React, { useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { MenuView, type NativeActionEvent } from '@expo/ui/community/menu';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { selection } from '../lib/haptics';
import { MENU_EDGE, placeMenu, type MenuAnchor } from '../lib/menuPlacement';
import { buildNativeMenu, groupMenuEntries } from '../lib/menuTree';
import { resolveSfSymbol, useTheme, type IconName } from '../theme';
import { GlassCircleButton } from './GlassSurface';
import { Icon } from './Icon';
import { Text } from './Text';

/** One entry of an `ActionMenu`. */
export interface MenuAction {
  label: string;
  /** red, e.g. "In den Papierkorb" */
  destructive?: boolean;
  disabled?: boolean;
  /** checkmark for the current choice (sort order, view mode); entries with `checked` set form one group */
  checked?: boolean;
  /** SF Symbol of the entry (iOS and web; Android menus show text only) */
  icon?: IconName;
  onPress: () => void;
}

export interface ActionMenuOptions {
  /** small header above the entries */
  title?: string;
  /** second header line (iOS: below the title) */
  message?: string;
  /** falsy entries are dropped, so actions can be listed conditionally */
  actions: (MenuAction | null | false | undefined)[];
}

export interface ActionMenuProps extends ActionMenuOptions {
  /** open on long press (iOS context menu) instead of a tap; the trigger keeps its own taps */
  openOnLongPress?: boolean;
  style?: StyleProp<ViewStyle>;
  /** the trigger; for tap menus it is display only, the menu takes the tap */
  children: ReactNode;
}

const isAction = (action: MenuAction | null | false | undefined): action is MenuAction => Boolean(action);

/**
 * Native menu at its trigger: SwiftUI `Menu` / `ContextMenu` on iOS (the system
 * pull-down menu with SF Symbols, checkmarks and red destructive entries),
 * Material 3 dropdown on Android, both via `@expo/ui/community/menu` (part of
 * Expo Go). Entries are grouped by kind: plain actions, choices (`checked`
 * set) and destructive actions get separators between them.
 *
 * ```tsx
 * <ActionMenu title="Suchen in …" actions={[{ label: 'Titel', checked: true, onPress }]}>
 *   <Chip label="Titel" icon="chevronDown" />
 * </ActionMenu>
 * ```
 */
export function ActionMenu({ actions: maybeActions, title, message, openOnLongPress = false, style, children }: ActionMenuProps) {
  const { mode } = useTheme();
  const actions = maybeActions.filter(isAction);

  if (actions.length === 0) return <View style={style}>{children}</View>;
  if (Platform.OS === 'web') {
    return (
      <WebActionMenu actions={actions} title={title} message={message} openOnLongPress={openOnLongPress} style={style}>
        {children}
      </WebActionMenu>
    );
  }

  const header = [title, message].filter(Boolean).join('\n') || undefined;
  const onPressAction = ({ nativeEvent }: NativeActionEvent) => actions[Number(nativeEvent.event)]?.onPress();
  return (
    <MenuView
      actions={buildNativeMenu(actions, header, resolveSfSymbol)}
      onPressAction={onPressAction}
      shouldOpenOnLongPress={openOnLongPress}
      colorScheme={mode}
      style={style}
    >
      {/* a tap menu owns the tap: touchables in the trigger must not swallow it */}
      {openOnLongPress ? children : <View pointerEvents="none">{children}</View>}
    </MenuView>
  );
}

/** Glass "…" button that opens a native `ActionMenu` (the standard overflow button of headers and cards). */
export function ActionMenuButton({
  actions,
  title,
  message,
  icon = 'more',
  size = 44,
  accessibilityLabel = 'Weitere Aktionen',
  badge,
  style,
}: ActionMenuOptions & {
  icon?: IconName;
  size?: 36 | 44 | 56;
  accessibilityLabel?: string;
  /** count badge on the button */
  badge?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    // fixed size: the native menu hosts the button in SwiftUI, which must not collapse it in a header row
    <ActionMenu actions={actions} title={title} message={message} style={[{ width: size, height: size }, style]}>
      <GlassCircleButton icon={icon} size={size} badge={badge} accessibilityLabel={accessibilityLabel} onPress={noop} />
    </ActionMenu>
  );
}

function noop() {}

// ---------------------------------------------------------------------------
// App-drawn menu: the web build (`MenuView` has no web implementation) and
// triggers that must open a menu from code (`useActionMenu`).
// ---------------------------------------------------------------------------

const MENU_WIDTH = 290;
const ALL_ORIENTATIONS = ['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right'] as const;

interface OpenMenu {
  title?: string;
  message?: string;
  actions: MenuAction[];
  anchor?: MenuAnchor;
}

/**
 * App-drawn menu opened from code, at `anchor` (a `measureInWindow` rect) or
 * at the top right. Prefer `ActionMenu` / `ActionMenuButton`: only those show
 * the native iOS menu. Kept for code that needs `open()` (iOS menus cannot be
 * opened programmatically).
 */
export function useActionMenu(): { open: (options: ActionMenuOptions, anchor?: MenuAnchor) => void; element: ReactNode } {
  const [menu, setMenu] = useState<(OpenMenu & { id: number }) | null>(null);
  const open = (options: ActionMenuOptions, anchor?: MenuAnchor) => {
    const actions = options.actions.filter(isAction);
    if (actions.length === 0) return;
    setMenu((current) => ({ title: options.title, message: options.message, actions, anchor, id: (current?.id ?? 0) + 1 }));
  };
  const element = menu ? <MenuOverlay key={menu.id} {...menu} onClosed={() => setMenu(null)} /> : null;
  return { open, element };
}

function WebActionMenu({
  actions,
  title,
  message,
  openOnLongPress,
  style,
  children,
}: Omit<ActionMenuProps, 'actions'> & { actions: MenuAction[] }) {
  const anchorRef = useRef<ViewInstance>(null);
  const menu = useActionMenu();
  const open = () => {
    const node = anchorRef.current;
    if (!node) return menu.open({ title, message, actions });
    node.measureInWindow((x, y, width, height) => menu.open({ title, message, actions }, { x, y, width, height }));
  };
  return (
    <>
      <Pressable
        ref={anchorRef}
        style={style}
        onPress={openOnLongPress ? undefined : open}
        onLongPress={openOnLongPress ? open : undefined}
        accessible={false}
      >
        {openOnLongPress ? children : <View pointerEvents="none">{children}</View>}
      </Pressable>
      {menu.element}
    </>
  );
}

function MenuOverlay({ title, message, actions, anchor, onClosed }: OpenMenu & { onClosed: () => void }) {
  const { colors, radius, space, shadows, motion, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const screenSize = useWindowDimensions();
  const [visible, setVisible] = useState(true);
  const [progress] = useState(() => new Animated.Value(0));
  /** natural size of the card, measured once while it is still invisible */
  const [measured, setMeasured] = useState<{ width: number; height: number } | null>(null);
  const shown = useRef(false);
  const closing = useRef(false);
  const finished = useRef(false);
  const pending = useRef<(() => void) | null>(null);
  const useNativeDriver = Platform.OS !== 'web';

  const onMeasure = (event: LayoutChangeEvent) => {
    if (shown.current) return;
    shown.current = true;
    const { width, height } = event.nativeEvent.layout;
    setMeasured({ width, height });
    Animated.timing(progress, {
      toValue: 1,
      duration: reducedMotion ? 0 : motion.fast,
      easing: Easing.out(Easing.cubic),
      useNativeDriver,
    }).start();
  };

  // Runs once the modal is really gone: only then may an action present an alert or the share sheet.
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    const action = pending.current;
    pending.current = null;
    onClosed();
    action?.();
  };

  const close = (action?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    pending.current = action ?? null;
    Animated.timing(progress, { toValue: 0, duration: reducedMotion ? 0 : 120, easing: Easing.in(Easing.quad), useNativeDriver }).start(() => {
      setVisible(false);
      // iOS reports the dismissal via onDismiss; the timer only guards against a missing callback
      setTimeout(finish, Platform.OS === 'ios' ? 400 : 0);
    });
  };

  const hasChecks = actions.some((a) => a.checked !== undefined);
  const groups = groupMenuEntries(actions);
  const width = Math.min(MENU_WIDTH, screenSize.width - 2 * MENU_EDGE);
  const screen = { width: screenSize.width, height: screenSize.height, safeTop: insets.top, safeBottom: insets.bottom };
  const at = anchor ?? { x: screenSize.width - MENU_EDGE - space.hit, y: insets.top, width: space.hit, height: space.hit };
  const place = measured ? placeMenu(at, measured, screen) : null;
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [reducedMotion ? 1 : 0.86, 1] });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={[...ALL_ORIENTATIONS]}
      onRequestClose={() => close()}
      onDismiss={finish}
    >
      <View style={styles.fill} accessibilityViewIsModal onAccessibilityEscape={() => close()}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity: progress }]}>
          <Pressable style={styles.fill} onPress={() => close()} accessibilityRole="button" accessibilityLabel="Menü schließen" />
        </Animated.View>
        <Animated.View
          accessibilityRole="menu"
          onLayout={onMeasure}
          style={[
            styles.card,
            shadows.floating,
            {
              width,
              maxHeight: place ? place.maxHeight : screenSize.height - insets.top - insets.bottom - 2 * MENU_EDGE,
              backgroundColor: colors.surface,
              borderRadius: radius.xl,
              borderColor: colors.glassSolidBorder,
              opacity: progress,
              transform: [{ scale }],
            },
            place ? { left: place.left, top: place.top, transformOrigin: `${place.originY} ${place.originX}` } : null,
          ]}
        >
          {title || message ? (
            <View style={[styles.header, { paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.xs, borderBottomColor: colors.separator }]}>
              {title ? (
                <Text variant="footnote" color="textSecondary" weight="600" numberOfLines={2}>
                  {title}
                </Text>
              ) : null}
              {message ? (
                <Text variant="footnote" color="textSecondary">
                  {message}
                </Text>
              ) : null}
            </View>
          ) : null}
          <ScrollView style={styles.scroll} alwaysBounceVertical={false}>
            {groups.map((group, g) => (
              <View key={g} style={[{ paddingVertical: space.xxs }, g > 0 ? [styles.groupStart, { borderTopColor: colors.separator }] : null]}>
                {group.map((action) => {
                  const tone = action.destructive ? 'danger' : 'text';
                  return (
                    <Pressable
                      key={actions.indexOf(action)}
                      disabled={action.disabled}
                      accessibilityRole="menuitem"
                      accessibilityLabel={action.label}
                      accessibilityState={{ disabled: action.disabled, selected: action.checked }}
                      onPress={() => {
                        selection();
                        close(action.onPress);
                      }}
                      style={({ pressed }) => [
                        styles.row,
                        {
                          minHeight: space.hit,
                          paddingVertical: space.xs + 2,
                          paddingLeft: hasChecks ? space.sm : space.md,
                          paddingRight: space.md,
                          gap: space.sm,
                          backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
                          opacity: action.disabled ? motion.disabledOpacity : 1,
                        },
                      ]}
                    >
                      {hasChecks ? (
                        <View style={styles.checkSlot}>{action.checked ? <Icon name="check" size={15} color={tone} weight="semibold" /> : null}</View>
                      ) : null}
                      <Text variant="body" color={tone} style={styles.flex} numberOfLines={2}>
                        {action.label}
                      </Text>
                      {action.icon ? <Icon name={action.icon} size={17} color={tone} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { position: 'absolute', left: 0, top: 0, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderCurve: 'continuous' },
  header: { gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  groupStart: { borderTopWidth: StyleSheet.hairlineWidth },
  scroll: { flexGrow: 0, flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  checkSlot: { width: 17, alignItems: 'center' },
  flex: { flex: 1 },
});
