# Free Games Collector

![Free Games Collector claims free games from Epic Games, Steam, GOG, Prime Gaming and IndieGala](docs/readme/banner.png)

A browser extension that claims free games from the Epic Games Store, Steam, GOG, IndieGala and Prime Gaming. It checks the stores on a schedule and adds new free games to the accounts you are signed in to.

This fork removes the uninstall page, the welcome tab, problem reports, the activity log and every link to the original author's site or GitHub.

## Install

Download from the [latest release](https://github.com/QuentinPN/epic-free-games-claim/releases/latest).

**Firefox:** download the `.xpi` file and open it in Firefox. It is signed by Mozilla and updates itself.

**Chrome:** download the `.zip` file and unzip it somewhere permanent, because Chrome loads the extension from that folder. Open `chrome://extensions`, turn on Developer mode, choose Load unpacked and select the folder. To update, replace the folder's contents with the new release and click the reload button on the extension's card.

## Features

- Checks on browser start, every 1, 6 or 12 hours, or once a day at a set hour. Claim now runs a check immediately.
- Epic Games Store: weekly free games, 100%-off sales, and free mobile games for Android and iOS (iOS in the EU only).
- Steam: free-to-keep games, with an optional minimum review score.
- GOG: giveaways.
- IndieGala: freebies and the daily Wheel of Fortune. Steam keys won on the wheel are activated automatically.
- Prime Gaming: claims offers and redeems the codes on Amazon Games, Epic Games, GOG, Microsoft Store or Legacy Games. Requires Amazon Prime.
- Lists current and upcoming free games, filterable by store.
- Keeps codes that could not be redeemed automatically in the popup, ready to copy.
- Connections tab: sign-in status and site access for each store.
- Claims tab: history of claimed and missed games by day, week, month or year, with codes to copy or redeem.
- Explains store errors.
- Available in English and French.

<p>
  <img src="docs/readme/screenshot-2-settings.png" width="49%" alt="Settings: stores and schedule">
  <img src="docs/readme/screenshot-3-prime.png" width="49%" alt="Prime Gaming: where each code is redeemed">
</p>
<p>
  <img src="docs/readme/screenshot-4-library.png" width="49%" alt="Current and upcoming free games">
  <img src="docs/readme/screenshot-5-pending.png" width="49%" alt="Codes waiting for a manual redeem">
</p>
<p>
  <img src="docs/readme/screenshot-6-claims.png" width="49%" alt="Claims: claimed and missed games by week, and why one was missed">
</p>

## Setup

1. Sign in to the stores you use, in the same browser.
2. Open the popup and choose your stores and schedule. Steam and Epic Games are on by default. GOG, IndieGala and Prime Gaming ask for access to their site when you turn them on.

The first claim runs 30 minutes after installation.

## Privacy

The extension uses your existing browser sessions and never handles passwords. It has no analytics or tracking, opens no page of its own, and settings and claim history stay in your browser. A Legacy Games email, if you enter one, is sent only to Legacy Games.

## Development

Built with WXT, React and TypeScript. One codebase produces the Chrome (MV3) and Firefox (MV2) builds. Requires Node.js 20 or newer.

```bash
git clone <this repository>
cd epic-free-games-claim/wxt-dev-wxt
npm install

npm run dev              # Chrome, hot reload
npm run dev:firefox      # Firefox, hot reload
npm run compile          # type check
npm test                 # unit tests (Vitest)
npm run build            # dist/chrome-mv3
npm run build:firefox    # dist/firefox-mv2
npm run zip              # store zip (zip:firefox for Firefox)
```

To load a build, open `chrome://extensions`, enable Developer mode and choose Load unpacked with `dist/chrome-mv3`. In Firefox, open `about:debugging`, select This Firefox and load `dist/firefox-mv2/manifest.json` as a temporary add-on.

## Contributing

Run `npm run compile` and `npm test` before committing.

## License

[GPL-3.0](LICENSE)
