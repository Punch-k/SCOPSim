# SCOPSim for Android

SCOPSim ships to Android in two stages. Both use the live website, so every web update reaches the app at once.

## Stage 1: installable web app (live)
- `manifest.webmanifest`, `sw.js` and the icons in `assets/` make SCOPSim installable.
- On Android, open https://punch-k.github.io/SCOPSim/ in Chrome and tap **Install app** (in the page header, or in Chrome's menu). SCOPSim then opens full screen with its own icon.
- Cost: free.

## Stage 2: Google Play listing (Trusted Web Activity)
A Trusted Web Activity (TWA) is a small Android app that opens the site in Chrome without a browser bar. A TWA is used instead of a WebView wrapper (such as Capacitor) because Google blocks its sign-in inside embedded WebViews. A TWA runs in Chrome, so Google sign-in and Firebase work unchanged.

### What it needs
1. **Google Play developer account:** a one-time $25 fee, plus identity verification by the account owner.
   - New personal accounts must run a **closed test with at least 12 testers for 14 days** before publishing to production.
2. **Digital Asset Links:** this file proves the site and the app belong together. Without it, the app shows a browser bar.
   - It must be served at `https://punch-k.github.io/.well-known/assetlinks.json`, which is the root of the domain.
   - That requires a repository named `Punch-k.github.io`, whose contents serve the domain root. The existing `/Portfolio/` and `/SCOPSim/` project pages are not affected.
   - Alternative: move SCOPSim to its own domain (about $12 a year), which also helps search and branding.
3. **Build tools:** Node.js (already installed), then `npm i -g @bubblewrap/cli`. On first run, Bubblewrap downloads a JDK and the Android SDK.
4. **An upload key:** created by you during `bubblewrap init`, with a password only you know. Keep the keystore file private; never commit it.

### Steps
```
cd SCOPSim/android
bubblewrap init --manifest https://punch-k.github.io/SCOPSim/manifest.webmanifest   # answers come from twa-manifest.json
bubblewrap build                      # produces app-release-bundle.aab (upload to Play) and an .apk for testing
bubblewrap fingerprint add <SHA-256 shown by Play Console> # then: bubblewrap fingerprint generateAssetLinks
```
- Publish the generated `assetlinks.json` at the domain root (step 2 above).
- Upload the `.aab` to a closed test in Play Console, then promote it to production after 14 days.

### Store listing material (ready in this repo)
- **Icon:** `assets/icon-512.png`.
- **Feature graphic:** derive it from `assets/share-card.png` (Play needs 1024×500).
- **Screenshots:** capture from the live app on a phone.
- **Short description (80 characters max):** "Run a supply chain for 12 weeks. Solo or with up to five players."
- **Category and policy:** Education. Add a privacy policy URL. It is required, because Google sign-in collects a name and email address.
