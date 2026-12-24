import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { AddUserSection } from "@/components/settings/AddUserSection";

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));

const props = {
  newUserName: "",
  setNewUserName: jest.fn(),
  loading: false,
  onAddUser: jest.fn(),
  onStartEvent: jest.fn(),
  onResetEvent: jest.fn(),
  isAdmin: false,
  hasCurrentUser: true,
};

beforeEach(() => jest.clearAllMocks());

describe("AddUserSection", () => {
  it("lets every profile start a round", async () => {
    await render(<AddUserSection {...props} />);
    await fireEvent.press(screen.getByTestId("settings.start_event"));
    expect(props.onStartEvent).toHaveBeenCalledTimes(1);
  });

  it("shows the reset of all groups to the operator only", async () => {
    await render(<AddUserSection {...props} />);
    expect(screen.queryByTestId("settings.reset_event")).toBeNull();
    await screen.rerender(<AddUserSection {...props} isAdmin />);
    await fireEvent.press(screen.getByTestId("settings.reset_event"));
    expect(props.onResetEvent).toHaveBeenCalledTimes(1);
  });

  it("needs a profile to start a round", async () => {
    await render(<AddUserSection {...props} hasCurrentUser={false} />);
    await fireEvent.press(screen.getByTestId("settings.start_event"));
    expect(props.onStartEvent).not.toHaveBeenCalled();
  });

  it("offers nobody to make a new profile an admin", async () => {
    await render(<AddUserSection {...props} isAdmin />);
    expect(screen.queryByText(/admin privileges/i)).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});
