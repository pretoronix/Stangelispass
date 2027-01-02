import { Alert } from "react-native";
import { getEventMembership } from "@/services/supabase";
import { showJoinFailed } from "@/utils/joinFailed";

jest.mock("@/services/supabase", () => ({ getEventMembership: jest.fn() }));

describe("showJoinFailed", () => {
  const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const membership = getEventMembership as jest.Mock;
  const refused = { code: "42501" };
  beforeEach(() => jest.clearAllMocks());

  it("says that the round is over", async () => {
    await showJoinFailed({ code: "P0001", message: "round_over" }, "e1", "u1");
    expect(alertSpy).toHaveBeenCalledWith(
      "Round Over",
      "This round has ended or its time is over, so nobody can join any more.",
    );
    expect(membership).not.toHaveBeenCalled();
  });

  it("says that one was removed", async () => {
    membership.mockResolvedValue({ membership: { status: "removed" } });
    await showJoinFailed(refused, "e1", "u1");
    expect(membership).toHaveBeenCalledWith("e1", "u1");
    expect(alertSpy).toHaveBeenCalledWith(
      "Not in This Round",
      "You were removed from this round. Only an organizer can add you again.",
    );
  });

  it.each([
    ["the server refused for another reason", refused, { membership: null }],
    ["it is unknown why", refused, new Error("offline")],
    ["there is no connection", new Error("Network request failed"), null],
    ["the server reports something else", { code: "P0001", message: "x" }, null],
  ])("asks to try again when %s", async (_case, error, answer) => {
    if (answer instanceof Error) membership.mockRejectedValue(answer);
    else membership.mockResolvedValue(answer);
    await showJoinFailed(error, "e1", "u1");
    expect(alertSpy).toHaveBeenCalledWith(
      "Error",
      "Failed to join the round. Please try again.",
    );
  });
});
