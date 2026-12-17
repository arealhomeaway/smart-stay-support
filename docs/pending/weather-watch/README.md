# ARHA Weather Watch

Additive server feature. Posts weather heads-ups to the Daily Operations Telegram group from @ARHAWeatherWatchBot. Automatic sending starts OFF.

## Files
- `preflight.sql` expects 0 existing weather_watch tables and functions.
- `apply.sql` six private tables, two server-only functions, one audit_log row. Changes no existing table, function, policy or schedule.
- `undo.sql` removes only what apply.sql added. Remove the `weather-watch-scan` schedule first.
- `CHECKSUMS.txt` sha256 of the files above.

## State
- This draft: applied as `drizzle/migrations/0429_weather_watch.sql` (same bytes as apply.sql) on the draft's own database only.
- The app: not applied. Accepting the draft applies the migration and starts the `weather-watch-scan` schedule (every 10 minutes, 144 runs a day).
- Practice in the draft database, Dec 16 2026: preflight 0/0; sending refused without proof; wrong group refused; one scan at a time; stale scan released; four concurrent claims gave one winner; failed part retried; unknown and sent parts never re-sent; public key refused on tables and functions.

## To activate (Admin, Integrations page, ARHA Weather Watch)
1. Add the secret `ARHA_WEATHER_TELEGRAM_BOT_TOKEN` in Project Settings, Secrets.
2. Verify bot and group.
3. Send test message (one clearly labeled test to Daily Operations).
4. Turn sending on.

## Dec 17 2026: action-first posts
Code only, no database change (apply.sql, undo.sql and checksums unchanged). The posted Telegram message ids and text hash are kept inside the existing `weather_watch_incidents.state` JSON; saved states without them are carried forward and never replayed. Send-once keys for after-event lists are unchanged.
