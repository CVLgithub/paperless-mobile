import React from 'react';
import { Stack } from 'expo-router';
import { tabStackScreenOptions } from '../../../components';
import { useTheme } from '../../../theme';

export const unstable_settings = { initialRouteName: 'index' };

export default function SearchStackLayout() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={tabStackScreenOptions(colors)}>
      <Stack.Screen name="index" options={{ title: 'Suche' }} />
    </Stack>
  );
}
