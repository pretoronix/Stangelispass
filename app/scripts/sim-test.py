#!/usr/bin/env python3
"""UI tests of the app in the iOS simulator, against a LOCAL Supabase only.

    AXE=/path/to/axe python3 scripts/sim-test.py            # everything
    python3 scripts/sim-test.py timeline split              # tests whose name contains one of the words
    python3 scripts/sim-test.py --list

Needs: `supabase start`, scripts/seed-staging.sql in that database, a build from
scripts/sim-build.sh with the local URL, and AXe. See docs/testing/simulator-tests.md.
"""

import argparse
import datetime as dt
import fcntl
import os
import re
import sys
import tempfile
import time
import traceback
import uuid

from sim_driver import CheckFailed, Database, Simulator

LENA, JONAS, MIRA, TIMO, FABI = (f"5eed0000-0000-4000-8000-00000000000{n}" for n in range(1, 6))
NORA, LONG = (f"51e57000-0000-4000-8000-00000000000{n}" for n in (6, 7))
NAMES = {
    LENA: "Lena", JONAS: "Jonas", MIRA: "Mira", TIMO: "Timo", FABI: "Fabi",
    NORA: "Nora", LONG: "Maximiliane-Konstantina von Hohenberg",
}
#: The simulator user. An admin, and the organizer of every round made here.
SELF = LENA
ROUND_PREFIX = "51e57001"
LINE_COLOURS = {(0x33, 0x8C, 0xED), (0xE7, 0x66, 0x24), (0x00, 0xA8, 0x88), (0xD2, 0x8E, 0x05), (0xE2, 0x4D, 0x8B)}

TESTS = []


def test(function):
    TESTS.append(function)
    return function


def check(condition, message):
    if not condition:
        raise CheckFailed(message)


def close_to(a, b, tolerance=12):
    return all(abs(x - y) <= tolerance for x, y in zip(a, b))


class Suite:
    def __init__(self, ui, db):
        self.ui, self.db = ui, db
        self.now = dt.datetime.now().astimezone()
        self.event = None

    # --- data ------------------------------------------------------------
    def prepare(self):
        check(self.db.sql(f"SELECT count(*) FROM users WHERE id = '{LENA}'") == "1", "seed-staging.sql has not been run")
        people = ", ".join(f"('{i}', '{NAMES[i]}')" for i in (NORA, LONG))
        self.db.sql(f"""
            DELETE FROM events WHERE id::text LIKE '{ROUND_PREFIX}-%';
            INSERT INTO users (id, name) VALUES {people} ON CONFLICT (id) DO NOTHING;
        """)

    def time(self, minutes_ago):
        return self.now - dt.timedelta(minutes=minutes_ago)

    def clock(self, minutes_ago):
        return self.time(minutes_ago).strftime("%H:%M")

    def round(self, beers, members=(JONAS, MIRA, TIMO), name="Sim Round"):
        """New active round; `beers` = [(user, minutes ago)]. The app takes the newest active one."""
        self.now = dt.datetime.now().astimezone()
        self.event = f"{ROUND_PREFIX}-{str(uuid.uuid4())[9:]}"
        started = self.time(max([m for _, m in beers], default=0) + 5)
        self.db.sql(f"""
            UPDATE events SET is_active = FALSE WHERE is_active;
            INSERT INTO events (id, name, created_by, is_active, pass_type, beer_price, expires_at, created_at)
            VALUES ('{self.event}', '{name}', '{SELF}', TRUE, 'free', 4.50, now() + interval '20 hours', '{started.isoformat()}');
        """)
        others = [m for m in members if m != SELF]
        if others:
            self.db.sql(
                "INSERT INTO event_memberships (event_id, user_id, role, status, invited_by) VALUES "
                + ", ".join(f"('{self.event}', '{m}', 'member', 'active', '{SELF}')" for m in others)
                + " ON CONFLICT (event_id, user_id) DO NOTHING"
            )
        self.drink(beers)

    def drink(self, beers):
        """One statement per beer, oldest first: that is the order the server counts in."""
        ordered = sorted(beers, key=lambda beer: -beer[1])
        self.db.sql("".join(
            "INSERT INTO beers (user_id, event_id, added_by, created_at) VALUES "
            f"('{user}', '{self.event}', '{user}', '{self.time(minutes).isoformat()}');\n"
            for user, minutes in ordered
        ))

    # --- app -------------------------------------------------------------
    def tab(self, title):
        # React Navigation labels a tab "Ranking, tab, 3 of 6".
        self.ui.tap(match=rf"^{title}(, tab.*)?$|^{title}, ")

    def sign_in(self):
        """Passes the age gate and selects Lena, whatever state the simulator is in."""
        self.ui.launch()
        deadline = time.monotonic() + 40
        while not self.ui.find(match=r"^Settings, "):
            gate = self.ui.find(id="age-gate-confirm")
            if gate:
                self.ui.tap_at(*gate.center)
            check(time.monotonic() < deadline, "neither the age gate nor the tab bar appeared")
            time.sleep(0.5)
        self.tab("Settings")
        self.ui.wait(label="Settings")
        time.sleep(1)
        if not self.ui.find(match="^No user selected"):
            return
        # Admin profiles cannot be claimed in the app: hand Lena to the newest anonymous login, this app.
        self.db.sql(f"""
            UPDATE users SET owner_auth_id = (SELECT user_id FROM auth.sessions ORDER BY created_at DESC LIMIT 1)
             WHERE id = '{SELF}'
        """)
        row = self.ui.scroll_to(match=rf"\b{NAMES[SELF]}\b")
        self.ui.tap_at(*row.center)
        for button in ("Allow", "OK"):
            try:
                self.ui.tap(6, label=button)
            except CheckFailed:
                pass
        self.ui.wait_gone(match="^No user selected")

    def open(self, view=None):
        """Fresh start, then the Ranking tab."""
        self.ui.launch()
        self.ui.wait(30, match=r"^Ranking, ")
        self.tab("Ranking")
        if view:
            self.show(view)

    def show(self, view):
        self.ui.tap(id=f"ranking.view.{view}")

    def rows(self):
        # iOS sometimes reports a row twice.
        labels = [e.label for e in self.ui.elements() if e.label[:1].isdigit() and ". " in e.label[:4]]
        return list(dict.fromkeys(labels))

    def expect_rows(self, *expected, timeout=12):
        deadline = time.monotonic() + timeout
        while (rows := self.rows()) != list(expected):
            check(time.monotonic() < deadline, f"rows {rows}, expected {list(expected)}")
            time.sleep(0.3)

    def home_action(self, identifier):
        """The buttons of the round banner scroll sideways, in either direction."""
        for _ in range(8):
            button = self.ui.settled(20, id=identifier)
            if 60 < button.center[0] < 340:
                self.ui.tap(id=identifier)
                return
            distance = max(-120, min(120, button.center[0] - 200))
            # Slowly, so that it stops where the finger does.
            self.ui.swipe_sideways(200 + distance, 200 - distance, button.center[1], duration=1.2)
        raise CheckFailed(f"cannot scroll to {identifier}")

    def until(self, condition, message, timeout=15):
        deadline = time.monotonic() + timeout
        while not condition():
            check(time.monotonic() < deadline, message)
            time.sleep(0.3)

    def chip(self, user):
        return self.ui.wait(id=f"ranking.timeline.toggle.{user}")

    def shown_lines(self):
        """Names in the spoken description of the timeline."""
        label = self.ui.wait(match=r"^Beers over time\. ").label
        return label.removeprefix("Beers over time. ").split(", ")


