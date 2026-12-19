export interface NotificationTemplate {
  title: string;
  body: string;
  sound?: string;
  priority?: "default" | "normal" | "high" | "max";
  data?: Record<string, any>;
}

export const NotificationTemplates = {
  // Copy here must stay neutral (App Store Guideline 1.4.3): no celebrating
  // drinking quantity or speed, no calls to drink.
  leaderChange: (
    _userName: string,
    eventId?: string,
  ): NotificationTemplate => ({
    title: "Leaderboard update",
    body: "The standings in your round have changed.",
    sound: "default",
    priority: "normal",
    data: {
      type: "leader_change",
      eventId,
    },
  }),

  newRound: (eventName: string, eventId?: string): NotificationTemplate => ({
    title: "🍺 New Round Started",
    body: `${eventName} has started. Open the app to join the tab.`,
    sound: "default",
    priority: "normal",
    data: {
      type: "new_round",
      eventId,
    },
  }),

  milestone: (
    userName: string,
    count: number,
    eventId?: string,
  ): NotificationTemplate => ({
    title: "Check-in",
    body: `${userName === "You" ? "You've" : `${userName} has`} logged ${count} beers this round. Have some water, and never drive after drinking.`,
    sound: "default",
    priority: "normal",
    data: {
      type: "milestone",
      eventId,
      count,
    },
  }),

  newBadge: (badgeName: string): NotificationTemplate => ({
    title: "🏆 New Achievement!",
    body: `You unlocked: ${badgeName}`,
    sound: "default",
    priority: "high",
    data: {
      type: "badge",
      badgeName,
    },
  }),

  roundExpiring: (
    eventName: string,
    hoursLeft: number,
    eventId?: string,
  ): NotificationTemplate => ({
    title: "⏰ Round Expiring Soon",
    body: `${eventName} expires in ${hoursLeft} hour${hoursLeft !== 1 ? "s" : ""}!`,
    sound: "default",
    priority: "normal",
    data: {
      type: "round_expiring",
      eventId,
      hoursLeft,
    },
  }),

  adminBroadcast: (
    message: string,
    senderName: string,
    eventId?: string,
  ): NotificationTemplate => ({
    title: `📢 ${senderName}`,
    body: message,
    sound: "default",
    priority: "high",
    data: {
      type: "admin_broadcast",
      eventId,
      sender: senderName,
    },
  }),
};
