import React from "react";
import { StyleSheet } from "react-native";
import { render } from "@testing-library/react-native";
import { Button } from "@/components/ui/Button";
import { colors } from "@/lib/theme";

// Separate from button.test.tsx, which resets modules and mocks react-native.
describe("Button layout", () => {
  const LONG_TITLE = "Buy Lifetime Pass (CHF 109.00) & Start";

  const flatStyle = (node: { props: Record<string, any> }) =>
    (StyleSheet.flatten(node.props.style) ?? {}) as Record<string, unknown>;

  test.each([
    ["title only", {}],
    ["icon and title", { icon: "beer" as const }],
    ["loading", { loading: true }],
    ["ghost variant", { variant: "ghost" as const }],
  ])("wraps a long title centered: %s", async (_name, props) => {
    const { getByText } = await render(
      <Button title={LONG_TITLE} onPress={() => {}} {...props} />,
    );

    const title = getByText(LONG_TITLE);
    expect(flatStyle(title)).toMatchObject({
      flexShrink: 1,
      textAlign: "center",
    });
    // No line limit: a limit would cut the title instead of wrapping it.
    expect(title.props.numberOfLines).toBeUndefined();
  });

  test.each([
    ["ghost", "#F2A7B5"],
    ["secondary", "#F2A7B5"],
    // Filled buttons keep dark text; there the caller colours the background.
    ["primary", colors.background],
  ] as const)("tints the title of a %s button", async (variant, color) => {
    const { getByText } = await render(
      <Button title="Go" onPress={() => {}} variant={variant} tint="#F2A7B5" />,
    );
    expect(flatStyle(getByText("Go")).color).toBe(color);
  });

  test("grows with its title: a minimum height, never a fixed one", async () => {
    const { getByTestId } = await render(
      <Button title={LONG_TITLE} onPress={() => {}} testID="btn" />,
    );

    const style = flatStyle(getByTestId("btn"));
    expect(style.minHeight).toBe(50);
    expect(style.height).toBeUndefined();
    expect(style.maxHeight).toBeUndefined();
  });

  test("keeps its natural width in a horizontal row", async () => {
    const { getByTestId } = await render(
      <Button title="Who Pays?" onPress={() => {}} testID="btn" />,
    );

    // Only the title may shrink. A shrinking or stretching button would wrap
    // its title in the horizontally scrolling action bar on Home.
    const style = flatStyle(getByTestId("btn"));
    expect(style.flex).toBeUndefined();
    expect(style.flexShrink).toBeUndefined();
    expect(style.width).toBeUndefined();
  });
});
