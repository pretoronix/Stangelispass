# verify-iap-purchase

Verifies a StoreKit 2 signed transaction and grants the purchase (event
credits or the lifetime pass) exactly once.

```
app (expo-iap) ── purchase ──▶ StoreKit 2 ── Transaction.jwsRepresentation ──▶ app
app ── POST {signedTransaction, profileId} + user JWT ──▶ verify-iap-purchase
verify-iap-purchase:
  1. auth.uid() from the JWT (GET /auth/v1/user)
  2. JWS: ES256, x5c chain → pinned Apple Root CA - G3, marker OIDs,
     validity at signedDate, signature with the leaf key   (appleJws.ts)
  3. bundleId, productId (catalog: ../_shared/iapProducts.ts), type,
     environment, not revoked                               (handler.ts)
  4. rpc process_iap_transaction (service role): ownership of the target
     profile, idempotent insert into iap_transactions, grant_event_credits /
     lifetime pass                                           (migration 20261219001000)
app ── finishTransaction() only if the response is ok:true
```

## Request / response

`POST /functions/v1/verify-iap-purchase` with `Authorization: Bearer <user JWT>`
(supabase-js `functions.invoke` adds it).

```json
{ "signedTransaction": "<JWS>", "profileId": "<uuid of a profile the caller owns>" }
```

| HTTP | body                                                         | app action           |
| ---- | ------------------------------------------------------------ | -------------------- |
| 200  | `{ok:true, status:"granted"\|"already_processed"\|"restored"}` | finish transaction   |
| 400  | `{ok:false, reason:"invalid_body"}`                          | keep, retry later    |
| 401  | `{ok:false, reason:"unauthenticated"}`                       | keep, retry later    |
| 403  | `{ok:false, reason:"not_owner"}`                             | keep                 |
| 404  | `{ok:false, reason:"invalid_user"}`                          | keep                 |
| 409  | `{ok:false, reason:"revoked"}`                               | keep                 |
| 422  | `{ok:false, reason:"invalid_signature"\|"wrong_bundle"\|…}`   | keep                 |
| 502  | `{ok:false, reason:"server_error"}`                          | keep, retry later    |

The `appAccountToken` set at purchase time (= profile id) wins over
`profileId`, so a replayed transaction is always credited to the profile it
was bought for. Exception: a lifetime restore whose original profile is not
owned by the caller (e.g. after a reinstall) falls back to `profileId`.

## Configuration

Provided automatically by Supabase: `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`.

Optional secrets (`supabase secrets set NAME=value`):

| name                             | default              | purpose                                |
| -------------------------------- | -------------------- | -------------------------------------- |
| `APPLE_BUNDLE_ID`                | `com.stangelispass.app` | expected `bundleId` in the transaction |
| `APPLE_IAP_ALLOWED_ENVIRONMENTS` | `Production,Sandbox` | accepted `environment` values          |

Keep `Sandbox` allowed in production: App Review buys with sandbox accounts
against the production backend.

No Apple API key is needed: verification is offline against the pinned root
certificate.

## Deploy

```bash
cd app
supabase db push                                  # migration 20261219001000_iap_transactions.sql
supabase functions deploy verify-iap-purchase     # verify_jwt = true (config.toml)
```

## Not covered

- No OCSP/revocation check of Apple's certificates (Apple's library makes that optional too).
- No App Store Server Notifications V2 endpoint. Refunds do not revoke credits
  automatically yet; `iap_transactions.revoked_at` exists for that follow-up.
- A lifetime transaction can be restored onto any profile owned by the caller.
  StoreKit only hands the JWS to devices signed in with the buyer's Apple ID,
  but someone who extracts it could replay it on another install. Accepted
  risk for v1.0. A fix would bind restores to the original `appAccountToken`
  or check StoreKit's `deviceVerification`.

## Tests

`npx jest supabase/functions/verify-iap-purchase` (test chain in
`__tests__/fixtures`, plus Apple's real WWDR G6 certificate) and
`supabase/tests/database/03_iap_transactions.test.sql`.
