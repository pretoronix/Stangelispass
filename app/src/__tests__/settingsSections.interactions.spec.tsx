import React from "react";
import { Alert, Linking } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { NavigationContext } from "@react-navigation/native";
import { EventAdminSection } from "@/components/settings/EventAdminSection";
import { LifetimePassSection } from "@/components/settings/LifetimePassSection";
import { PromoCodeSection } from "@/components/settings/PromoCodeSection";
import { PhysiologySection } from "@/components/settings/PhysiologySection";
import { UserSelectionGrid } from "@/components/settings/UserSelectionGrid";
import { LegalSection } from "@/components/settings/LegalSection";
import { ModerationSection } from "@/components/settings/ModerationSection";
import { BlockedMembersSection } from "@/components/settings/BlockedMembersSection";
import { ContentReportsModal } from "@/components/settings/ContentReportsModal";
import { StartEventModal } from "@/components/settings/StartEventModal";
import { PremiumTierCard } from "@/components/settings/PremiumTierCard";
import { AccountSection } from "@/components/settings/AccountSection";
import { SettingsSections } from "@/screens/settings/SettingsSections";
import { LEGAL_URLS } from "@/config/legal";
import { reportError } from "@/utils/logger";

let mockReports: any;
let mockBlocked: any;
const mockResolve = jest.fn();
const mockUnblock = jest.fn();

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual("react-native");
  return { SafeAreaView: View };
});
jest.mock("@/hooks/useModeration", () => ({
  useContentReports: () => mockReports,
  useResolveReport: () => ({ mutate: mockResolve, isPending: false }),
  useBlockedUsers: () => mockBlocked,
  useUnblockUser: () => ({ mutate: mockUnblock }),
}));
jest.mock("@/hooks/query", () => ({
  useBeerCounts: () => ({
    data: [
      { userId: "u1", name: "Alice", count: 2, isAdmin: false },
      { userId: "u2", name: "Bob", count: 1, isAdmin: false },
    ],
  }),
  useBeersQuery: () => ({ data: [] }),
  useRemoveBeer: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/config/payments", () => ({
  isCustomCodeRedemptionEnabled: () => false,
}));
jest.mock("react-native/Libraries/Lists/FlatList", () => {
  const { Pressable, View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: (p: any) => (
      <View>
        <Pressable testID="list.refresh" onPress={p.onRefresh} />
        {p.data.map((item: any) => (
          <View key={p.keyExtractor(item)}>{p.renderItem({ item })}</View>
        ))}
        {p.data.length === 0 && p.ListEmptyComponent}
      </View>
    ),
  };
});

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const openSpy = jest.spyOn(Linking, "openURL");
const pressAlert = (label: string) =>
  act(async () =>
    (alertSpy.mock.calls.at(-1)?.[2] as any[])
      .find((b) => b.text === label)
      .onPress(),
  );
const user = (over: Record<string, unknown> = {}): any => ({
  id: "u1",
  name: "Alice",
  is_admin: false,
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  openSpy.mockResolvedValue(true as any);
  mockReports = {
    data: [],
    isLoading: false,
    isFetching: false,
    error: null,
    refetch: jest.fn(),
  };
  mockBlocked = { data: [], isLoading: false };
});

