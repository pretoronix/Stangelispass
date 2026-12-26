import {
  isUndecidedRequest,
  isUnansweredRequest,
} from "@/utils/unansweredRequest";

const timeout = Object.assign(new Error("The server did not answer in time"), {
  name: "TimeoutError",
});

describe("isUnansweredRequest", () => {
  it.each([
    ["a timeout", timeout],
    [
      "a timeout as supabase-js returns it",
      { message: "TimeoutError: The server did not answer in time", code: "" },
    ],
    ["a failed fetch", new TypeError("Network request failed")],
    [
      "a failed fetch as supabase-js returns it",
      { message: "TypeError: Network request failed", code: "" },
    ],
    ["an aborted request", { message: "AbortError: Aborted", code: "" }],
    ["a lost connection", new Error("The connection was lost")],
    ["a plain text", "socket hang up"],
  ])("is true for %s", (_name, error) => {
    expect(isUnansweredRequest(error)).toBe(true);
  });

  it.each([
    ["a missing permission", { message: "permission denied", code: "42501" }],
    // The code decides, whatever words the message contains.
    ["a taken id", { message: "connection_id exists", code: "23505" }],
    ["a missing row", { message: "network_id is missing", code: "23503" }],
    ["a malformed id", { message: "invalid input: fetch", code: "22P02" }],
    ["an unknown answer", { message: "Something else", code: "P0001" }],
    ["a request that was never sent", new Error("Not signed in yet")],
    ["an error without a message", {}],
    ["null", null],
    ["undefined", undefined],
  ])("is false for %s", (_name, error) => {
    expect(isUnansweredRequest(error)).toBe(false);
  });
});

describe("isUndecidedRequest", () => {
  it.each([
    ["a timeout", timeout],
    ["an error page", { message: "<html><h1>502 Bad Gateway</h1></html>" }],
    [
      "a gateway that got no answer",
      { message: "An invalid response was received from the upstream server" },
    ],
    [
      "a restarting server",
      {
        message: "Could not query the database for the schema cache. Retrying.",
        code: "PGRST002",
      },
    ],
    [
      "a starting database",
      { message: "the database system is starting up", code: "57P03" },
    ],
    [
      "a full database",
      { message: "sorry, too many clients already", code: "53300" },
    ],
  ])("is true for %s", (_name, error) => {
    expect(isUndecidedRequest(error)).toBe(true);
  });

  it.each([
    ["a missing permission", { message: "permission denied", code: "42501" }],
    ["a taken id", { message: "duplicate key", code: "23505" }],
    ["a rule of the round", { message: "round is over", code: "P0001" }],
    ["a missing row", { message: "no rows", code: "PGRST116" }],
    ["an error of the app itself", new Error("userId is required")],
    ["null", null],
    ["undefined", undefined],
  ])("is false for %s", (_name, error) => {
    expect(isUndecidedRequest(error)).toBe(false);
  });
});
