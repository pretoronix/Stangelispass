Process Notifications Function

This Supabase Edge Function processes rows in `public.notifications` where `processed = false`.
It will:
- Fetch a batch of unprocessed notifications
- For each notification, read the recipient's push preferences and send Expo Push notifications to their registered devices
- Mark the notification as processed and record `processed_at` and increment `attempts`
- Retry a failed send or an unreadable preference on the next run, at most three attempts, and only for the devices that failed

Environment variables required:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- EXPO_PUSH_ENDPOINT (optional — defaults to https://exp.host/--/api/v2/push/send)

Invoke via HTTP POST with optional JSON body: { "limit": 20 }