describe("EventAdminSection", () => {
  const owner: any = {
    id: "m1",
    user_id: "u1",
    role: "owner",
    user: { name: "Olga" },
  };
  const member: any = { id: "m2", user_id: "12345678-abcd", role: "member" };
  const handlers = {
    onRoleChange: jest.fn(),
    onRemoveMember: jest.fn(),
    onAddMember: jest.fn(),
  };

  it("changes roles and removes members, but never the owner", async () => {
    await render(
      <EventAdminSection
        eventName="Night Out"
        eventMembers={[owner, member]}
        availableUsers={[]}
        {...handlers}
      />,
    );
    expect(screen.getByText("Olga")).toBeTruthy();
    expect(screen.getByText("12345678")).toBeTruthy();
    expect(screen.getAllByText("Remove")).toHaveLength(1);
    await fireEvent.press(screen.getByText("Admin"));
    await fireEvent.press(screen.getByText("Member"));
    // Member is already the current role so it is disabled.
    expect(handlers.onRoleChange.mock.calls).toEqual([[member, "admin"]]);
    await fireEvent.press(screen.getByText("Remove"));
    expect(handlers.onRemoveMember).toHaveBeenCalledWith(member);
    expect(screen.getByText(/already part of this event/)).toBeTruthy();
  });

  it("adds existing users as member or admin", async () => {
    await render(
      <EventAdminSection
        eventName="Night Out"
        eventMembers={[]}
        availableUsers={[user({ id: "u9" })]}
        {...handlers}
      />,
    );
    expect(screen.getByText(/No members found/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Add"));
    await fireEvent.press(screen.getByText("Admin"));
    expect(handlers.onAddMember.mock.calls).toEqual([
      ["u9", "member"],
      ["u9", "admin"],
    ]);
  });
});

describe("LifetimePassSection", () => {
  const props: React.ComponentProps<typeof LifetimePassSection> = {
    isAdmin: true,
    currentUser: user(),
    users: [user()],
    codes: [],
    loading: false,
    generating: false,
    redeeming: false,
    redeemCode: "",
    setRedeemCode: jest.fn(),
    onGenerateCode: jest.fn(),
    onRedeemCode: jest.fn(),
    onRefresh: jest.fn(),
  };

  it("shows who redeemed a code, limited to six rows", async () => {
    const codes: any[] = [
      { id: "1", code: "AAA", redeemed_at: null },
      { id: "2", code: "BBB", redeemed_at: "x", redeemed_by: "u1" },
      { id: "3", code: "CCC", redeemed_at: "x", redeemed_by: "gone" },
      { id: "4", code: "DDD", redeemed_at: "x", redeemed_by: null },
      { id: "5", code: "EEE" },
      { id: "6", code: "FFF" },
      { id: "7", code: "GGG" },
    ];
    await render(<LifetimePassSection {...props} codes={codes} />);
    expect(screen.getByText("Redeemed by Alice")).toBeTruthy();
    expect(screen.getAllByText("Redeemed by Unknown")).toHaveLength(2);
    expect(screen.queryByText("GGG")).toBeNull();
  });

  it("hides code generation from members, who can still redeem", async () => {
    await render(<LifetimePassSection {...props} isAdmin={false} redeemCode="ABC" />);
    expect(screen.queryByTestId("settings.lifetime_generate")).toBeNull();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/lifetime pass code/),
      "ABC",
    );
    expect(props.setRedeemCode).toHaveBeenCalledWith("ABC");
    await fireEvent.press(screen.getByTestId("settings.lifetime_redeem"));
    expect(props.onRedeemCode).toHaveBeenCalledTimes(1);
  });

  it("is locked without a profile or while busy", async () => {
    const view = await render(
      <LifetimePassSection {...props} currentUser={null} />,
    );
    await fireEvent.press(screen.getByTestId("settings.lifetime_generate"));
    await fireEvent.press(screen.getByTestId("settings.lifetime_redeem"));
    await view.rerender(
      <LifetimePassSection {...props} generating redeeming loading />,
    );
    await fireEvent.press(screen.getByText("Generating..."));
    await fireEvent.press(screen.getByText("Redeeming..."));
    await fireEvent.press(screen.getByText("Refreshing..."));
    expect(props.onGenerateCode).not.toHaveBeenCalled();
    expect(props.onRedeemCode).not.toHaveBeenCalled();
    expect(props.onRefresh).not.toHaveBeenCalled();
  });
});

it("PromoCodeSection generates day and weekend codes", async () => {
  const onGenerateCode = jest.fn();
  await render(
    <PromoCodeSection
      isAdmin
      currentUser={user()}
      codes={[]}
      loading={false}
      generating={false}
      redeeming={false}
      redeemCode=""
      setRedeemCode={jest.fn()}
      onGenerateCode={onGenerateCode}
      onRedeemCode={jest.fn()}
      onRefresh={jest.fn()}
    />,
  );
  await fireEvent.press(screen.getByText("Generate Day Pass Code"));
  await fireEvent.press(screen.getByText("Generate Weekend Pass Code"));
  expect(onGenerateCode.mock.calls).toEqual([["event_day"], ["event_weekend"]]);
});

