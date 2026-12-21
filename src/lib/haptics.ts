import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

let hapticsGlobalEnabled = true;

export function setHapticsGlobalEnabled(enabled: boolean): void {
  hapticsGlobalEnabled = enabled;
}

function canTriggerHaptics(): boolean {
  return hapticsGlobalEnabled && Platform.OS !== 'web';
}

export function impactSoft(): void {
  if (!canTriggerHaptics()) return;
  try {
    const style = Haptics.ImpactFeedbackStyle.Soft ?? Haptics.ImpactFeedbackStyle.Light;
    void Haptics.impactAsync(style).catch(() => {});
  } catch {
    // Ignore on unsupported devices
  }
}

export function impactLight(): void {
  if (!canTriggerHaptics()) return;
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {
    // Ignore on unsupported devices
  }
}

export function impactMedium(): void {
  if (!canTriggerHaptics()) return;
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  } catch {
    // Ignore on unsupported devices
  }
}

export function impactRigid(): void {
  if (!canTriggerHaptics()) return;
  try {
    const style = Haptics.ImpactFeedbackStyle.Rigid ?? Haptics.ImpactFeedbackStyle.Heavy;
    void Haptics.impactAsync(style).catch(() => {});
  } catch {
    // Ignore on unsupported devices
  }
}

export function selection(): void {
  if (!canTriggerHaptics()) return;
  try {
    void Haptics.selectionAsync().catch(() => {});
  } catch {
    // Ignore on unsupported devices
  }
}

export function notifySuccess(): void {
  if (!canTriggerHaptics()) return;
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } catch {
    // Ignore on unsupported devices
  }
}

export const success = notifySuccess;

export function notifyWarning(): void {
  if (!canTriggerHaptics()) return;
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  } catch {
    // Ignore on unsupported devices
  }
}

export function notifyError(): void {
  if (!canTriggerHaptics()) return;
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  } catch {
    // Ignore on unsupported devices
  }
}
