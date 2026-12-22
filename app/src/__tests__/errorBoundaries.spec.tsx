import React from "react";
import { Alert, Clipboard, Text } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { reportError } from "@/utils/logger";

let failure: unknown = null;
const Child = () => {
  if (failure) throw failure;
  return <Text>content</Text>;
};

beforeEach(() => {
  jest.clearAllMocks();
  failure = null;
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("ErrorBoundary", () => {
  it("isolates the failing section, reports it and recovers on retry", async () => {
    failure = new Error("boom");
    await render(
      <>
        <Text>sibling</Text>
        <ErrorBoundary name="vip">
          <Child />
        </ErrorBoundary>
      </>,
    );
    expect(screen.getByText("sibling")).toBeTruthy();
    expect(screen.getByText("boom")).toBeTruthy();
    expect(reportError).toHaveBeenCalledWith(
      failure,
      expect.objectContaining({ action: "error_boundary_vip" }),
    );
    failure = null;
    await fireEvent.press(screen.getByText("Retry Section"));
    expect(screen.getByText("content")).toBeTruthy();
  });

  it("uses the custom fallback and defaults", async () => {
    failure = new Error("");
    const view = await render(
      <ErrorBoundary fallback={<Text>fallback</Text>}>
        <Child />
      </ErrorBoundary>,
    );
    expect(screen.getByText("fallback")).toBeTruthy();
    expect(reportError).toHaveBeenCalledWith(
      failure,
      expect.objectContaining({ action: "error_boundary_generic" }),
    );
    await view.unmount();
    await render(
      <ErrorBoundary>
        <Child />
      </ErrorBoundary>,
    );
    expect(screen.getByText(/A small error occurred/)).toBeTruthy();
  });
});

describe("AppErrorBoundary", () => {
  it("copies the details and restarts the tree", async () => {
    const copy = jest
      .spyOn(Clipboard, "setString")
      .mockImplementation(() => {});
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    failure = new Error("boom");
    await render(
      <AppErrorBoundary>
        <Child />
      </AppErrorBoundary>,
    );
    await fireEvent.press(screen.getByText("Copy Error Details"));
    expect(copy).toHaveBeenCalledWith(
      expect.stringMatching(/^Message: boom\n\nStack: Error: boom/),
    );
    expect(alert).toHaveBeenCalledWith("Copied", expect.any(String));
    failure = null;
    await fireEvent.press(screen.getByText("Try again"));
    expect(screen.getByText("content")).toBeTruthy();
  });
});