describe("PhysiologySection", () => {
  const onUpdateWeight = jest.fn();
  const onUpdateGender = jest.fn();
  const renderSection = (over = {}) =>
    render(
      <PhysiologySection
        currentUser={user({ weight_kg: 72, gender: "male", ...over })}
        onUpdateWeight={onUpdateWeight}
        onUpdateGender={onUpdateGender}
      />,
    );

  it("forwards numeric weights only", async () => {
    await renderSection();
    const input = screen.getByDisplayValue("72");
    await fireEvent.changeText(input, "abc");
    await fireEvent(input, "blur");
    await fireEvent.changeText(input, "");
    await fireEvent(input, "blur");
    expect(onUpdateWeight).not.toHaveBeenCalled();
    await fireEvent.changeText(input, "82.5");
    await fireEvent(input, "blur");
    expect(onUpdateWeight).toHaveBeenCalledWith(82.5);
  });

  it("saves once when editing ends, not on each keystroke", async () => {
    await renderSection();
    const input = screen.getByDisplayValue("72");
    await fireEvent.changeText(input, "8");
    await fireEvent.changeText(input, "82,5");
    expect(onUpdateWeight).not.toHaveBeenCalled();
    await fireEvent(input, "submitEditing");
    await fireEvent(input, "blur");
    expect(onUpdateWeight.mock.calls).toEqual([[82.5]]);
  });

  it("keeps the typed text when the profile is refreshed", async () => {
    const view = await renderSection();
    await fireEvent.changeText(screen.getByDisplayValue("72"), "9");
    await view.rerender(
      <PhysiologySection
        currentUser={user({ weight_kg: 70, gender: "male" })}
        onUpdateWeight={onUpdateWeight}
        onUpdateGender={onUpdateGender}
      />,
    );
    expect(screen.getByDisplayValue("9")).toBeTruthy();
  });

  it("saves an unfinished edit when the screen is left", async () => {
    let leave: () => void = () => undefined;
    const navigation: any = {
      addListener: (_event: string, listener: () => void) => {
        leave = listener;
        return () => undefined;
      },
    };
    await render(
      <NavigationContext.Provider value={navigation}>
        <PhysiologySection
          currentUser={user({ weight_kg: 72 })}
          onUpdateWeight={onUpdateWeight}
          onUpdateGender={onUpdateGender}
        />
      </NavigationContext.Provider>,
    );
    await fireEvent.changeText(screen.getByDisplayValue("72"), "90");
    await act(async () => leave());
    expect(onUpdateWeight.mock.calls).toEqual([[90]]);
  });

  it("saves an unfinished edit when unmounted", async () => {
    const view = await renderSection();
    await fireEvent.changeText(screen.getByDisplayValue("72"), "90");
    await view.unmount();
    expect(onUpdateWeight.mock.calls).toEqual([[90]]);
  });

  it("selects a gender", async () => {
    await renderSection();
    await fireEvent.press(screen.getByText("Female"));
    expect(onUpdateGender).toHaveBeenCalledWith("female");
  });

  it("ignores implausible weights", async () => {
    await renderSection();
    const input = screen.getByDisplayValue("72");
    await fireEvent.changeText(input, "8");
    await fireEvent(input, "blur");
    expect(onUpdateWeight).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith("Invalid Weight", expect.any(String));
    expect(screen.getByDisplayValue("72")).toBeTruthy();
  });

  it("shows the default the BAC estimate really uses", async () => {
    await renderSection({ weight_kg: null });
    expect(screen.getByDisplayValue("75")).toBeTruthy();
  });

  it("shows the default for a stored weight the estimate ignores", async () => {
    await renderSection({ weight_kg: 800 });
    expect(screen.getByDisplayValue("75")).toBeTruthy();
  });
});

it("UserSelectionGrid opens the profile, manages and selects users", async () => {
  const onSelectUser = jest.fn();
  const onManageUsers = jest.fn();
  const bob = user({ id: "u2", name: "Bob", is_admin: true });
  await render(
    <UserSelectionGrid
      users={[user(), bob]}
      currentUserId="u1"
      onSelectUser={onSelectUser}
      onManageUsers={onManageUsers}
    />,
  );
  await fireEvent.press(screen.getByText("Trophy Case (Profile)"));
  expect(router.push).toHaveBeenCalledWith("/profile");
  await fireEvent.press(screen.getByText("Manage Users"));
  expect(onManageUsers).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByText("Bob"));
  expect(onSelectUser).toHaveBeenCalledWith(bob);
  expect(screen.getAllByText("Admin")).toHaveLength(1);
});