EVENING = [
    # Jonas leads first, Lena overtakes at 90 and Jonas ties at 60, Mira stays behind.
    (JONAS, 180), (LENA, 170), (JONAS, 150), (LENA, 120), (LENA, 90), (JONAS, 60), (LENA, 45), (MIRA, 30),
]


# --- Ranking: list -------------------------------------------------------
@test
def list_shows_order_leader_and_bars(s):
    s.round(EVENING)
    s.open()
    s.expect_rows("1. Lena, 4 beers, leader", "2. Jonas, 3 beers", "3. Mira, 1 beer", "4. Timo, 0 beers")
    pixel = s.ui.pixels("list")
    for user, share in ((LENA, 1), (JONAS, 0.75), (MIRA, 0.25), (TIMO, 0)):
        row = s.ui.find(match=rf"^\d\. {NAMES[user]}, ")
        # Along the top edge, above the text: orange up to the share, then grey.
        line = [pixel(row.x + row.w * i / 200, row.y + 6) for i in range(200)]
        filled = max((i + 1 for i, (red, _, blue) in enumerate(line) if 40 < red - blue < 150), default=0) / 200
        check(abs(filled - share) < 0.03, f"{NAMES[user]}: bar fills {filled:.0%}, expected {share:.0%}")


@test
def lead_line_names_leader_since_and_changes(s):
    s.round(EVENING)
    s.open()
    expected = f"Lena has led since {s.clock(90)} · 1 lead change"
    s.ui.wait(label=expected)
    for view in ("timeline", "split", "list"):
        s.show(view)
        s.ui.wait(label=expected)


@test
def tie_keeps_the_earlier_leader(s):
    s.round([(MIRA, 100), (JONAS, 90), (JONAS, 60), (MIRA, 30)])
    s.open()
    s.expect_rows("1. Jonas, 2 beers, leader", "1. Mira, 2 beers", "3. Lena, 0 beers", "3. Timo, 0 beers")
    s.ui.wait(label=f"Jonas has led since {s.clock(60)} · 1 lead change")


@test
def long_press_opens_moderation_for_others_only(s):
    s.round(EVENING)
    s.open()
    s.ui.tap(match=r"^1\. Lena", hold=0.8)
    time.sleep(1)
    check(not s.ui.find(id="moderation-block"), "moderation sheet opened for yourself")
    s.ui.tap(match=r"^2\. Jonas", hold=0.8)
    s.ui.wait(id="moderation-block")
    s.ui.wait(id="moderation-report-profile")


@test
def row_opens_details_and_jumps_to_the_timeline(s):
    s.round([*EVENING, (FABI, 25), (FABI, 20), (FABI, 15), (TIMO, 12), (TIMO, 10), (MIRA, 8)], members=[JONAS, MIRA, TIMO, FABI, NORA])
    s.open()
    s.ui.tap(match=r"^\d\. Nora, 0 beers")
    s.ui.wait(id=f"ranking.row.timeline.{NORA}")
    s.ui.screenshot("row-details")
    s.ui.tap(id=f"ranking.row.timeline.{NORA}")
    s.ui.wait(match=r"^Beers over time\. .*Nora 0")


@test
def nobody_gets_a_medal_without_a_beer(s):
    s.round([])
    s.open()
    s.ui.wait(match=r"^1\. .*, 0 beers$")
    row = s.ui.find(match=r"^1\. .*, 0 beers$")
    pixel = s.ui.pixels("no-beers")
    gold = sum(
        close_to(pixel(x, y), (0xFF, 0xD7, 0x00), 20)
        for x in range(int(row.x), int(row.x) + 50) for y in range(int(row.y), int(row.y + row.h))
    )
    check(gold < 5, "a gold medal for zero beers")


# --- Ranking: timeline ---------------------------------------------------
@test
def timeline_draws_lines_and_lead_history(s):
    s.round(EVENING)
    s.open("timeline")
    s.ui.wait(label="Beers over time. Lena 4, Jonas 3, Mira 1, Timo 0")
    s.ui.wait(label=f"Jonas led {s.clock(180)} to {s.clock(90)}")
    s.ui.wait(label=f"Lena led {s.clock(90)} to {s.clock(30)}")
    chart = s.ui.wait(match=r"^Beers over time\. ")
    pixel = s.ui.pixels("timeline")
    seen = {
        colour
        for colour in LINE_COLOURS
        for x in range(int(chart.x) + 30, int(chart.x + chart.w) - 100)
        for y in range(int(chart.y), int(chart.y + chart.h), 3)
        if close_to(pixel(x, y), colour, 24)
    }
    check(len(seen) == 4, f"{len(seen)} line colours drawn, expected 4")


@test
def timeline_limits_to_five_people(s):
    people = [JONAS, MIRA, TIMO, FABI, NORA, LONG]
    beers = [(user, 200 - 10 * i - 20 * n) for i, user in enumerate(people) for n in range(6 - i)]
    s.round([*beers, (LENA, 1)], members=people)
    s.open("timeline")
    # Top 4 plus yourself, although two others are ahead of you.
    check(s.shown_lines() == ["Jonas 6", "Mira 5", "Timo 4", "Fabi 3", "Lena 1"], f"opens with {s.shown_lines()}")
    s.ui.wait(label="Up to 5 people. Tap one to remove them.")
    check(not s.chip(NORA).enabled, "a sixth person can be picked")

    s.ui.tap(id=f"ranking.timeline.toggle.{JONAS}")
    s.ui.tap(id=f"ranking.timeline.toggle.{LONG}")
    expected = ["Mira 5", "Timo 4", "Fabi 3", f"{NAMES[LONG]} 1", "Lena 1"]
    deadline = time.monotonic() + 5
    while (lines := s.shown_lines()) != expected:
        check(time.monotonic() < deadline, f"after the swap: {lines}")
        time.sleep(0.3)

    s.show("split")
    s.show("timeline")
    check(s.shown_lines() == expected, "the picked people are lost after switching views")
    s.ui.screenshot("timeline-seven-people")


