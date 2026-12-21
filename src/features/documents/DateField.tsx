import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, TextField } from '../../components';
import { parseDateKey, toDateKey } from '../../lib/format';
import { useTheme } from '../../theme';

export interface DateFieldProps {
  label?: string;
  /** `YYYY-MM-DD` or empty */
  value: string;
  onChange: (value: string) => void;
  /** show the "Heute" shortcut */
  todayShortcut?: boolean;
  editable?: boolean;
}

/** Date as `YYYY-MM-DD` text with a "Heute" shortcut; invalid input is flagged. */
export function DateField({ label, value, onChange, todayShortcut = true, editable = true }: DateFieldProps) {
  const { space } = useTheme();
  const invalid = value.length > 0 && !parseDateKey(value);
  return (
    <View style={[styles.row, { gap: space.xs }]}>
      <TextField
        label={label}
        value={value}
        onChangeText={(text) => onChange(text.replace(/[^0-9-]/g, '').slice(0, 10))}
        placeholder="JJJJ-MM-TT"
        keyboardType="numbers-and-punctuation"
        autoCorrect={false}
        maxLength={10}
        editable={editable}
        error={invalid}
        hint={invalid ? 'Bitte als JJJJ-MM-TT eingeben.' : undefined}
        style={styles.flex}
      />
      {todayShortcut && editable ? (
        <Button
          label="Heute"
          variant="secondary"
          size="small"
          onPress={() => onChange(toDateKey(new Date()))}
          style={{ marginTop: label ? 26 : 7 }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  flex: { flex: 1 },
});