describe("legal links (ADR 0007)", () => {
  it.each(["privacy", "terms", "imprint", "support"] as const)(
    "opens %s",
    async (doc) => {
      await render(<LegalSection />);
      await fireEvent.press(screen.getByTestId(`legal-link-${doc}`));
      expect(openSpy).toHaveBeenCalledWith(LEGAL_URLS[doc]);
    },
  );

  it("logs a link that cannot be opened", async () => {
    openSpy.mockRejectedValue(new Error("no browser"));
    await render(<LegalSection />);
    await fireEvent.press(screen.getByTestId("legal-link-terms"));
    expect(reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ metadata: { url: LEGAL_URLS.terms } }),
    );
  });

  it("links terms and privacy next to the purchase buttons (3.1.2)", async () => {
    await render(
      <PremiumTierCard
        purchasesEnabled
        eventPassPrice="CHF 4.00"
        onBuyEventPass={jest.fn()}
        onBuyLifetime={jest.fn()}
        onRestorePurchases={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByTestId("settings.paywall_terms_link"));
    openSpy.mockRejectedValueOnce(new Error("no browser"));
    await fireEvent.press(screen.getByTestId("settings.paywall_privacy_link"));
    expect(openSpy.mock.calls).toEqual([
      [LEGAL_URLS.terms],
      [LEGAL_URLS.privacy],
    ]);
    expect(reportError).toHaveBeenCalledTimes(1);
  });
});

describe("moderation (Guideline 1.2)", () => {
  const report = (over = {}): any => ({
    id: "r1",
    createdAt: new Date().toISOString(),
    targetType: "poll",
    targetId: "p1",
    targetUserName: null,
    targetText: "Next bar?",
    targetExists: true,
    reason: "spam",
    note: null,
    reporterName: null,
    ...over,
  });

  it("shows the number of open reports, opens and closes the queue", async () => {
    mockReports.data = [report()];
    await render(<ModerationSection />);
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.queryByTestId("content-reports-modal")).toBeNull();
    await fireEvent.press(screen.getByTestId("settings-open-reports"));
    expect(screen.getByTestId("report-r1")).toBeTruthy();
    await fireEvent.press(screen.getByText("Done"));
    expect(screen.queryByTestId("content-reports-modal")).toBeNull();
  });

  it("refreshes the empty queue and shows a load error", async () => {
    const view = await render(
      <ContentReportsModal visible onClose={jest.fn()} />,
    );
    expect(screen.getByText("No open reports.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("list.refresh"));
    expect(mockReports.refetch).toHaveBeenCalledTimes(1);
    mockReports = { ...mockReports, error: new Error("42501") };
    await view.rerender(<ContentReportsModal visible onClose={jest.fn()} />);
    expect(screen.getByText(/Only admins can review reports/)).toBeTruthy();
  });

  it("deletes reported content after confirmation and shows failures", async () => {
    mockReports.data = [report()];
    await render(<ContentReportsModal visible onClose={jest.fn()} />);
    expect(screen.getByText("By Deleted member")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("report-delete-r1"));
    expect(mockResolve).not.toHaveBeenCalled();
    expect(alertSpy.mock.calls[0]?.[0]).toBe("Delete poll?");
    await pressAlert("Delete");
    expect(mockResolve.mock.calls[0][0]).toEqual({
      reportId: "r1",
      action: "delete_content",
    });
    mockResolve.mock.calls[0][1].onError();
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Error",
      expect.stringContaining("Could not update the report"),
    );
  });

  it("names deleted members when unblocking and reports a failed unblock", async () => {
    mockBlocked = { data: [{ userId: "u2", name: null }], isLoading: false };
    await render(<BlockedMembersSection />);
    await fireEvent.press(screen.getByLabelText("Unblock Deleted member"));
    await pressAlert("Unblock");
    expect(mockUnblock.mock.calls[0][0]).toBe("u2");
    mockUnblock.mock.calls[0][1].onError();
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Error",
      expect.stringContaining("Could not unblock"),
    );
  });
});