@test
def timeline_shows_dates_for_a_long_round(s):
    s.round([(JONAS, 60 * 50), (LENA, 60 * 40), (LENA, 60 * 20), (JONAS, 60)])
    s.open("timeline")
    day = lambda minutes: f"{s.time(minutes).day} {s.time(minutes):%b}"
    s.ui.wait(label=f"Lena led {day(60 * 20)} to {day(60)}")
    since = s.time(60 * 20)
    when = f"{since:%H:%M}" if since.date() == s.now.date() else f"{since.day} {since:%b, %H:%M}"
    s.ui.wait(label=f"Lena has led since {when} · 1 lead change")


@test
def more_beers_rank_first(s):
    # Lena overtakes once (3 extra points); then Jonas drinks past her.
    s.round([(JONAS, 90), (LENA, 80), (LENA, 70), (JONAS, 60), (JONAS, 50), (JONAS, 40)])
    s.open()
    s.ui.screenshot("fewer-beers-first")
    s.expect_rows("1. Jonas, 4 beers, leader", "2. Lena, 2 beers", "3. Mira, 0 beers", "3. Timo, 0 beers", timeout=6)


# --- Ranking: split ------------------------------------------------------
@test
def split_shows_counts_and_percentages(s):
    s.round(EVENING)
    s.open("split")
    s.ui.wait(label="Lena: 4 beers, 50%")
    for expected in ("Jonas: 3 beers, 38%", "Timo: 0 beers, 0%"):
        s.ui.wait(label=expected)
    s.ui.wait(label="Mira: 1 beer, 13%")
    s.ui.screenshot("split")


# --- Ranking: little or no data, live changes ----------------------------
@test
def hints_below_three_beers(s):
    s.round([(LENA, 20), (JONAS, 10)])
    s.open("timeline")
    s.ui.wait(label="The timeline starts at three beers.")
    s.show("split")
    s.ui.wait(label="The split starts at three beers.")
    check(not s.ui.find(match="has led since"), "lead line below three beers")


@test
def live_beers_change_chart_and_leader(s):
    s.round([(JONAS, 60), (LENA, 50), (JONAS, 40)])
    s.open("timeline")
    s.ui.wait(label="Beers over time. Jonas 2, Lena 1, Mira 0, Timo 0")
    s.ui.wait(label=f"Jonas has led since {s.clock(60)} · No lead changes")
    check(not s.ui.find(label="Who led when"), "lead history although the lead never changed")
    # Someone else's phone: nothing is touched here.
    s.drink([(LENA, 5), (LENA, 2)])
    s.ui.wait(20, label="Beers over time. Lena 3, Jonas 2, Mira 0, Timo 0")
    s.ui.wait(label=f"Lena has led since {s.clock(2)} · 1 lead change")
    s.ui.wait(label="Who led when")
    s.db.sql(f"DELETE FROM beers WHERE id = (SELECT id FROM beers WHERE event_id = '{s.event}' ORDER BY created_at DESC LIMIT 1)")
    s.ui.wait(20, label="Beers over time. Jonas 2, Lena 2, Mira 0, Timo 0")
    s.ui.wait(label=f"Jonas has led since {s.clock(60)} · No lead changes")


@test
def add_beer_in_the_app_updates_the_ranking(s):
    s.round([(JONAS, 60), (LENA, 50)])
    s.open()
    s.tab("Add")
    s.ui.tap(label="Mira")
    s.ui.tap(id="add.add_beer")
    deadline = time.monotonic() + 15
    query = f"SELECT count(*) FROM beers WHERE event_id = '{s.event}' AND user_id = '{MIRA}'"
    while s.db.sql(query) != "1":
        check(time.monotonic() < deadline, "the beer was not stored")
        time.sleep(0.3)
    time.sleep(3)  # the pour animation covers the tab bar
    s.tab("Ranking")
    s.ui.wait(match=r"^\d\. Mira, 1 beer$")
    s.show("split")
    s.ui.wait(label="Mira: 1 beer, 33%")


@test
def cold_link_to_ranking_updates_live(s):
    """Opened by link, Home (which listens for changes) was never on screen."""
    s.round([(JONAS, 60), (LENA, 50), (JONAS, 40)])
    s.ui.stop()
    s.ui.open_url("stangelispass://ranking")
    try:
        s.ui.tap(4, label="Open")
    except CheckFailed:
        pass
    s.expect_rows("1. Jonas, 2 beers, leader", "2. Lena, 1 beer", "3. Mira, 0 beers", "3. Timo, 0 beers", timeout=30)
    s.drink([(MIRA, 1)])
    s.ui.wait(20, match=r"^\d\. Mira, 1 beer$")


@test
def another_round_starts_with_the_list(s):
    s.round(EVENING)
    s.open("split")
    s.ui.wait(label="Lena: 4 beers, 50%")
    s.round([(MIRA, 30), (MIRA, 20), (TIMO, 10)], name="Second Round")
    s.tab("Home")
    s.ui.swipe(300, 700)
    s.ui.wait(20, label="Second Round")
    s.tab("Ranking")
    s.expect_rows("1. Mira, 2 beers, leader", "2. Timo, 1 beer", "3. Lena, 0 beers", "3. Jonas, 0 beers")


@test
def thousand_beers_hide_the_lead_but_keep_totals(s):
    # The server returns the newest 1000 rows only.
    s.round([(JONAS if i % 2 else LENA, 1100 - i) for i in range(1003)])
    s.open("timeline")
    s.ui.wait(20, label="Beers over time. Lena 502, Jonas 501, Mira 0, Timo 0")
    check(not s.ui.find(match="has led since"), "lead line although the oldest beers are missing")
    check(not s.ui.find(label="Who led when"), "lead history although the oldest beers are missing")
    # Her beers of all rounds count for the estimate on Home.
    s.db.sql(f"DELETE FROM events WHERE id = '{s.event}'")


@test
def largest_text_size_keeps_the_ranking_usable(s):
    s.round(EVENING)
    s.ui.text_size("accessibility-extra-extra-extra-large")
    try:
        s.open()
        s.ui.wait(match=r"^1\. Lena, 4 beers, leader$")
        s.ui.screenshot("large-text-list")
        for view in ("timeline", "split"):
            s.show(view)
            time.sleep(1)
            s.ui.screenshot(f"large-text-{view}")
    finally:
        s.ui.text_size("large")


# --- Core flows ----------------------------------------------------------
@test
def home_shows_leader_total_and_bill(s):
    # 4 beers and 3 points for overtaking Jonas, against his 3.
    s.round(EVENING)
    s.ui.launch()
    for expected in ("Leader: Lena (+4 pts)", "8", "36.00 CHF"):
        s.ui.wait(20, label=expected)


