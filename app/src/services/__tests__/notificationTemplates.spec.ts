import { NotificationTemplates } from "../notificationTemplates";

describe("NotificationTemplates", () => {
  // App Store Guideline 1.4.3: push copy must not celebrate drinking
  // quantity/speed or encourage drinking.
  const ENCOURAGING =
    /drink!|took the lead|crush|chug|legend|milestone reached/i;

  it("has no quantity or lead-change templates (Guideline 1.4.3)", () => {
    expect((NotificationTemplates as any).leaderChange).toBeUndefined();
    expect((NotificationTemplates as any).milestone).toBeUndefined();
  });

  it("newRound does not tell people to drink", () => {
    const t = NotificationTemplates.newRound("Friday", "evt_9");
    expect(t.title).toBe("🍺 New Round Started");
    expect(t.body).toBe("Friday has started. Open the app to join the tab.");
    expect(`${t.title} ${t.body}`).not.toMatch(ENCOURAGING);
    expect(t.data).toEqual({ type: "new_round", eventId: "evt_9" });
  });

  it("roundExpiring pluralizes hours", () => {
    const t1 = NotificationTemplates.roundExpiring("My Event", 1, "evt_2");
    expect(t1.body).toContain("1 hour!");

    const t2 = NotificationTemplates.roundExpiring("My Event", 2, "evt_2");
    expect(t2.body).toContain("2 hours!");
    expect(t2.data).toEqual({
      type: "round_expiring",
      eventId: "evt_2",
      hoursLeft: 2,
    });
  });

  it("adminBroadcast includes sender and eventId", () => {
    const t = NotificationTemplates.adminBroadcast("Hello", "Bob", "evt_3");
    expect(t.title).toBe("📢 Bob");
    expect(t.body).toBe("Hello");
    expect(t.priority).toBe("high");
    expect(t.data).toEqual({
      type: "admin_broadcast",
      eventId: "evt_3",
      sender: "Bob",
    });
  });
});
