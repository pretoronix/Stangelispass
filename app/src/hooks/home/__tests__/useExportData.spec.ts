import { Alert, Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useExportData } from "@/hooks/home/useExportData";
import { getBeers } from "@/services/supabase";
import { reportError } from "@/utils/logger";

jest.mock("@/services/supabase", () => ({
  getBeers: jest.fn(),
}));

jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  writeAsStringAsync: jest.fn(() => Promise.resolve()),
}));

jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(() => Promise.resolve(true)),
  shareAsync: jest.fn(() => Promise.resolve()),
}));

function setPlatformOS(os: "web" | "ios") {
  try {
    Object.defineProperty(Platform, "OS", { value: os });
  } catch {
    (Platform as any).OS = os;
  }
}

describe("useExportData", () => {
  const originalOS = Platform.OS;
  const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

  beforeEach(() => {
    jest.clearAllMocks();
    setPlatformOS("ios");
  });

  afterEach(() => {
    setPlatformOS(originalOS as any);
  });

  it("alerts when no active event provided", async () => {
    const { handleExportData } = useExportData();
    await handleExportData(undefined);
    expect(alertSpy).toHaveBeenCalledWith(
      "Export",
      "No active round to export.",
    );
  });

  it("alerts when there are no beers for the event", async () => {
    (getBeers as jest.Mock).mockResolvedValueOnce([]);
    const { handleExportData } = useExportData();
    await handleExportData({ id: "e1", name: "Round 1" });
    expect(alertSpy).toHaveBeenCalledWith(
      "Export",
      "No beers logged for this event yet.",
    );
  });

  it("exports via download on web", async () => {
    setPlatformOS("web");
    const click = jest.fn();
    const appendChild = jest.fn();
    const removeChild = jest.fn();

    (global as any).window = {
      URL: {
        createObjectURL: jest.fn(() => "blob:url"),
        revokeObjectURL: jest.fn(),
      },
    };
    (global as any).document = {
      body: { appendChild, removeChild },
      createElement: jest.fn(() => ({
        click,
        set href(v: string) {},
        set download(v: string) {},
      })),
    };

    (getBeers as jest.Mock).mockResolvedValueOnce([
      {
        id: "b1",
        event_id: "e1",
        created_at: "2026-01-01T00:00:00.000Z",
        user: { name: "Alice" },
        added_by_user: { name: "Bob" },
      },
    ]);

    let capturedBlobParts: any[] = [];
    const OriginalBlob = global.Blob;
    (global as any).Blob = function MockBlob(parts: any[], options?: any) {
      capturedBlobParts = parts;
      return new OriginalBlob(parts, options);
    };

    const { handleExportData } = useExportData();
    try {
      await handleExportData({ id: "e1", name: "Round 1" });
    } finally {
      (global as any).Blob = OriginalBlob;
    }

    expect(click).toHaveBeenCalled();
    expect(capturedBlobParts[0]).toMatch(/^\uFEFFUser,Added By,Timestamp\n/);
    expect(alertSpy).toHaveBeenCalledWith(
      "Export",
      "CSV downloaded successfully!",
    );
  });

  it("exports via native sharing when available", async () => {
    setPlatformOS("ios");
    (getBeers as jest.Mock).mockResolvedValueOnce([
      {
        id: "b1",
        event_id: "e1",
        created_at: "2026-01-01T00:00:00.000Z",
        user: { name: "Alice" },
        added_by_user: { name: "Bob" },
      },
    ]);
    (Sharing.isAvailableAsync as jest.Mock).mockResolvedValueOnce(true);

    const { handleExportData } = useExportData();
    await handleExportData({ id: "e1", name: "Round 1" });

    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      "file:///cache/stangelispass_Round_1.csv",
      "User,Added By,Timestamp\nAlice,Bob,2026-01-01T00:00:00.000Z",
    );
    expect(Sharing.shareAsync).toHaveBeenCalledWith(
      "file:///cache/stangelispass_Round_1.csv",
      {
        mimeType: "text/csv",
        UTI: "public.comma-separated-values-text",
      },
    );
  });

  it("escapes CSV cells, neutralizes formula injection, and sanitizes filename", async () => {
    setPlatformOS("ios");
    (getBeers as jest.Mock).mockResolvedValueOnce([
      {
        id: "b1",
        event_id: "e1",
        created_at: "2026-01-01T00:00:00.000Z",
        user: { name: '=CMD("calc")' },
        added_by_user: { name: 'Bob, "Admin"\nLead' },
      },
      {
        id: "b2",
        event_id: "e1",
        created_at: "2026-01-01T00:01:00.000Z",
        user: { name: "+123" },
        added_by_user: { name: "@mention" },
      },
      {
        id: "b3",
        event_id: "e1",
        created_at: "2026-01-01T00:02:00.000Z",
        user: { name: "-dash" },
        added_by_user: { name: "\ttab" },
      },
      {
        id: "b4",
        event_id: "other-event",
        created_at: "2026-01-01T00:03:00.000Z",
        user: { name: "WrongEvent" },
        added_by_user: { name: "Other" },
      },
    ]);
    (Sharing.isAvailableAsync as jest.Mock).mockResolvedValueOnce(true);

    const { handleExportData } = useExportData();
    await handleExportData({ id: "e1", name: "../Round #1 / Night!" });

    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      "file:///cache/stangelispass____Round__1___Night_.csv",
      [
        "User,Added By,Timestamp",
        `"'=CMD(""calc"")","Bob, ""Admin""\nLead",2026-01-01T00:00:00.000Z`,
        `'+123,'@mention,2026-01-01T00:01:00.000Z`,
        `'-dash,'\ttab,2026-01-01T00:02:00.000Z`,
      ].join("\n"),
    );
  });

  it("paginates getBeers across multiple pages and guards repeated pages", async () => {
    setPlatformOS("ios");
    const page1 = Array.from({ length: 500 }, (_, i) => ({
      id: `b-${i}`,
      event_id: "e1",
      created_at: `2026-01-01T00:00:${String(i).padStart(3, "0")}Z`,
      user: { name: `User ${i}` },
      added_by_user: { name: "Bob" },
    }));
    const page2 = [
      {
        id: "b-500",
        event_id: "e1",
        created_at: "2026-01-01T00:01:00.000Z",
        user: { name: "User 500" },
        added_by_user: { name: "Bob" },
      },
    ];

    (getBeers as jest.Mock)
      .mockResolvedValueOnce(page1)
      .mockResolvedValueOnce(page2);

    const { handleExportData } = useExportData();
    await handleExportData({ id: "e1", name: "Big Round" });

    expect(getBeers).toHaveBeenNthCalledWith(1, "e1", {
      limit: 500,
      cursor: undefined,
    });
    expect(getBeers).toHaveBeenNthCalledWith(2, "e1", {
      limit: 500,
      cursor: page1[499]!.created_at,
      cursorId: "b-499",
    });
    const writtenCsv = (FileSystem.writeAsStringAsync as jest.Mock).mock
      .calls[0][1] as string;
    expect(writtenCsv.split("\n")).toHaveLength(502);

    jest.clearAllMocks();
    // Guard when mocked getBeers ignores cursor/limit and returns the same 500 items
    (getBeers as jest.Mock).mockResolvedValue(page1);
    await handleExportData({ id: "e1", name: "Loop Guard" });
    expect(getBeers).toHaveBeenCalledTimes(2);
    const guardedCsv = (FileSystem.writeAsStringAsync as jest.Mock).mock
      .calls[0][1] as string;
    expect(guardedCsv.split("\n")).toHaveLength(501);
  });

  it("reports and alerts on native filesystem failures", async () => {
    setPlatformOS("ios");
    (getBeers as jest.Mock).mockResolvedValueOnce([
      {
        id: "b1",
        event_id: "e1",
        created_at: "2026-01-01T00:00:00.000Z",
        user: { name: "Alice" },
        added_by_user: { name: "Bob" },
      },
    ]);

    (FileSystem.writeAsStringAsync as jest.Mock).mockRejectedValueOnce(
      new Error("fs"),
    );

    const { handleExportData } = useExportData();
    await handleExportData({ id: "e1", name: "Round 1" });

    expect(reportError).toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith("Error", "Failed to export data.");
  });
});