@test
def history_removes_a_beer_after_confirmation(s):
    s.round([(JONAS, 60), (LENA, 50), (LENA, 5)])
    s.ui.launch()
    s.tab("History")
    count = f"SELECT count(*) FROM beers WHERE event_id = '{s.event}'"
    s.ui.tap(label="Remove beer")
    s.ui.tap(label="Cancel")
    s.ui.wait_gone(label="Cancel")
    check(s.db.sql(count) == "3", "removed although cancelled")
    s.ui.tap(label="Remove beer")
    s.ui.tap(label="Remove")
    s.until(lambda: s.db.sql(count) == "2", "the beer is still stored")
    s.tab("Ranking")
    s.ui.wait(match=r"^\d\. Lena, 1 beer$")


@test
def history_comment_is_sent_with_one_tap(s):
    s.round([(JONAS, 60)])
    s.ui.launch()
    s.tab("History")
    s.ui.tap(label="Toggle comments")
    s.ui.tap(match=r"^Add a comment")
    s.ui.type("Cheers from the simulator")
    s.ui.tap(id="comments.submit_button")
    query = f"SELECT text FROM comments c JOIN beers b ON b.id = c.beer_id WHERE b.event_id = '{s.event}'"
    s.until(lambda: s.db.sql(query) == "Cheers from the simulator", "the comment was not stored")
    s.ui.wait(match="Cheers from the simulator")


def beer_of(s, user):
    return s.db.sql(f"SELECT id FROM beers WHERE event_id = '{s.event}' AND user_id = '{user}' ORDER BY created_at DESC LIMIT 1")


def live_history(s, on):
    """Settings > Live Beer Log Updates; off by default."""
    s.tab("Settings")
    switch = s.ui.scroll_to(id="settings.live_beer_log")
    if switch.value != ("1" if on else "0"):
        s.ui.toggle(switch)
        s.until(lambda: s.ui.find(id="settings.live_beer_log").value == ("1" if on else "0"), "the switch did not move")
    s.ui.launch()


@test
def history_reaction_is_stored_and_taken_back(s):
    s.round([(JONAS, 60)])
    beer = beer_of(s, JONAS)
    s.ui.launch()
    s.tab("History")
    stored = f"SELECT count(*) FROM beer_reactions WHERE beer_id = '{beer}' AND user_id = '{SELF}' AND emoji = 'fire'"
    s.ui.tap(id=f"reactions.pill.{beer}.fire")
    s.until(lambda: s.db.sql(stored) == "1", "the reaction was not stored")
    s.ui.wait(label="Fire, 1 reaction")
    s.ui.screenshot("reaction")
    s.ui.tap(id=f"reactions.pill.{beer}.fire")
    s.until(lambda: s.db.sql(stored) == "0", "the reaction is still stored")
    s.ui.wait(label="React with Fire")


@test
def history_pull_shows_reactions_of_others(s):
    s.round([(JONAS, 60)])
    beer = beer_of(s, JONAS)
    s.ui.launch()
    live_history(s, False)
    s.tab("History")
    s.ui.wait(label="React with Clap")
    time.sleep(1)
    s.db.sql(f"INSERT INTO beer_reactions (beer_id, user_id, emoji) VALUES ('{beer}', '{MIRA}', 'clap')")
    s.ui.swipe(300, 700)
    s.ui.wait(10, label="Clap, 1 reaction")


@test
def history_live_follows_what_others_take_back(s):
    s.round([(JONAS, 60), (MIRA, 50)])
    beer = beer_of(s, JONAS)
    s.db.sql(f"INSERT INTO beer_reactions (beer_id, user_id, emoji) VALUES ('{beer}', '{MIRA}', 'clap')")
    s.ui.launch()
    live_history(s, True)
    try:
        s.tab("History")
        s.ui.wait(label="Clap, 1 reaction")
        time.sleep(3)  # subscription
        s.db.sql(f"INSERT INTO beer_reactions (beer_id, user_id, emoji) VALUES ('{beer}', '{TIMO}', 'clap')")
        s.ui.wait(10, label="Clap, 2 reactions")
        s.db.sql(f"DELETE FROM beer_reactions WHERE beer_id = '{beer}' AND user_id = '{TIMO}'")
        s.ui.wait(10, label="Clap, 1 reaction")
        s.db.sql(f"DELETE FROM beers WHERE id = '{beer}'")
        s.ui.wait_gone(10, id=f"reactions.pill.{beer}.clap")
    finally:
        live_history(s, False)


@test
def prost_is_shown_and_can_be_returned(s):
    s.round([(JONAS, 60)])
    s.open()
    s.ui.wait(id="ranking.prost")
    time.sleep(3)  # subscription
    s.db.sql(f"""
        SELECT realtime.send(
          jsonb_build_object('senderId', '{JONAS}', 'senderName', 'Jonas',
                             'sentAt', floor(extract(epoch FROM clock_timestamp()) * 1000)),
          'prost', 'round_prost_{s.event}', FALSE)
    """)
    s.ui.wait(3, match="^Jonas raised a glass")
    s.ui.screenshot("prost-banner")
    s.ui.wait(1, id="prost.banner.back")
    s.ui.wait_gone(match="raised a glass")
    s.ui.tap(id="ranking.prost")
    s.ui.wait(3, match="^Lena raised a glass")
    check(not s.ui.wait(id="ranking.prost").enabled, "Prost can be sent again at once")
    s.until(lambda: s.ui.find(id="ranking.prost").enabled, "Prost stays blocked", timeout=25)


@test
def poll_counts_votes_from_two_people(s):
    s.round(EVENING)
    poll = str(uuid.uuid4())
    s.db.sql(f"""
        INSERT INTO event_polls (id, event_id, created_by, question, options)
        VALUES ('{poll}', '{s.event}', '{JONAS}', 'Next bar?', '["Old Town", "Harbour"]');
        INSERT INTO event_poll_votes (poll_id, user_id, option_index) VALUES ('{poll}', '{JONAS}', 0);
    """)
    s.ui.launch()
    s.home_action("home.polls")
    s.ui.tap(id=f"polls.vote.{poll}.1")
    votes = f"SELECT count(*) FROM event_poll_votes WHERE poll_id = '{poll}' AND option_index = 1"
    s.until(lambda: s.db.sql(votes) == "1", "the vote was not stored")
    s.ui.wait(match="2 votes")
    s.ui.tap(id="polls.close")