it("StartEventModal selects a pass type", async () => {
  const onChangePassType = jest.fn();
  await render(
    <StartEventModal
      beerPrice="5.00"
      onChangeBeerPrice={jest.fn()}
      visible
      eventName=""
      passType="day"
      onChangeEventName={jest.fn()}
      onChangePassType={onChangePassType}
      onCancel={jest.fn()}
      onStart={jest.fn()}
    />,
  );
  await fireEvent.press(screen.getByText(/weekend/i));
  expect(onChangePassType).toHaveBeenCalledWith("week");
});

it("AccountSection offers deletion only for a selected profile (ADR 0002)", async () => {
  const onDelete = jest.fn();
  const view = await render(
    <AccountSection
      userName={null}
      deleting={false}
      onDeleteAccount={onDelete}
    />,
  );
  await fireEvent.press(screen.getByTestId("delete-account-button"));
  await view.rerender(
    <AccountSection userName="Alice" deleting onDeleteAccount={onDelete} />,
  );
  await fireEvent.press(screen.getByTestId("delete-account-button"));
  expect(onDelete).not.toHaveBeenCalled();
  await view.rerender(
    <AccountSection
      userName="Alice"
      deleting={false}
      onDeleteAccount={onDelete}
    />,
  );
  await fireEvent.press(screen.getByTestId("delete-account-button"));
  expect(onDelete).toHaveBeenCalledTimes(1);
});

describe("SettingsSections", () => {
  const setShowEventModal = jest.fn();
  const handleDeleteAccount = jest.fn();
  const renderAll = (over: Record<string, unknown> = {}) => {
    const props: any = {
      currentUser: user(),
      isAdmin: false,
      currentEventRole: null,
      eventPermissions: { canManageEvent: true, canManageMembers: false },
      activeEvent: null,
      eventMembers: [],
      users: [user()],
      notificationPrefs: {},
      userManagement: { newUserName: "", handleDeleteAccount },
      cacheManagement: { cacheStats: { sizeKB: 0, queriesCount: 0 } },
      animationPreferences: { isAudioEnabled: () => true },
      notificationPreferences: {},
      liveBeerLogPreference: {},
      eventManagement: { setShowEventModal },
      lifetimePasses: {},
      eventPasses: {},
      onManageUsers: jest.fn(),
      onUpdateWeight: jest.fn(),
      onUpdateGender: jest.fn(),
      ...over,
    };
    return render(<SettingsSections {...props} />);
  };

  it("opens the start-event dialog", async () => {
    await renderAll();
    await fireEvent.press(screen.getByTestId("settings.start_event"));
    expect(setShowEventModal).toHaveBeenCalledWith(true);
  });

  it("offers deletion, legal links and blocked members to non-admins", async () => {
    await renderAll();
    await fireEvent.press(screen.getByTestId("delete-account-button"));
    expect(handleDeleteAccount).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("legal-link-privacy")).toBeTruthy();
    expect(screen.getByText("Blocked Members")).toBeTruthy();
    expect(screen.queryByTestId("settings-open-reports")).toBeNull();
  });

  it("shows no unlock-code input on App Store builds (3.1.1)", async () => {
    await renderAll({ isAdmin: true });
    expect(screen.queryByText("Promo Codes")).toBeNull();
    expect(screen.queryByText("Lifetime Pass Codes")).toBeNull();
    expect(screen.getByTestId("settings-open-reports")).toBeTruthy();
  });

  describe("Fix Drink Counts", () => {
    const activeEvent = { id: "e1", name: "Night Out" };

    it("is there only during a round", async () => {
      await renderAll();
      expect(screen.queryByText("Fix Drink Counts")).toBeNull();
    });

    it("is missing while the server cannot be reached", async () => {
      await renderAll({ activeEvent: { ...activeEvent, id: "local" } });
      expect(screen.queryByText("Fix Drink Counts")).toBeNull();
    });

    it("shows members themselves and organizers everybody", async () => {
      const view = await renderAll({ activeEvent });
      expect(screen.getByText("Fix Drink Counts")).toBeTruthy();
      expect(screen.getByText("Alice (You)")).toBeTruthy();
      expect(screen.queryByText("Bob")).toBeNull();
      await view.unmount();

      await renderAll({ activeEvent, eventPermissions: { canManageLogs: true } });
      expect(screen.getByText("Bob")).toBeTruthy();
    });
  });
});
