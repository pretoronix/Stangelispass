import { useEffect, useRef } from "react";
import {
  FlatList,
  Keyboard,
  NativeScrollEvent,
  NativeSyntheticEvent,
  TextInput,
} from "react-native";
import { spacing } from "@/lib/theme";

/**
 * For a multiline input, `automaticallyAdjustKeyboardInsets` only keeps the
 * line with the cursor in view. This scrolls the rest of the input (and the
 * button beside it) above the keyboard. Spread the result on the list.
 */
export function useInputAboveKeyboard<T>() {
  const ref = useRef<FlatList<T>>(null);
  const offset = useRef(0);

  useEffect(() => {
    const subscription = Keyboard.addListener("keyboardDidShow", (event) => {
      const keyboardTop = event.endCoordinates.screenY;
      TextInput.State.currentlyFocusedInput()?.measureInWindow(
        (_x, y, _width, height) => {
          const hidden = y + height + spacing.md - keyboardTop;
          if (hidden <= 0) return;
          ref.current?.scrollToOffset({ offset: offset.current + hidden });
        },
      );
    });
    return () => subscription.remove();
  }, []);

  return {
    ref,
    scrollEventThrottle: 16,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
  };
}