@test
def round_ends_and_a_new_one_starts_with_a_price(s):
    s.round(EVENING, name="Last Orders")
    s.db.sql(f"UPDATE users SET free_event_credits = 1 WHERE id = '{SELF}'")
    s.ui.launch()
    s.home_action("home.end_round")
    s.ui.wait(label="End Round?")
    s.ui.tap(label="End Round")
    s.until(lambda: s.db.sql(f"SELECT is_active FROM events WHERE id = '{s.event}'") == "f", "the round is still active")
    s.ui.tap(label="Close")
    s.tab("Ranking")
    s.ui.wait(label="No active round")
    check(not s.ui.find(id="ranking.view.timeline"), "chart switch without a round")

    s.tab("Rounds")
    s.ui.tap(id="history.search")
    s.ui.type("last ord")
    s.ui.wait(match="Last Orders")
    s.ui.launch()

    s.ui.tap(20, id="home.start_round")
    s.ui.tap(id="start_round.price")
    s.ui.tap(id="start_round.price", hold=0.8)
    s.ui.tap(label="Select All")
    s.ui.type("5,50")
    s.ui.tap(label="Start")
    price = f"SELECT beer_price FROM events WHERE is_active AND created_by = '{SELF}' ORDER BY created_at DESC LIMIT 1"
    s.until(lambda: s.db.sql(price) in ("5.5", "5.50"), f"stored price {s.db.sql(price)!r}, expected 5.50")
    s.tab("Ranking")
    s.ui.wait(match=r"^1\. Lena, 0 beers$")
    check(not s.ui.find(match="has led since"), "a leader in a round without beers")
    # The app chose the id, so prepare() would not find this round.
    s.db.sql(f"DELETE FROM events WHERE is_active AND created_by = '{SELF}'")


@test
def pour_animation_switch_survives_a_restart(s):
    s.ui.launch()
    s.tab("Settings")
    before = s.ui.wait(id="settings.pour_animation").value
    for expected in ("0" if before == "1" else "1", before):
        switch = s.ui.scroll_to(id="settings.pour_animation")
        s.ui.toggle(switch)
        s.until(lambda: s.ui.find(id="settings.pour_animation").value == expected, "the switch did not move")
        s.ui.launch()
        s.tab("Settings")
        now = s.ui.wait(id="settings.pour_animation").value
        check(now == expected, f"after the restart {now}, expected {expected}")


# --- Party presets, passes and starting a round ----------------------------
def no_round(s):
    s.db.sql("UPDATE events SET is_active = FALSE WHERE is_active")


def passes(s, free=0, day=0, weekend=0):
    s.db.sql(f"""
        UPDATE users SET free_event_credits = {free}, paid_event_credits_day = {day},
               paid_event_credits_weekend = {weekend}, lifetime_pass = FALSE, subscription_tier = 'pilsner'
         WHERE id = '{SELF}'
    """)


def newest_round(s, columns):
    return s.db.sql(f"SELECT {columns} FROM events WHERE created_by = '{SELF}' ORDER BY created_at DESC LIMIT 1")


def drop_newest_round(s):
    # The app chose the id, so prepare() would not find this round.
    s.db.sql(f"DELETE FROM events WHERE is_active AND created_by = '{SELF}'")


@test
def bride_preset_sets_drinks_price_and_theme(s):
    no_round(s)
    passes(s, free=1)
    s.ui.launch()
    s.ui.tap(20, id="home.start_round")
    s.ui.tap(id="start_event.template.bride")
    s.until(lambda: s.ui.find(id="start_round.price").value == "8.00", "the price did not follow the preset")
    check(s.ui.find(id="start_round.name").value == "Bachelorette Party", "the name did not follow the preset")
    s.ui.screenshot("preset-bride-prompt")
    s.ui.tap(label="Start")
    s.until(lambda: newest_round(s, "is_active") == "t", "the round was not created")
    stored = newest_round(s, "name, event_template, drink_mode, accent_theme, beer_price, pass_type")
    check(stored == "Bachelorette Party|bride|prosecco|rose_gold|8.00|day", f"stored {stored}")
    s.ui.wait(20, id="event.template_badge")
    s.ui.wait(match=r"(?i)^drinks total$")
    s.ui.screenshot("preset-bride-home")
    s.tab("Add")
    s.ui.tap(label="Lena")
    s.ui.wait(label="Ready for a drink?")
    check("drink" in s.ui.wait(id="add.add_beer").label.lower(), "the button does not name the drink of the round")
    s.ui.screenshot("preset-bride-add")
    drop_newest_round(s)


@test
def three_day_round_with_a_typed_name(s):
    no_round(s)
    passes(s, free=0, weekend=1)
    s.ui.launch()
    s.ui.tap(20, id="home.start_round")
    s.ui.tap(id="start_round.pass_type.week")
    s.ui.tap(label="Start")
    s.until(lambda: newest_round(s, "is_active") == "t", "the round was not created")
    hours = float(newest_round(s, "extract(epoch FROM expires_at - now()) / 3600"))
    check(71 < hours <= 72, f"the round lasts {hours:.1f} h, expected 72")
    left = s.db.sql(f"SELECT free_event_credits, paid_event_credits_day, paid_event_credits_weekend FROM users WHERE id = '{SELF}'")
    check(left == "0|0|0", f"passes left {left}, expected none")
    drop_newest_round(s)


@test
def without_a_pass_the_prompt_shows_the_paywall(s):
    no_round(s)
    passes(s)
    try:
        s.ui.launch()
        s.ui.tap(20, id="home.start_round")
        s.ui.wait(label="Event Pass Required")
        s.ui.screenshot("paywall")
        check(not s.ui.find(label="Start"), "a round can be started without a pass")
        s.ui.tap(label="Cancel")
        check(s.db.sql("SELECT count(*) FROM events WHERE is_active") == "0", "a round exists without a pass")
    finally:
        passes(s, free=1)


@test
def a_round_of_strangers_does_not_replace_mine(s):
    """Someone who shares no round with this phone starts one later."""
    s.round(EVENING, name="My Own Round")
    s.ui.launch()
    s.ui.wait(20, label="My Own Round")
    other = f"{ROUND_PREFIX}-{str(uuid.uuid4())[9:]}"
    s.db.sql(f"""
        INSERT INTO events (id, name, created_by, is_active, pass_type, beer_price, expires_at)
        VALUES ('{other}', 'Strangers Round', '{NORA}', TRUE, 'day', 9.90, now() + interval '20 hours')
    """)
    try:
        time.sleep(4)
        s.ui.screenshot("strangers-round")
        check(not s.ui.find(label="Strangers Round"), "a round of strangers took over Home")
        s.ui.launch()
        s.ui.wait(20, label="My Own Round")
    finally:
        s.db.sql(f"DELETE FROM events WHERE id = '{other}'")


