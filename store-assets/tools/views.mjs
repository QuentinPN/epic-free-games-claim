// The popup states the store images show, shared by capture.mjs (Chrome) and
// capture_firefox.py (Firefox, which reads them as JSON: node views.mjs).
import * as showcase from "./showcaseGames.mjs";

const GAMES = {
    epicGames: showcase.epicGames,
    futureGames: showcase.futureGames,
    primeGamingGames: showcase.primeGamingGames,
    steamGames: showcase.steamGames,
    indieGalaGames: showcase.indieGalaGames,
    gogGames: [],
};

// A long-time user: every store on and signed in, what's new already seen
// (whatsNewSeen: WHATS_NEW_VERSION in wxt-dev-wxt/entrypoints/utils/whatsNew.ts).
export const BASE = {
    ...GAMES,
    whatsNewSeen: "4.0",
    active: true,
    counter: 128,
    claimFrequency: "daily",
    claimHour: 18,
    steamCheck: true, epicCheck: true, gogCheck: true,
    indieGalaCheck: true, indieGalaWheelCheck: true,
    primeGamingCheck: true, primeGamingClaimAmazonGames: true, primeGamingClaimEpic: true, primeGamingClaimGog: true,
    steamLoggedIn: true, epicLoggedIn: true, gogLoggedIn: true, indieGalaLoggedIn: true, primeGamingLoggedIn: true,
    primeGamingHasPrime: true,
    steamMinPositivePercent: 70,
    showFutureGames: true,
};

// name -> storage on top of BASE, and the elements the callouts point at.
export const VIEWS = {
    "popup-games": {
        data: { activeTab: "free-games" },
        targets: { filter: ".filter-bar", store: ".game-card:nth-child(3) .game-meta" },
    },
    "popup-library": {
        data: { activeTab: "free-games", visiblePlatforms: ["Epic Games"], epicClaimed: ["p/death-stranding"] },
        targets: { until: ".game-meta", upcoming: ".upcoming-section .game-card", library: ".game-claimed" },
    },
    "popup-settings": {
        data: { activeTab: "main", primeGamingCheck: false, indieGalaLoggedIn: false },
        targets: {
            switch: ".switch", schedule: ".schedule-row", rating: "#steam-review-threshold",
            login: ".login-status.logged-out",
        },
    },
    "popup-prime": {
        // Epic off too: its own options would push the Prime ones out of the image.
        data: { activeTab: "main", steamCheck: false, epicCheck: false, indieGalaCheck: false },
        targets: { grid: ".option-grid", prime: ".platform-group:last-child .login-status" },
    },
    "popup-pending": {
        data: {
            activeTab: "free-games",
            pendingRedemptions: [showcase.pendingRedemption],
        },
        targets: { actions: ".pending-redemption-actions" },
    },
    "popup-claims": {
        data: { activeTab: "claims", claimsPeriod: "weekly", claimHistory: claimHistory() },
        targets: { periods: ".filter-bar:nth-child(2)", stats: ".claims-stats", missed: ".game-status.missed" },
    },
    "popup-connections": {
        data: { activeTab: "connections", indieGalaLoggedIn: false },
        targets: {
            signedOut: ".connection-state.signedOut", access: ".connection-access",
            link: ".connection-row:first-child .connection-link",
        },
    },
};

// The Claims tab's week, one of each status it shows: today a claim and a missed game
// (the part of the tab the image shows), yesterday a code to redeem and two claims.
// On a Monday all of it is today's, so it stays in the current week.
function claimHistory(now = new Date()) {
    const at = (daysAgo, hour) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour).toISOString();
    const yesterday = now.getDay() === 1 ? 0 : 1;
    const art = (game) => ({ imageUrl: game.img, description: game.description });
    const [gta, deathStranding] = showcase.epicGames;
    const [witch] = showcase.indieGalaGames;
    const [shogun] = showcase.steamGames;
    const code = showcase.pendingRedemption;
    return [
        {
            platform: "Epic Games", gameId: "p/grand-theft-auto-v", title: gta.title, url: gta.link,
            firstSeenAt: at(0, 10), updatedAt: at(0, 10), status: "claimed", ...art(gta),
        },
        {
            platform: "IndieGala", gameId: "my-darkest-witch", title: witch.title, url: witch.link,
            firstSeenAt: at(0, 9), updatedAt: at(0, 9), status: "notClaimed",
            reason: "historyReasonSignedOut", ...art(witch),
        },
        {
            platform: "Prime Gaming", gameId: `title:${code.title}`, title: code.title,
            url: "https://luna.amazon.com/claims/home", firstSeenAt: at(yesterday, 9), updatedAt: at(yesterday, 9),
            status: "codePending", code: code.code, redeemPlatform: "GOG", redeemUrl: code.redeemUrl,
            // Fallout: New Vegas's Steam header, like the other covers.
            imageUrl: "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/22380/header.jpg",
        },
        {
            platform: "Epic Games", gameId: "p/death-stranding", title: deathStranding.title, url: deathStranding.link,
            firstSeenAt: at(yesterday, 8), updatedAt: at(yesterday, 8), status: "claimed", ...art(deathStranding),
        },
        {
            platform: "Steam", gameId: "app/34330", title: shogun.title, url: shogun.link,
            firstSeenAt: at(yesterday, 7), updatedAt: at(yesterday, 7), status: "claimed", ...art(shogun),
        },
    ];
}

// Fill the popup's storage with BASE plus the view's own values.
export function viewStorage(view) {
    return { ...BASE, ...view.data };
}

if (process.argv[1] === import.meta.filename) {
    console.log(JSON.stringify(Object.fromEntries(Object.entries(VIEWS).map(([name, view]) => [
        name, { storage: viewStorage(view), targets: view.targets },
    ]))));
}
