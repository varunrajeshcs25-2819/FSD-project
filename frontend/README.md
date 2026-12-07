# Sparsh frontend

A free talking picture board for people who cannot speak. English, Hindi and Kannada.
Frontend: Hamsini. Backend: Varun (Supabase PostgreSQL).

## Pages
| Page | What it is |
|---|---|
| `index.html` | Sign in, caregiver onboarding, first-time tour, then the picture board (Today plan, quick phrases, SOS with GPS) |
| `caregiver.html` | Caregiver window behind a PIN: overview and weekly summary, daily plan, emergency contacts, picture tiles, preferences |

## Set up the backend (once)
1. In Supabase, open the SQL Editor and run `supabase/schema.sql`.
2. Then run `supabase/patch_001_onboarding_and_smart_features.sql`. It is safe to run again.
3. Authentication, Providers, Email: turn off "Confirm email" while developing, otherwise new accounts must confirm by email before signing in.
4. The project URL and publishable key are at the top of `frontend/js/api.js`.

## Run the frontend
```bash
cd frontend
python3 -m http.server 5500
```
Open http://localhost:5500. Use localhost or https, not `file://`, so GPS, the microphone and ARASAAC pictograms work.

Demo account: `demo@sparsh.app`, caregiver PIN `1234`. Any other account starts empty and goes through onboarding.

## How it fits together
- `js/api.js` is the only file that talks to Supabase. Every function returns a Promise.
- Roles: the caregiver has an account and a PIN (checked on the server). The person using the board has no login.
- Row level security means each caregiver only ever sees their own people and data.
- Realtime sync: a change in the caregiver window shows on the board without a refresh.

## Features
- Speech waits about 1 second after a tap (0 to 3 s in Preferences). Speak and SOS never wait.
- SOS speaks at once, finds the GPS position, saves the event, and shows up to 3 contacts with Call and Text buttons plus Call 112.
- Daily plan set by the caregiver, shown on the board's Today tab, tickable by the user.
- Next-word prediction from the last two words and the time of day (`api.predictNext`).
- "Say it politely" sentence suggestion (`api.expand`, rule based, English only).
- Weekly summary and routine chart for the caregiver (`api.insights`, `api.adherence`).

## Honest limits
- A web page cannot send an SMS or place a call itself. SOS opens the phone or messaging app with the number and text ready; a person still taps Call or Send.
- Hindi and Kannada voices come from the device. Hindi and Kannada words and strings need a native speaker to review.
- The caregiver area is English only.
- The smart features are simple rules and counts, not a language model.

## Credits
Pictograms by Sergio Palao for [ARASAAC](https://arasaac.org), Gobierno de Aragon, licence CC BY-NC-SA. Keep this credit, and keep use non-commercial.

## Deploying on Vercel (what we do for the demo)

1. Push the repo to GitHub (branch `main` or `frontend-sparsh`).
2. vercel.com -> Add New Project -> import the repo.
3. Set **Root Directory** to `frontend`. Framework preset: **Other**. Leave Build Command and Output Directory empty. Deploy.
4. Copy the live address (for example `https://sparsh-xyz.vercel.app`).
5. In Supabase -> Authentication -> URL Configuration: set **Site URL** to that address and add `https://sparsh-xyz.vercel.app/**` and `http://localhost:5500/**` under **Redirect URLs**.
6. Open the live address on a phone. HTTPS is what makes location (GPS), the microphone and install-to-home-screen work. Over plain `http://` on a phone, location is blocked by the browser.

## Google sign in

1. Google Cloud Console -> APIs & Services -> OAuth consent screen (External, add your email as a test user) -> Credentials -> Create OAuth client ID (Web application).
2. Authorised redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback`.
3. Supabase -> Authentication -> Providers -> Google -> paste the Client ID and Secret, enable it, save.

## Two kinds of account

- **Caregiver** (email or Google): sets up the person, contacts, daily plan and pictures; protected by a 4 digit PIN.
- **User** (email or Google): the person who talks. They open the board with a one-time code from the caregiver (caregiver area -> User access). Users can use the board, tick plan items and send SOS. They cannot edit contacts, plan, pictures, PIN or codes (enforced by Postgres row level security, not just the screens).
- Run `supabase/schema.sql`, then `patch_001_onboarding_and_smart_features.sql`, then `patch_002_user_accounts.sql`.

## What each screen does

First screen: Caregiver or "I use Sparsh" -> sign in / sign up (Google or email). Caregiver: 5 step setup (person, emergency contacts, daily plan, PIN, location check) -> board. User: type the board code -> board -> 3 step tour. Speech waits 1 second by default (set in Preferences); SOS speaks immediately.