@test
def without_a_round_home_offers_to_start_or_join(s):
    s.round(EVENING)
    no_round(s)
    passes(s, day=1)
    s.ui.launch()
    s.ui.wait(20, label="No active round")
    s.ui.wait(id="home.start_round")
    s.ui.wait(id="home.join_round")
    s.ui.wait(label="1 event pass ready")
    s.ui.screenshot("no-round")


@test
def a_round_i_was_added_to_opens_on_home(s):
    """What a scan does on the server; the camera itself needs a real device."""
    no_round(s)
    s.ui.launch()
    s.ui.wait(20, label="No active round")
    other = f"{ROUND_PREFIX}-{str(uuid.uuid4())[9:]}"
    s.db.sql(f"""
        INSERT INTO events (id, name, created_by, is_active, pass_type, beer_price, expires_at)
        VALUES ('{other}', 'Round Of Nora', '{NORA}', TRUE, 'day', 9.90, now() + interval '20 hours');
        INSERT INTO event_memberships (event_id, user_id, role, status, invited_by)
        VALUES ('{other}', '{SELF}', 'member', 'active', '{NORA}');
    """)
    try:
        s.ui.swipe(300, 750)
        s.ui.wait(15, label="Round Of Nora")
        s.ui.screenshot("joined-round")
        s.tab("Ranking")
        s.ui.wait(label="Round Of Nora")
    finally:
        s.db.sql(f"DELETE FROM events WHERE id = '{other}'")


# --- Meeting point, home safe, VIP, bill -----------------------------------
def home_card(s, **selector):
    return s.ui.scroll_to(top=130, bottom=690, **selector)


@test
def meeting_point_is_pinned_edited_and_cleared(s):
    s.round(EVENING)
    s.ui.launch()
    stored = f"SELECT coalesce(meeting_point, '-') || '|' || coalesce(meeting_point_note, '-') FROM events WHERE id = '{s.event}'"
    s.ui.wait(20, id="meeting_point.empty_prompt")
    s.ui.tap_at(*home_card(s, id="meeting_point.empty_prompt").center)
    s.ui.tap(id="meeting_point.location_input")
    s.ui.type("Bar Bahnhof")
    s.ui.tap(id="meeting_point.note_input")
    s.ui.type("Meet at half past ten")
    s.ui.screenshot("meeting-point-keyboard")
    s.ui.tap(id="meeting_point.save")
    s.until(lambda: s.db.sql(stored) == "Bar Bahnhof|Meet at half past ten", f"stored {s.db.sql(stored)}")
    s.ui.wait(label="Bar Bahnhof")
    s.ui.wait(label="Meet at half past ten")
    # Another organizer moves it: this phone is not touched.
    s.db.sql(f"UPDATE events SET meeting_point = 'Old Fountain', meeting_point_updated_at = now() WHERE id = '{s.event}'")
    s.ui.wait(15, label="Old Fountain")
    s.ui.tap_at(*home_card(s, id="meeting_point.edit").center)
    s.ui.tap(id="meeting_point.clear")
    s.until(lambda: s.db.sql(stored) == "-|-", f"after clearing {s.db.sql(stored)}")
    s.ui.wait(id="meeting_point.empty_prompt")


@test
def home_safe_counts_me_and_the_others(s):
    s.round(EVENING)
    s.ui.launch()
    s.ui.wait(20, id="safe_ride.home_safe_button")
    mine = f"SELECT safe_home_at IS NOT NULL FROM event_memberships WHERE event_id = '{s.event}' AND user_id = '{SELF}'"
    s.ui.tap_at(*home_card(s, id="safe_ride.home_safe_button").center)
    s.until(lambda: s.db.sql(mine) == "t", "my check-in was not stored")
    s.ui.wait(match=r"Home safe: 1/4")
    s.db.sql(f"UPDATE event_memberships SET safe_home_at = now() WHERE event_id = '{s.event}' AND user_id = '{JONAS}'")
    s.ui.wait(15, match=r"Home safe: 2/4")
    s.ui.screenshot("home-safe")
    s.ui.tap_at(*home_card(s, id="safe_ride.home_safe_button").center)
    s.until(lambda: s.db.sql(mine) == "f", "my check-in was not taken back")
    s.ui.wait(match=r"Home safe: 1/4")


@test
def vip_is_pinned_and_gets_a_quote(s):
    s.round(EVENING)
    s.ui.launch()
    s.ui.wait(20, id="vip.pin_button")
    s.ui.tap_at(*home_card(s, id="vip.pin_button").center)
    s.ui.tap(id=f"vip.select.{MIRA}")
    s.until(lambda: s.db.sql(f"SELECT vip_user_id FROM events WHERE id = '{s.event}'") == MIRA, "the VIP was not stored")
    s.ui.wait(id="vip.toggle_quotes")
    s.ui.screenshot("vip")
    s.ui.tap_at(*home_card(s, id="vip.toggle_quotes").center)
    s.ui.tap(id="vip.quote_input")
    s.ui.type("One more song")
    s.ui.tap(id="vip.quote_submit")
    s.until(lambda: s.db.sql(f"SELECT quote FROM event_vip_quotes WHERE event_id = '{s.event}'") == "One more song", "the quote was not stored")
    s.ui.wait(label="“One more song”")


@test
def vip_shows_up_without_the_live_feed(s):
    """A dropped live connection is normal in a bar; pulling down has to be enough."""
    s.db.sql("ALTER PUBLICATION supabase_realtime DROP TABLE events")
    try:
        s.round(EVENING)
        s.ui.launch()
        s.ui.wait(20, id="vip.pin_button")
        s.ui.tap_at(*home_card(s, id="vip.pin_button").center)
        s.ui.tap(id=f"vip.select.{MIRA}")
        s.until(lambda: s.db.sql(f"SELECT vip_user_id FROM events WHERE id = '{s.event}'") == MIRA, "the VIP was not stored")
        s.ui.wait(8, id="vip.toggle_quotes")
    finally:
        s.db.sql("ALTER PUBLICATION supabase_realtime ADD TABLE events")


@test
def pull_to_refresh_finds_a_changed_round(s):
    """On Home and in the ranking, without the live connection."""
    s.db.sql("ALTER PUBLICATION supabase_realtime DROP TABLE events")
    try:
        s.round(EVENING, name="Before")
        s.ui.launch()
        s.ui.wait(20, label="Before")
        time.sleep(11)  # the round counts as fresh for 10 s
        s.db.sql(f"UPDATE events SET name = 'After' WHERE id = '{s.event}'")
        s.ui.swipe(300, 750)
        s.ui.wait(8, label="After")
        s.tab("Ranking")
        s.ui.wait(label="After")
        s.db.sql(f"UPDATE events SET name = 'Later' WHERE id = '{s.event}'")
        s.ui.swipe(300, 750)
        s.ui.wait(8, label="Later")
    finally:
        s.db.sql("ALTER PUBLICATION supabase_realtime ADD TABLE events")


