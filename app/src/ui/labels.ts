export const labels = {
  home: {
    startRound: {
      testID: "home.start_round",
      accessibilityLabel: "Start round",
    },
    joinRound: {
      testID: "home.join_round",
      accessibilityLabel: "Scan a QR code to join a round",
    },
    whoPays: { testID: "home.who_pays", accessibilityLabel: "Who pays" },
    shareBill: { testID: "home.share_bill", accessibilityLabel: "Share bill" },
    export: { testID: "home.export", accessibilityLabel: "Export data" },
    scan: { testID: "home.scan", accessibilityLabel: "Scan QR" },
    prost: { testID: "home.prost", accessibilityLabel: "Send Prost toast" },
    extendRound: {
      testID: "home.extend_round",
      accessibilityLabel: "Extend round to 3 days",
    },
    endRound: { testID: "home.end_round", accessibilityLabel: "End round" },
    invite: { testID: "home.invite", accessibilityLabel: "Invite friends" },
  },
  ranking: {
    share: { testID: "ranking.share", accessibilityLabel: "Share leaderboard" },
    prost: { testID: "ranking.prost", accessibilityLabel: "Send Prost toast" },
  },
  add: {
    addBeer: { testID: "add.add_beer" },
    stampQr: { testID: "add.stamp_qr", accessibilityLabel: "Stamp QR" },
    userQr: { testID: "add.user_qr", accessibilityLabel: "User QR" },
    participantQr: {
      testID: "add.participant_qr",
      accessibilityLabel: "Participant QR",
    },
    shareQr: { testID: "add.share_qr", accessibilityLabel: "Share QR" },
  },
  settings: {
    switchUser: {
      testID: "settings.switch_user",
      accessibilityLabel: "Switch user",
    },
    addUser: { testID: "settings.add_user", accessibilityLabel: "Add user" },
    startEvent: {
      testID: "settings.start_event",
      accessibilityLabel: "Start new event",
    },
    resetEvent: {
      testID: "settings.reset_event",
      accessibilityLabel: "Reset event data",
    },
    pourAnimation: {
      testID: "settings.pour_animation",
      accessibilityLabel: "Toggle pour animation",
    },
    lifetimeGenerate: {
      testID: "settings.lifetime_generate",
      accessibilityLabel: "Generate lifetime code",
    },
    lifetimeRedeem: {
      testID: "settings.lifetime_redeem",
      accessibilityLabel: "Redeem lifetime code",
    },
    liveBeerLog: {
      testID: "settings.live_beer_log",
      accessibilityLabel: "Toggle live beer log updates",
    },
    eventTemplate: (id: string) => ({
      testID: `start_event.template.${id}`,
      accessibilityLabel: `Select ${id} event template`,
    }),
    drinkMode: (id: string) => ({
      testID: `start_event.drink_mode.${id}`,
      accessibilityLabel: `Select ${id} drink mode`,
    }),
    accentTheme: (id: string) => ({
      testID: `start_event.theme.${id}`,
      accessibilityLabel: `Select ${id} accent theme`,
    }),
  },
  comments: {
    list: { testID: "comments.list", accessibilityLabel: "Comments list" },
    input: { testID: "comments.input", accessibilityLabel: "Comment input" },
    submitButton: {
      testID: "comments.submit_button",
      accessibilityLabel: "Submit comment",
    },
    deleteButton: {
      testID: "comments.delete_button",
      accessibilityLabel: "Delete comment",
    },
    commentItem: {
      testID: "comments.comment_item",
      accessibilityLabel: "Comment",
    },
    toggleButton: {
      testID: "comments.toggle_button",
      accessibilityLabel: "Toggle comments",
    },
  },
  profile: {
    costSummary: {
      testID: "profile.cost_summary",
      accessibilityLabel: "Cost summary card",
    },
    totalCost: {
      testID: "profile.total_cost",
      accessibilityLabel: "Total cost",
    },
    // No label here: its drink word depends on the round.
    beerCount: { testID: "profile.beer_count" },
    pricePerBeer: {
      testID: "profile.price_per_beer",
      accessibilityLabel: "Price",
    },
  },
};
