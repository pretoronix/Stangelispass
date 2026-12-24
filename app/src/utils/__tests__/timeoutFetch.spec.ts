import { fetchWithTimeout, isTimeoutError } from "@/utils/timeoutFetch";

describe("fetchWithTimeout", () => {
  const realFetch = global.fetch;
  const mockFetch = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    mockFetch.mockReset();
    global.fetch = mockFetch as any;
  });
  afterEach(() => {
    jest.useRealTimers();
    global.fetch = realFetch;
  });

  it("gives up on a silent server and aborts the request", async () => {
    mockFetch.mockReturnValue(new Promise(() => undefined));
    const result = fetchWithTimeout("https://x.co/rest/v1/beers").catch(
      (e) => e,
    );
    jest.advanceTimersByTime(15_000);
    expect(isTimeoutError(await result)).toBe(true);
    expect(mockFetch.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it("gives up on a silent edge function after 25s and aborts the request", async () => {
    mockFetch.mockReturnValue(new Promise(() => undefined));
    const result = fetchWithTimeout(
      "https://x.co/functions/v1/verify-iap-purchase",
    ).catch((e) => e);
    jest.advanceTimersByTime(24_999);
    expect(mockFetch.mock.calls[0][1].signal.aborted).toBe(false);
    jest.advanceTimersByTime(1);
    expect(isTimeoutError(await result)).toBe(true);
    expect(mockFetch.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it("passes the answer on and leaves no timer behind", async () => {
    mockFetch.mockResolvedValue("answer");
    await expect(fetchWithTimeout("https://x.co/rest/v1/beers")).resolves.toBe(
      "answer",
    );
    expect(jest.getTimerCount()).toBe(0);
  });

  it("does not limit uploads", async () => {
    mockFetch.mockResolvedValue("ok");
    const init = { method: "POST" };
    await fetchWithTimeout("https://x.co/storage/v1/object/a.jpg", init);
    expect(mockFetch).toHaveBeenCalledWith(
      "https://x.co/storage/v1/object/a.jpg",
      init,
    );
  });

  it("recognizes the error object of supabase-js", () => {
    expect(
      isTimeoutError({ message: "TimeoutError: no answer", code: "" }),
    ).toBe(true);
    expect(isTimeoutError({ message: "duplicate key", code: "23505" })).toBe(
      false,
    );
    expect(isTimeoutError(null)).toBe(false);
  });
});