@test
def bill_splits_the_vip_share_and_a_taxi(s):
    # 4.50 each: Lena 18.00, Jonas 13.50, Mira 4.50, Timo nothing.
    s.round(EVENING)
    s.db.sql(f"UPDATE events SET vip_user_id = '{MIRA}', vip_title = 'Bride' WHERE id = '{s.event}'")
    s.ui.launch()
    s.home_action("home.share_bill")
    s.ui.wait(label="Total: 36.00 CHF")
    s.ui.screenshot("bill")
    s.ui.toggle(s.ui.settled(id="round_bill.vip_free_toggle"))
    s.ui.wait(label="0.00 CHF · VIP")
    s.ui.tap(id="round_bill.preset.Taxi")
    s.ui.tap(id="round_bill.extra_amount")
    s.ui.type("30,50")
    s.ui.tap(id="round_bill.add_extra")
    s.ui.wait(label="Total: 66.50 CHF")
    s.ui.screenshot("bill-vip-taxi")
    # Mira's 4.50 is shared by the two others who drank, the taxi by all three.
    # The total on Home is listed as well, although the sheet covers it.
    top = s.ui.wait(label="Per-Person Split").y
    shares = {e.label for e in s.ui.elements() if e.y > top and re.fullmatch(r"\d+\.\d\d CHF", e.label)}
    shares = sorted(shares, key=lambda share: -float(share.split()[0]))
    check(shares == ["30.42 CHF", "25.92 CHF", "10.16 CHF"], f"shares {shares}")
    s.ui.tap(id="round_bill.close")
    s.home_action("home.share_bill")
    s.ui.wait(label="Total: 66.50 CHF")
    s.ui.tap(id="round_bill.close")


# --- Polls, broadcast, comments, moderation --------------------------------
@test
def poll_from_a_preset_is_stored_and_closed(s):
    s.round(EVENING)
    s.ui.launch()
    s.home_action("home.polls")
    s.ui.tap(id="polls.preset.Next bar?")
    s.ui.screenshot("poll-preset")
    if s.ui.find(id="polls.submit"):
        s.ui.tap(id="polls.submit")
    count = f"SELECT count(*) FROM event_polls WHERE event_id = '{s.event}'"
    s.until(lambda: s.db.sql(count) == "1", "the poll was not stored")
    poll = s.db.sql(f"SELECT id FROM event_polls WHERE event_id = '{s.event}'")
    s.ui.tap(id=f"polls.vote.{poll}.0")
    s.until(lambda: s.db.sql(f"SELECT count(*) FROM event_poll_votes WHERE poll_id = '{poll}'") == "1", "the vote was not stored")
    s.ui.tap(id=f"polls.close_poll.{poll}")
    time.sleep(1)
    s.ui.screenshot("poll-closing")


@test
def comment_can_be_reported(s):
    s.round([(JONAS, 60)])
    beer = beer_of(s, JONAS)
    s.db.sql(f"""
        DELETE FROM user_blocks WHERE blocked_user_id = '{JONAS}';
        DELETE FROM content_reports WHERE target_user_id = '{JONAS}';
        INSERT INTO comments (beer_id, user_id, text) VALUES ('{beer}', '{JONAS}', 'Rude words here');
    """)
    try:
        s.ui.launch()
        s.tab("History")
        s.ui.tap(label="Toggle comments")
        s.ui.wait(match="Rude words here")
        comment = s.db.sql(f"SELECT id FROM comments WHERE beer_id = '{beer}'")
        s.ui.tap(id=f"comment-actions-{comment}")
        s.ui.tap(id="moderation-report-comment")
        s.ui.tap(id="moderation-reason-harassment")
        s.ui.tap(id="moderation-submit")
        s.until(lambda: s.db.sql(f"SELECT count(*) FROM content_reports WHERE target_id = '{comment}'") == "1", "the report was not stored")
        s.ui.screenshot("reported")
    finally:
        s.db.sql(f"DELETE FROM user_blocks WHERE blocked_user_id = '{JONAS}'; DELETE FROM content_reports WHERE target_user_id = '{JONAS}'")


@test
def broadcast_reaches_everyone_else_once(s):
    s.round(EVENING)
    s.db.sql(f"DELETE FROM notifications WHERE event_id = '{s.event}'")
    s.ui.launch()
    s.home_action("home.notify_all")
    s.ui.tap(match=r"(?i)message")
    s.ui.type("Last round in ten minutes")
    s.ui.screenshot("broadcast")
    s.ui.tap(id="broadcast-send-button")
    stored = f"SELECT count(*), count(DISTINCT target_user), bool_or(target_user = '{SELF}') FROM notifications WHERE event_id = '{s.event}'"
    s.until(lambda: s.db.sql(stored) == "3|3|f", "not exactly one notification for each of the three others")


# --- The other screens ------------------------------------------------------
@test
def every_tab_and_sheet_opens(s):
    s.round(EVENING)
    s.ui.launch()
    s.ui.wait(20, label="Sim Round")
    s.ui.screenshot("tab-home")
    for title in ("Add", "Ranking", "History", "Rounds", "Settings"):
        s.tab(title)
        time.sleep(1.5)
        check(s.ui.running(), f"{title} ended the app")
        check(not s.ui.find(match=r"(?i)something went wrong"), f"{title} shows the error screen")
        s.ui.screenshot(f"tab-{title.lower()}")
    s.tab("Home")
    for action, closing in (("home.invite", None), ("home.moments", "moments.close")):
        s.home_action(action)
        time.sleep(1.5)
        s.ui.screenshot(action.replace(".", "-"))
        check(not s.ui.find(match=r"(?i)something went wrong"), f"{action} shows the error screen")
        if closing:
            s.ui.tap(id=closing)
        else:
            s.ui.launch()
            s.ui.wait(20, label="Sim Round")


@test
def settings_start_ends_the_running_round(s):
    s.round(EVENING, name="Old Round")
    passes(s, day=1)
    s.ui.launch()
    s.tab("Settings")
    s.ui.tap_at(*s.ui.scroll_to(id="settings.start_event").center)
    s.ui.tap(id="start_event.template.groom")
    s.ui.screenshot("settings-start")
    s.ui.tap(match=r"^Start( Event)?$")
    s.ui.wait(match="is still active")
    s.ui.tap_beside("Cancel", "End and Start")
    s.ui.wait_gone(label="End and Start")
    check(s.db.sql(f"SELECT is_active FROM events WHERE id = '{s.event}'") == "t", "ended although cancelled")
    s.ui.tap(match=r"^Start( Event)?$")
    s.ui.tap(label="End and Start")
    s.until(lambda: newest_round(s, "name, event_template, is_active") == "Bachelor Party|groom|t", "the new round was not created")
    s.until(lambda: s.db.sql(f"SELECT is_active FROM events WHERE id = '{s.event}'") == "f", "the old round is still active")
    s.ui.tap(label="OK")
    s.tab("Home")
    s.ui.wait(label="Bachelor Party")
    drop_newest_round(s)


