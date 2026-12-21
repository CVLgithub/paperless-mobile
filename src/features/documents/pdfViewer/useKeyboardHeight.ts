import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform } from 'react-native';

/**
 * Height of the software keyboard over the bottom of the window (0 when
 * hidden), as soon as the keyboard starts to move. Meant for values handed to
 * the PDF viewer (its bottom inset); views that must stay above the keyboard
 * while it slides use `KeyboardFollowingView`, which tracks it frame by frame.
 * Always 0 on Android: there the window itself shrinks above the keyboard (as
 * everywhere else in the app, see `ScreenContainer`), so nothing is covered.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const subscriptions = [
      Keyboard.addListener('keyboardWillChangeFrame', (event) => {
        setHeight(Math.max(0, Dimensions.get('window').height - event.endCoordinates.screenY));
      }),
      Keyboard.addListener('keyboardWillHide', () => setHeight(0)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);

  return height;
}
