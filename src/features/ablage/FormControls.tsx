import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { GlassCircleButton, Icon, InsetList, ListRow } from '../../components';
import { selection } from '../../lib/haptics';
import { MODULE_COLOR_PALETTE, SAVED_VIEW_ICONS, contrastTextForBg, isSavedViewIcon, savedViewIconName, useTheme } from '../../theme';
import type { Option } from './taxonomyLogic';

export function BackButton({ onPress }: { onPress: () => void }) {
  return <GlassCircleButton icon="chevronLeft" accessibilityLabel="Zurück" onPress={onPress} />;
}

export interface OptionPickerProps<T extends string | number> {
  label: string;
  icon?: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}

/** Inset row showing the current choice; tapping it unfolds all options. */
export function OptionPicker<T extends string | number>({ label, icon, options, value, onChange, disabled = false }: OptionPickerProps<T>) {
  const [open, setOpen] = useState(false);
  const { space, layout } = useTheme();
  const current = options.find((option) => option.value === value)?.label ?? String(value);
  const expanded = open && !disabled;
  return (
    <InsetList>
      <ListRow
        title={label}
        icon={icon}
        value={current}
        isLast={!expanded}
        onPress={disabled ? undefined : () => setOpen((prev) => !prev)}
        accessory={disabled ? undefined : <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={layout.chevronIcon} color="textTertiary" />}
      />
      {expanded
        ? options.map((option, index) => (
            <ListRow
              key={String(option.value)}
              title={option.label}
              selected={option.value === value}
              isLast={index === options.length - 1}
              accessory={option.value === value ? <Icon name="check" size={space.md} color="accent" weight="semibold" /> : undefined}
              onPress={() => {
                selection();
                onChange(option.value);
                setOpen(false);
              }}
            />
          ))
        : null}
    </InsetList>
  );
}

export interface SwitchRowProps {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  isLast?: boolean;
}

export function SwitchRow({ title, subtitle, value, onChange, disabled = false, isLast = false }: SwitchRowProps) {
  const { colors } = useTheme();
  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      isLast={isLast}
      accessory={
        <Switch
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          trackColor={{ true: colors.success, false: colors.subtle }}
          accessibilityLabel={title}
        />
      }
    />
  );
}

export interface ColorSwatchesProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/** Palette swatches; a colour from outside the palette (web UI) stays selectable. */
export function ColorSwatches({ value, onChange, disabled = false }: ColorSwatchesProps) {
  const { colors, space, radius } = useTheme();
  const [initial] = useState(value);
  const inPalette = MODULE_COLOR_PALETTE.some((color) => color.toLowerCase() === initial.toLowerCase());
  const swatches = inPalette ? MODULE_COLOR_PALETTE : [initial, ...MODULE_COLOR_PALETTE];
  return (
    <View style={[styles.wrap, { gap: space.xs }]} accessibilityRole="radiogroup">
      {swatches.map((color, index) => {
        const active = color.toLowerCase() === value.toLowerCase();
        return (
          <Pressable
            key={color}
            disabled={disabled}
            onPress={() => {
              selection();
              onChange(color);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled }}
            accessibilityLabel={!inPalette && index === 0 ? 'Bisherige Farbe' : `Farbe ${inPalette ? index + 1 : index}`}
            style={[
              styles.swatch,
              {
                width: space.hit,
                height: space.hit,
                borderRadius: radius.pill,
                borderColor: active ? colors.text : colors.transparent,
              },
            ]}
          >
            <View style={[styles.fill, { backgroundColor: color, borderRadius: radius.pill, borderColor: colors.borderMedium }]}>
              {active ? <Icon name="check" size={space.md} rawColor={contrastTextForBg(color)} weight="bold" /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface SavedViewIconPickerProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/** Grid of the saved view icons of the web UI; an icon this app doesn't know stays selectable. */
export function SavedViewIconPicker({ value, onChange, disabled = false }: SavedViewIconPickerProps) {
  const { colors, space, radius, layout } = useTheme();
  const [initial] = useState(value);
  const options = isSavedViewIcon(initial) ? SAVED_VIEW_ICONS : [{ id: initial, label: 'Bisheriges Symbol' }, ...SAVED_VIEW_ICONS];
  return (
    <View style={[styles.wrap, { gap: space.xs }]} accessibilityRole="radiogroup">
      {options.map((option) => {
        const active = option.id === value;
        return (
          <Pressable
            key={option.id}
            disabled={disabled}
            onPress={() => {
              selection();
              onChange(option.id);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled }}
            accessibilityLabel={option.label}
            style={[
              styles.iconCell,
              {
                width: space.hit,
                height: space.hit,
                borderRadius: radius.md,
                backgroundColor: active ? colors.accent : colors.surface,
                borderColor: active ? colors.accent : colors.borderMedium,
                opacity: disabled ? 0.5 : 1,
              },
            ]}
          >
            <Icon name={savedViewIconName(option.id)} size={layout.listIconGlyph + 2} color={active ? 'onAccent' : 'text'} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  iconCell: { alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  swatch: { borderWidth: 2, padding: 3 },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
});
