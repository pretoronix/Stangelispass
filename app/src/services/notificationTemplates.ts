export interface NotificationTemplate {
  title: string;
  body: string;
  sound?: string;
  priority?: "default" | "normal" | "high" | "max";
  data?: Record<string, any>;
}

export const NotificationTemplates = {
  // Copy here must stay neutral (App Store Guideline 1.4.3): no celebrating
  // drinking quantity or speed, no calls to drink. Leader-change and
  // "N beers" pushes were retired entirely (20261219002100).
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

  eventPoll: (
    question: string,
    creatorName: string,
    eventId?: string,
    pollId?: string,
  ): NotificationTemplate => ({
    title: `📊 New Poll from ${creatorName}`,
    body: question,
    sound: "default",
    priority: "normal",
    data: {
      type: "event_poll",
      eventId,
      pollId,
    },
  }),
};