@test
def member_is_added_once(s):
    s.round(EVENING)
    s.db.sql("DELETE FROM users WHERE name ILIKE 'simulator guest'")
    s.ui.launch()
    s.tab("Settings")
    count = "SELECT count(*) FROM users WHERE name ILIKE 'simulator guest'"
    try:
        for name, answer in (("Simulator Guest", "Added Simulator Guest!"), ("simulator guest", "already")):
            s.ui.tap_at(*s.ui.scroll_to(label="New member name").center)
            s.ui.type(name)
            s.ui.tap(id="settings.add_user")
            s.ui.wait(match=answer)
            s.ui.screenshot(f"member-{answer.split()[0].lower()}")
            check(s.db.sql(count) == "1", f"{s.db.sql(count)} guests after adding {name!r}")
            s.ui.tap(label="OK")
    finally:
        s.db.sql("DELETE FROM users WHERE name ILIKE 'simulator guest'")


@test
def who_pays_names_a_member(s):
    s.round([(JONAS, 60), (JONAS, 50)])
    s.ui.launch()
    s.home_action("home.who_pays")
    s.ui.wait(match=r"The Round is On")
    s.ui.screenshot("who-pays")
    s.ui.wait(match=r"^(Jonas|Lena|Mira|Timo)!")


@test
def export_opens_the_share_sheet(s):
    s.round(EVENING)
    s.ui.launch()
    s.home_action("home.export")
    time.sleep(3)
    s.ui.screenshot("export")
    check(not s.ui.find(match=r"(?i)failed|error"), "the export failed")
    s.ui.launch()  # closes the share sheet, which would cover the next test


@test
def past_round_is_listed_and_can_be_toasted(s):
    name = f"Past {s.clock(0)}"
    s.round(EVENING, name=name)
    s.db.sql(f"""
        UPDATE events SET is_active = FALSE WHERE id = '{s.event}';
        INSERT INTO wall_of_fame (event_id, winner_id, "total_stängeli") VALUES ('{s.event}', '{LENA}', 4);
    """)
    s.ui.launch()
    s.tab("Rounds")
    s.ui.wait(label="Round History")
    s.ui.swipe(260, 640)  # the list is cached for five minutes
    s.ui.wait(label=name)
    s.ui.screenshot("past-round")
    # Who drank the most is not shown on purpose (App Store guideline 1.4.3).
    check(not s.ui.find(label="Lena"), "the winner of a past round is shown")
    toasts = f"SELECT count(*) FROM toasts t JOIN wall_of_fame w ON w.id = t.wall_id WHERE w.event_id = '{s.event}'"
    s.ui.tap(label="Toast this round")  # the newest round is on top
    s.until(lambda: s.db.sql(toasts) == "1", "the toast was not stored")
    s.ui.tap(label="Take back your toast")
    s.until(lambda: s.db.sql(toasts) == "0", "the toast was not taken back")


@test
def profile_opens_with_cost_and_estimate(s):
    s.round(EVENING)
    s.ui.launch()
    s.ui.wait(label="Sim Round")
    s.ui.open_url("stangelispass://profile")
    try:
        s.ui.tap(4, label="Open")
    except CheckFailed:
        pass
    s.ui.wait(20, id="profile.cost_summary")
    s.ui.screenshot("profile")
    s.ui.wait(match=r"18\.00")


@test
def estimate_counts_cocktails_higher_and_stops_at_five(s):
    # Her drinks of all rounds count, so the rounds of the other tests must go.
    s.db.sql(f"DELETE FROM events WHERE id::text LIKE '{ROUND_PREFIX}-%'")
    s.round([(LENA, 50), (LENA, 40), (LENA, 30), (LENA, 20)])

    def estimate():
        s.ui.launch()
        s.ui.wait(20, label="Est. BAC")
        return s.ui.wait(match=r"^(> )?\d+(\.\d+)?‰$").label

    beers = float(estimate().rstrip("‰"))
    s.db.sql(f"UPDATE events SET drink_mode = 'cocktails' WHERE id = '{s.event}'")
    cocktails = float(estimate().rstrip("‰"))
    s.ui.screenshot("estimate-cocktails")
    check(cocktails > beers * 1.3, f"4 beers {beers}, 4 cocktails {cocktails}")
    s.drink([(LENA, 10)] * 40)
    shown = estimate()
    s.ui.screenshot("estimate-limit")
    check(shown == "> 5‰", f"44 cocktails show {shown}")
    check(not s.ui.find(label="Until 0‰"), "hours are shown beyond the limit")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("words", nargs="*", help="run only tests whose name contains one of these")
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--device", default=os.environ.get("SIM_DEVICE", "SP-QA-1"))
    parser.add_argument("--db", help="container name, if several local Supabase projects run")
    parser.add_argument("--shots", help="folder for screenshots (default: a new temporary one)")
    options = parser.parse_args()
    chosen = [t for t in TESTS if not options.words or any(w in t.__name__ for w in options.words)]
    if options.list:
        print("\n".join(t.__name__ for t in chosen))
        return 0
    if not chosen:
        raise SystemExit("No test has such a name.")

    # Two runs would fight over the screen and end each other's rounds.
    lock = open(os.path.join(tempfile.gettempdir(), "stangelispass-sim-test.lock"), "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise SystemExit("Another run is using the simulator.")

    shots = options.shots or tempfile.mkdtemp(prefix="sim-test-")
    os.makedirs(shots, exist_ok=True)
    suite = Suite(Simulator(options.device, shots), Database(options.db))
    suite.prepare()
    suite.sign_in()
    failed = 0
    for case in chosen:
        started = time.monotonic()
        try:
            case(suite)
            check(suite.ui.running(), "the app is no longer running")
            result = "PASS"
        except Exception as error:  # noqa: BLE001 - one broken test must not stop the others
            failed += 1
            result = f"FAIL  {error}"
            if not isinstance(error, CheckFailed):
                traceback.print_exc()
            try:
                suite.ui.screenshot(f"FAIL-{case.__name__}")
            except RuntimeError:
                pass
        print(f"{case.__name__:<48} {time.monotonic() - started:5.1f} s  {result}", flush=True)
    print(f"\n{len(chosen) - failed} of {len(chosen)} passed. Screenshots: {shots}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
