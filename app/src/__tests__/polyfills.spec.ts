describe("polyfills", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const setStorage = (value: unknown) =>
    Object.defineProperty(globalThis, "localStorage", {
      value,
      configurable: true,
      writable: true,
    });

  afterEach(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete (globalThis as any).localStorage;
  });

  it("installs an in-memory localStorage when none exists", () => {
    setStorage(undefined);
    jest.isolateModules(() => require("@/polyfills"));
    const storage = (globalThis as any).localStorage;

    expect(storage.getItem("a")).toBeNull();
    storage.setItem("a", 1);
    storage.setItem("b", "two");
    expect(storage.getItem("a")).toBe("1");
    storage.removeItem("a");
    expect(storage.getItem("a")).toBeNull();
    storage.clear();
    expect(storage.getItem("b")).toBeNull();
  });

  it("keeps a working localStorage", () => {
    const existing = { getItem: jest.fn() };
    setStorage(existing);
    jest.isolateModules(() => require("@/polyfills"));
    expect((globalThis as any).localStorage).toBe(existing);
  });
});
