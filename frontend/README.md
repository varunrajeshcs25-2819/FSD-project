# Sparsh

A free talking picture board for people who cannot speak. English, Hindi and Kannada.
Front end by Hamsini, Supabase PostgreSQL backend by Varun.

## Run it

```bash
cd frontend
python -m http.server 5500
```

Open <http://localhost:5500>. Use `localhost` (or `https`), not `file://`, for GPS, the microphone, ARASAAC pictograms, and Supabase Auth.

| Page | What it is |
|---|---|
| `index.html` | The board the user taps: pictures, sentence strip, Today plan, quick phrases, SOS |
| `caregiver.html` | Separate caregiver window behind a PIN (demo PIN `1234`): overview, daily plan, emergency contacts, picture tiles, preferences |

The two windows share live data via Supabase Realtime (across devices) and `BroadcastChannel` (instant cross-tab sync).

## Files

```
frontend/
  index.html          board + caregiver sign-in / sign-up
  caregiver.html      caregiver window
  css/style.css       all styles (tokens at the top)
  js/data.js          vocabulary and Hindi/Kannada interface text
  js/api.js           Supabase data layer (Auth, PostgreSQL, RPCs, Storage, Realtime)
  js/common.js        helpers (icons, time formatting, toast)
  js/speech.js        text to speech with configurable wait
  js/symbols.js       ARASAAC lookup with a cache
  js/board.js         board logic, Today plan, emergency screen
  js/caregiver.js     caregiver logic
supabase/
  schema.sql          PostgreSQL schema, RLS policies, RPC functions, Storage bucket, Realtime
```

## Features added in this version

- **Speech wait.** A tap adds a picture; the sentence is spoken after a pause (default 1 s, caregiver can set 0 to 3 s). Tapping another picture restarts the wait, so a whole sentence is spoken once. A thin bar shows the countdown. The Speak button and SOS never wait.
- **Emergency (SOS).** Speaks "I need help" at once, finds the GPS position, shows coordinates, accuracy and a map link, lists up to 3 caregiver-defined contacts with Call and Text buttons (the text carries the map link), and always offers Call 112. Each press is saved as an emergency event with the location.
- **Daily plan.** The caregiver adds items (time, title, picture, language, repeat daily / Mon to Fri / one date). The user sees them on the Today tab, with the next item shown above the board, can tap to hear one, and can tick it off.
- **Caregiver window.** PIN gate with 3-try lockout, usage overview, plan editor, contacts, custom tiles (photo, ARASAAC pictogram, own voice), preferences, change PIN.
- **Clearer UI.** One typeface family, one colour system, larger touch targets, visible focus, skip link, high-contrast mode, three tile sizes, responsive down to a phone.

## Limits to be honest about

- A web page cannot send an SMS or place a call by itself. SOS opens the phone or messaging app with the number and text ready; a person still taps Call or Send.
- GPS needs the user to allow location and works only on https or localhost.
- Hindi and Kannada voices come from the device. If none is installed, a notice is shown.
- Hindi and Kannada words and interface strings were written for this prototype and need a native speaker to review.
- Demo data (plan, usage, contacts) is sample data.

## Backend contract for Varun

`js/api.js` exposes `Sparsh.api`. Each function below returns a Promise. Replace each body with a `fetch` to the endpoint; keep the return shapes. Suggested REST paths:

| Function | Endpoint | Returns |
|---|---|---|
| `login(email)` | `POST /auth/login` | `{email,name}` |
| `logout()` | `POST /auth/logout` | `true` |
| `session()` | `GET /auth/session` | user or `null` |
| `profiles()` | `GET /profiles` | `[{id,name}]` |
| `verifyPin(pin)` | `POST /pin/verify` | `{ok, lockedForMs}` (store a hash, rate limit server side) |
| `changePin(current,next)` | `PUT /pin` | `true` or error |
| `getSettings(pid)` / `setSettings(patch,pid)` | `GET/PUT /profiles/:id/settings` | settings |
| `listTiles(pid)` / `addTile(tile,pid)` / `removeTile(id,pid)` | `GET/POST/DELETE /profiles/:id/tiles` | tiles |
| `logTap(tileId,prevId,pid)` | `POST /profiles/:id/usage` | `true` |
| `getUsage(pid)` | `GET /profiles/:id/usage` | `{usage,pairs,daily}` |
| `listPlan(pid)` | `GET /profiles/:id/schedule` | `PlanItem[]` |
| `savePlanItem(item,pid)` | `POST` (no id) / `PUT` (with id) `/profiles/:id/schedule` | item |
| `removePlanItem(id,pid)` | `DELETE /profiles/:id/schedule/:itemId` | `true` |
| `today(pid,date?)` | `GET /profiles/:id/today?date=` | plan items for that date with `done` flag, sorted by `time` |
| `setDone(itemId,done,pid)` | `PUT /profiles/:id/schedule/:itemId/done` | `true` |
| `listContacts(pid)` / `saveContacts(list,pid)` | `GET/PUT /profiles/:id/contacts` | contacts (max 3) |
| `logEmergency(ev,pid)` | `POST /profiles/:id/emergencies` | event with `id` |
| `updateEmergency(id,patch,pid)` | `PATCH /profiles/:id/emergencies/:eventId` | event |
| `listEmergencies(pid)` | `GET /profiles/:id/emergencies` | events, newest first |

### Suggested Postgres tables

```sql
profiles(id, owner_id, name)
settings(profile_id pk, lang, symbols, wait_ms, size, contrast)
custom_tiles(id, profile_id, cat, colour, en, hi, kn, photo_url, symbol_id, audio_url)
usage(profile_id, tile_id, count)           -- pk (profile_id, tile_id)
word_pairs(profile_id, prev_id, tile_id, count)
daily_counts(profile_id, day date, count)
schedule_items(id, profile_id, time, title, icon, lang, repeat, on_date)
schedule_done(item_id, day date)            -- pk (item_id, day)
contacts(id, profile_id, position 1..3, name, phone, relation)   -- unique (profile_id, position)
emergency_events(id, profile_id, ts, lat, lng, accuracy_m, note)
pin(owner_id, hash, fails, locked_until)
```

Store photos and recordings as files (object storage) and return URLs; the prototype keeps small data URLs in the browser.

### Types

```
PlanItem   {id, time:"HH:MM", title, icon, lang:"en|hi|kn", repeat:"daily|weekdays|date", date?:"YYYY-MM-DD"}
Contact    {id, name, phone, relation}
Emergency  {id, ts, lat|null, lng|null, accuracy|null, note}
Settings   {lang, symbols, waitMs, size:"small|medium|large", contrast:"normal|high"}
```

Cross-window updates currently use the browser `storage` event (`Sparsh.api.onChange`). With a real backend, poll every 30 s or use Server-Sent Events.

## Credits

Pictograms by Sergio Palao for [ARASAAC](https://arasaac.org), Gobierno de Aragón, licence CC BY-NC-SA. Project use must stay non-commercial and keep this credit.
