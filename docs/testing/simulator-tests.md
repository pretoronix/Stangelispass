# Simulator Tests

`app/scripts/sim-test.py` drives the real iOS build and checks what a person would see. It covers what Jest
cannot: native layout, SVG drawing, live updates, alerts, the keyboard and restarts. Jest stays the place
for calculations and error branches.

Latest results: [test-report-2026-12-28.md](test-report-2026-12-28.md).

## Run

1. Start a **local** Supabase: `cd app && npx supabase start`.
2. Load the demo data (the script refuses to run without it):

   ```bash
   (echo "SET app.env='staging';"; cat scripts/seed-staging.sql) |
     docker exec -i supabase_db_<project> psql -U postgres -d postgres -v ON_ERROR_STOP=1 --single-transaction
   ```

3. Build for the simulator. `app/.env` points at production, so pass the local values:

   ```bash
   SIM_DEVICE="SP-QA-1" EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
     EXPO_PUBLIC_SUPABASE_ANON_KEY=<local anon key> bash scripts/sim-build.sh
   ```

4. Get [AXe](https://github.com/cameroncooke/AXe) and run the tests:

   ```bash
   AXE=/path/to/axe python3 scripts/sim-test.py                  # all
   AXE=/path/to/axe python3 scripts/sim-test.py timeline split   # by name
   ```

The device is `SP-QA-1`; choose another with `--device` or `SIM_DEVICE`. After a change in `app/src`, build again:
the tests use the installed app.

## What it changes

Only the local database, through the Supabase container. It ends every active round there and creates its own.
It stops if the installed app contains a hosted Supabase address.

## Adding a test

Write a function with `@test` in `sim-test.py`. `s.round([(JONAS, 60), (LENA, 50)])` creates a new round with
beers logged that many minutes ago; `s.ui` taps, reads and takes screenshots. Compare with the database when
data changes, and with pixels when only the drawing shows the result (see the bar test).

`@test_as(MIRA)` runs a test as an ordinary member, `@test_as(JONAS)` as an organizer who is no admin.
`new_phone(s)` starts like a fresh installation. Inside `with s.server_down():` the server accepts requests but
never answers, as with bad reception; the database can still be read and changed.

`reviewer_can_follow_the_review_notes` follows section 8 of `docs/deployment/store-listing-copy.md` word for
word: change both together.

Not possible in the simulator: scanning a QR code, the camera, push banners (the app asks for the permission on
real devices only), purchases, haptics, sound, airplane mode.
