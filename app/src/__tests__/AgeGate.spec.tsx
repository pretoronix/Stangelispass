import React from "react";
import { Linking, Text } from "react-native";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import { AgeGate } from "@/components/AgeGate";
import { LEGAL_URLS } from "@/config/legal";

/**
 * Guideline 1.1.7 / 5.1.1: eine reine Alkohol-Tracking-App braucht in der Praxis
 * eine blockierende Altersabfrage. "Blockierend" heisst: die App darf erst nach
 * einer Antwort erscheinen, und eine Ablehnung darf keinen Weg hinein lassen.
 */
const mockGetStatus = jest.fn();
const mockSetStatus = jest.fn();

jest.mock("@/services/ageGate", () => ({
  MINIMUM_AGE: 18,
  getAgeGateStatus: (...args: any[]) => mockGetStatus(...args),
  setAgeGateStatus: (...args: any[]) => mockSetStatus(...args),
}));

jest.mock("@expo/vector-icons", () => ({
  MaterialCommunityIcons: () => null,
}));

const Child = () => <Text>App Content</Text>;

beforeEach(() => {
  mockGetStatus.mockReset();
  mockSetStatus.mockReset();
  mockSetStatus.mockResolvedValue(undefined);
});

describe("AgeGate", () => {
  test("does not render the app before the question is answered", async () => {
    mockGetStatus.mockResolvedValue("unknown");

    const { queryByText, getByTestId } = await render(
      <AgeGate>
        <Child />
      </AgeGate>,
    );

    await waitFor(() => expect(getByTestId("age-gate")).toBeTruthy());
    expect(queryByText("App Content")).toBeNull();
  });

  test("renders the app once the age has been confirmed before", async () => {
    mockGetStatus.mockResolvedValue("confirmed");

    const { getByText } = await render(
      <AgeGate>
        <Child />
      </AgeGate>,
    );

    await waitFor(() => expect(getByText("App Content")).toBeTruthy());
  });

  test("confirming unlocks the app and persists the answer", async () => {
    mockGetStatus.mockResolvedValue("unknown");

    const { getByTestId, getByText } = await render(
      <AgeGate>
        <Child />
      </AgeGate>,
    );

    await waitFor(() => expect(getByTestId("age-gate-confirm")).toBeTruthy());
    fireEvent.press(getByTestId("age-gate-confirm"));

    await waitFor(() => expect(getByText("App Content")).toBeTruthy());
    expect(mockSetStatus).toHaveBeenCalledWith("confirmed");
  });

  test("declining keeps the app blocked", async () => {
    mockGetStatus.mockResolvedValue("unknown");

    const { getByTestId, queryByText } = await render(
      <AgeGate>
        <Child />
      </AgeGate>,
    );

    await waitFor(() => expect(getByTestId("age-gate-decline")).toBeTruthy());
    fireEvent.press(getByTestId("age-gate-decline"));

    await waitFor(() => expect(mockSetStatus).toHaveBeenCalledWith("declined"));
    expect(queryByText("App Content")).toBeNull();
  });

  test("a previously declined answer keeps the app blocked on relaunch", async () => {
    mockGetStatus.mockResolvedValue("declined");

    const { queryByText, queryByTestId } = await render(
      <AgeGate>
        <Child />
      </AgeGate>,
    );

    await waitFor(() => expect(queryByTestId("age-gate")).toBeNull());
    expect(queryByText("App Content")).toBeNull();
  });

  // Guideline 1.2: users must agree to terms with no tolerance for
  // objectionable content or abusive users before using the app.
  test("shows the terms acceptance line and links to the Terms of Use", async () => {
    mockGetStatus.mockResolvedValue("unknown");
    const openSpy = jest
      .spyOn(Linking, "openURL")
      .mockResolvedValue(true as any);

    const { getByTestId, getByText } = await render(
      <AgeGate>
        <Child />
      </AgeGate>,
    );

    await waitFor(() => expect(getByTestId("age-gate-terms")).toBeTruthy());
    expect(
      getByText(/No tolerance for objectionable content or abusive users\./),
    ).toBeTruthy();
    await fireEvent.press(getByTestId("age-gate-terms-link"));
    expect(openSpy).toHaveBeenCalledWith(LEGAL_URLS.terms);
    openSpy.mockRestore();
  });
});
