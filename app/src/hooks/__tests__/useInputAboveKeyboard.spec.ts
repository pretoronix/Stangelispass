import { Keyboard, TextInput } from "react-native";
import { renderHook } from "@testing-library/react-native";
import { useInputAboveKeyboard } from "@/hooks/useInputAboveKeyboard";

it.each([
  ["hidden", 513, 40, 100 + 30],
  ["visible", 300, 40, null],
])(
  "scrolls a %s input above the keyboard",
  async (_name, y, height, target) => {
    const listen = jest.spyOn(Keyboard, "addListener");
    jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue({
      measureInWindow: (done: any) => done(0, y, 200, height),
    } as any);
    const { result } = await renderHook(() => useInputAboveKeyboard());
    const scrollToOffset = jest.fn();
    result.current.ref.current = { scrollToOffset } as any;
    result.current.onScroll({
      nativeEvent: { contentOffset: { y: 100 } },
    } as any);

    const onShow = listen.mock.lastCall?.[1] as any;
    onShow({ endCoordinates: { screenY: 539 } });

    expect(scrollToOffset.mock.calls).toEqual(
      target ? [[{ offset: target }]] : [],
    );
  },
);
