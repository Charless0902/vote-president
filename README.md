# Vote président / Stem president

A bilingual (French and Dutch) voting site for phones and laptops. GitHub Pages hosts the pages; a free Firebase Realtime Database holds the votes so all devices share them live.

## Connect the database (once)

1. On https://console.firebase.google.com create a project (Google Analytics can stay off).
2. **Realtime Database** > Create database > Belgium (europe-west1) > locked mode.
3. In its **Rules** tab, replace everything with the contents of `database.rules.json` and publish.
4. **Authentication** > Get started > enable **Email/Password**.
5. **Authentication** > Users > Add user: `madrihim@example.com` and a strong password. That password opens the results page. Never put it in this repository.
6. **Project settings** > Your apps > Web app. Copy `apiKey` and `databaseURL` into `config.js`.

## Good to know

- Voters can only add a vote. Only the Madrihim password can read or erase votes.
- A name can vote once per Kvoutsa.
- Anyone with the link can vote, so share it only with the Madrihim.
- Do a trial run, then use "Effacer tous les votes / Alle stemmen wissen" before the real vote, and again when the names are no longer needed.
