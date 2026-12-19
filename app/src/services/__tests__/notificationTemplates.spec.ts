import { NotificationTemplates } from "../notificationTemplates";

describe("NotificationTemplates", () => {
  // App Store Guideline 1.4.3: push copy must not celebrate drinking
  // quantity/speed or encourage drinking.
  const ENCOURAGING =
    /drink!|took the lead|crush|chug|legend|milestone reached/i;

  it("leaderChange is a neutral standings update", () => {
    const t = NotificationTemplates.leaderChange("Alice", "evt_1");
    expect(t.title).toBe("Leaderboard update");
    expect(t.body).toBe("The standings in your round have changed.");
    expect(`${t.title} ${t.body}`).not.toMatch(ENCOURAGING);
    expect(t.sound).toBe("default");
    expect(t.priority).toBe("normal");
    expect(t.data).toEqual({ type: "leader_change", eventId: "evt_1" });
  });

  it("newRound does not tell people to drink", () => {
    const t = NotificationTemplates.newRound("Friday", "evt_9");
    expect(t.title).toBe("🍺 New Round Started");
    expect(t.body).toBe("Friday has started. Open the app to join the tab.");
    expect(`${t.title} ${t.body}`).not.toMatch(ENCOURAGING);
    expect(t.data).toEqual({ type: "new_round", eventId: "evt_9" });
  });

  it("milestone is a responsible-drinking check-in, not a reward", () => {
    const t = NotificationTemplates.milestone("You", 10, "evt_4");
    expect(t.title).toBe("Check-in");
    expect(t.body).toBe(
      "You've logged 10 beers this round. Have some water, and never drive after drinking.",
    );
    expect(`${t.title} ${t.body}`).not.toMatch(ENCOURAGING);
    expect(t.data).toEqual({ type: "milestone", eventId: "evt_4", count: 10 });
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
