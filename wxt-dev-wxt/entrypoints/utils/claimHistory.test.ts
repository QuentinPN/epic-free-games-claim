// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { Platforms } from '@/entrypoints/enums/platforms.ts';
import { FALLBACK_GAME_IMAGE, FreeGame } from '@/entrypoints/types/freeGame.ts';
import { getStorageItem } from '@/entrypoints/hooks/useStorage.ts';
import {
    applyClaimUpdates,
    CLAIM_HISTORY_KEY,
    CLAIM_HISTORY_MAX_ENTRIES,
    ClaimHistoryEntry,
    countClaims,
    ClaimHistoryUpdate,
    endedOfferUpdates,
    entriesInPeriod,
    entriesWithStat,
    gameArtworkIndex,
    groupByDay,
    historyArtwork,
    notClaimedUpdate,
    parseClaimHistoryUpdates,
    periodRange,
    recordClaimHistory,
    redeemLink,
    withHistoryClaimStatus,
} from './claimHistory.ts';

const EARLIER = new Date('2026-12-01T10:00:00.000Z');
const LATER = new Date('2026-12-02T10:00:00.000Z');

const EPIC_GAME = 'https://store.epicgames.com/en-US/p/some-game';

function apply(history: readonly ClaimHistoryEntry[], update: ClaimHistoryUpdate, now: Date = LATER) {
    return applyClaimUpdates(history, [update], now);
}

function seed(update: ClaimHistoryUpdate): readonly ClaimHistoryEntry[] {
    return apply([], update, EARLIER);
}

describe('applyClaimUpdates', () => {
    it('updates a game in place when its claim tab later confirms it', () => {
        const opened = seed({ platform: Platforms.Epic, url: EPIC_GAME, title: 'Some Game', status: 'notClaimed', reason: 'historyReasonUnconfirmed' });

        const history = apply(opened, { platform: Platforms.Epic, url: 'https://store.epicgames.com/p/some-game?x=1', status: 'claimed' });

        expect(history).toHaveLength(1);
        expect(history[0]).toMatchObject({ title: 'Some Game', status: 'claimed', firstSeenAt: EARLIER.toISOString(), updatedAt: LATER.toISOString() });
        expect(history[0].reason).toBeUndefined();
    });

    it('treats an Amazon offer on a regional Luna site and its success page as the same game', () => {
        const opened = seed({ platform: Platforms.PrimeGaming, url: 'https://luna.amazon.com/claims/game/dp/amzn1.x', title: 'Offer', status: 'notClaimed', reason: 'historyReasonUnconfirmed' });

        const history = apply(opened, { platform: Platforms.PrimeGaming, url: 'https://luna.amazon.fr/claims/game/dp/amzn1.x/details', status: 'claimed' });

        expect(history.map((entry) => entry.status)).toEqual(['claimed']);
    });

    it('keeps a claimed game claimed when a later report says otherwise', () => {
        const claimed = seed({ platform: Platforms.Epic, url: EPIC_GAME, title: 'Some Game', status: 'claimed' });

        const history = apply(claimed, { platform: Platforms.Epic, url: EPIC_GAME, status: 'notClaimed', reason: 'historyReasonCaptcha' });

        expect(history[0].status).toBe('claimed');
    });

    it('keeps a pending code pending when a later report fails for another reason', () => {
        const pending = seed({ code: 'KEY-1', platform: Platforms.IndieGala, url: 'https://store.steampowered.com/account/registerkey?key=KEY-1', title: 'Key', status: 'codePending', reason: 'pendingReasonSteamFailed' });

        const history = apply(pending, { code: 'KEY-1', status: 'notClaimed', reason: 'historyReasonEnded' });

        expect(history[0].status).toBe('codePending');
    });

    it('finds a code by the code alone, as a redeem page reports it', () => {
        const offer = seed({ platform: Platforms.PrimeGaming, url: 'https://luna.amazon.com/claims/game/dp/amzn1.x/details', title: 'Offer', status: 'codePending', code: 'GOG-CODE', redeemPlatform: 'GOG' });

        const history = apply(offer, { code: 'GOG-CODE', status: 'codeRedeemed' });

        expect(history).toHaveLength(1);
        expect(history[0]).toMatchObject({ title: 'Offer', status: 'codeRedeemed', code: 'GOG-CODE' });
    });

    it('adds nothing for an unknown game reported without a title', () => {
        expect(apply([], { platform: Platforms.Steam, url: 'https://store.steampowered.com/app/10/', status: 'claimed' })).toEqual([]);
        expect(apply([], { code: 'UNKNOWN', status: 'codeRedeemed' })).toEqual([]);
    });

    it(`keeps the ${CLAIM_HISTORY_MAX_ENTRIES} most recently updated entries`, () => {
        const updates: ClaimHistoryUpdate[] = Array.from({ length: CLAIM_HISTORY_MAX_ENTRIES + 1 }, (_, i) => (
            { platform: Platforms.Steam, url: `https://store.steampowered.com/app/${i}/`, title: `Game ${i}`, status: 'claimed' }
        ));

        const history = applyClaimUpdates([], updates, LATER);

        expect(history).toHaveLength(CLAIM_HISTORY_MAX_ENTRIES);
        expect(history.some((entry) => entry.title === 'Game 0')).toBe(false);
        expect(history.some((entry) => entry.title === `Game ${CLAIM_HISTORY_MAX_ENTRIES}`)).toBe(true);
    });
});

describe('endedOfferUpdates', () => {
    it('marks a tried game the store no longer lists as ended, leaving a claimed one claimed', () => {
        const triedA = 'https://store.epicgames.com/en-US/p/game-a';
        const triedB = 'https://store.epicgames.com/en-US/p/game-b';
        const stillListed = 'https://store.epicgames.com/en-US/p/game-c';
        const history = applyClaimUpdates([], [
            { platform: Platforms.Epic, url: triedA, title: 'A', status: 'notClaimed', reason: 'historyReasonUnconfirmed' },
            { platform: Platforms.Epic, url: triedB, title: 'B', status: 'claimed' },
            { platform: Platforms.Epic, url: stillListed, title: 'C', status: 'notClaimed', reason: 'historyReasonCaptcha' },
        ], EARLIER);

        const ended = applyClaimUpdates(history, endedOfferUpdates(Platforms.Epic, [triedA, triedB, stillListed], [{ link: stillListed, title: 'C' }]), LATER);

        expect(Object.fromEntries(ended.map((entry) => [entry.title, entry.reason ?? entry.status]))).toEqual({
            A: 'historyReasonEnded',
            B: 'claimed',
            C: 'historyReasonCaptcha',
        });
    });
});

describe('parseClaimHistoryUpdates', () => {
    it('drops reports with an unknown status and fields of the wrong kind', () => {
        const updates = parseClaimHistoryUpdates([
            { platform: Platforms.Steam, url: 'https://store.steampowered.com/app/1/', status: 'claimed', reason: 'extName' },
            { platform: Platforms.Steam, status: 'stolen' },
            'claimed',
        ]);

        expect(updates).toEqual([{ platform: Platforms.Steam, url: 'https://store.steampowered.com/app/1/', status: 'claimed' }]);
    });
});

describe('recordClaimHistory', () => {
    beforeEach(() => {
        fakeBrowser.reset();
    });

    it('keeps both of two reports that arrive at once', async () => {
        await Promise.all([
            recordClaimHistory({ platform: Platforms.Steam, url: 'https://store.steampowered.com/app/1/', title: 'One', status: 'claimed' }),
            recordClaimHistory({ platform: Platforms.Steam, url: 'https://store.steampowered.com/app/2/', title: 'Two', status: 'claimed' }),
        ]);

        const stored = await getStorageItem<ClaimHistoryEntry[]>(CLAIM_HISTORY_KEY);
        expect(stored?.map((entry) => entry.title).sort()).toEqual(['One', 'Two']);
    });
});

describe('periodRange', () => {
    // Local time throughout, as the popup shows it.
    const day = (year: number, month: number, date: number) => new Date(year, month - 1, date);

    it.each([
        ['a Thursday', day(2026, 12, 10), day(2026, 12, 7)],
        ['a Sunday, the last day of its week', new Date(2026, 11, 13, 23, 59), day(2026, 12, 7)],
        ['a Monday, the first day of a new week', day(2026, 12, 14), day(2026, 12, 14)],
        ['New Year\'s Day, in a week that started the year before', day(2026, 1, 1), day(2025, 12, 29)],
    ])('starts the week of %s on Monday', (_label, now, monday) => {
        const range = periodRange('weekly', now);

        expect(range.start).toEqual(monday);
        expect(range.end).toEqual(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7));
    });

    it.each([
        ['daily', -1, day(2025, 12, 31), day(2026, 1, 1)],
        ['weekly', -1, day(2025, 12, 22), day(2025, 12, 29)],
        ['monthly', -1, day(2025, 12, 1), day(2026, 1, 1)],
        ['yearly', -1, day(2025, 1, 1), day(2026, 1, 1)],
        ['monthly', 0, day(2026, 1, 1), day(2026, 2, 1)],
        ['yearly', 0, day(2026, 1, 1), day(2027, 1, 1)],
    ] as const)('moves %s periods back across the new year (offset %i)', (period, offset, start, end) => {
        expect(periodRange(period, new Date(2026, 0, 1, 12), offset)).toEqual({ start, end });
    });
});

describe('entriesInPeriod', () => {
    it('counts an entry by when it last changed, from the period\'s first moment up to the next period\'s', () => {
        const range = periodRange('daily', new Date(2026, 11, 10, 12));
        const at = (date: Date, title: string): ClaimHistoryEntry => ({
            platform: Platforms.Steam, gameId: title, title, url: '', status: 'claimed',
            firstSeenAt: date.toISOString(), updatedAt: date.toISOString(),
        });
        const entries = [
            at(new Date(2026, 11, 9, 23, 59, 59), 'day before'),
            at(new Date(2026, 11, 10, 0, 0, 0), 'first moment'),
            at(new Date(2026, 11, 10, 23, 59, 59), 'last moment'),
            at(new Date(2026, 11, 11, 0, 0, 0), 'next day'),
        ];

        expect(entriesInPeriod(entries, range).map((entry) => entry.title)).toEqual(['last moment', 'first moment']);
    });
});

describe('redeemLink', () => {
    it.each([
        ['Steam, on its activation page', { code: 'AAAA-BBBB', redeemPlatform: 'Steam' as const },
            { url: 'https://store.steampowered.com/account/registerkey?key=AAAA-BBBB', isPrefilled: true }],
        ['GOG, in its redeem page\'s path', { code: 'GOG 1/2', redeemPlatform: 'GOG' as const },
            { url: 'https://www.gog.com/redeem/GOG%201%2F2', isPrefilled: true }],
        ['Microsoft, through the extension\'s redeem script', { code: 'MS-1', redeemPlatform: 'Windows' as const, title: 'Game' },
            { url: 'https://account.microsoft.com/billing/redeem?extCode=MS-1&extTitle=Game', isPrefilled: true }],
        ['Legacy Games, through the link its claim built', { code: 'LG-1', redeemPlatform: 'Legacy' as const, redeemUrl: 'https://promo.legacygames.com/x?extCode=LG-1' },
            { url: 'https://promo.legacygames.com/x?extCode=LG-1', isPrefilled: true }],
        ['a key for another store, on the page it was kept with', { code: 'OTHER', redeemPlatform: 'IndieGala' as const, redeemUrl: 'https://www.indiegala.com/gift-bundle/1' },
            { url: 'https://www.indiegala.com/gift-bundle/1', isPrefilled: false }],
    ])('opens a code for %s', (_label, entry, expected) => {
        expect(redeemLink({ title: 'Game', ...entry })).toEqual(expected);
    });

    it('has nowhere to go without a known store or page', () => {
        expect(redeemLink({ title: 'Game', code: 'X' })).toBeNull();
    });

    it('evicts other entries before an unredeemed pending code', () => {
        const pending: ClaimHistoryUpdate = { code: 'KEY-1', platform: Platforms.IndieGala, url: 'https://store.steampowered.com/account/registerkey?key=KEY-1', title: 'Key', status: 'codePending' };
        const others: ClaimHistoryUpdate[] = Array.from({ length: CLAIM_HISTORY_MAX_ENTRIES }, (_, i) => (
            { platform: Platforms.Steam, url: `https://store.steampowered.com/app/${i}/`, title: `Game ${i}`, status: 'claimed' }
        ));

        const history = applyClaimUpdates([], [pending, ...others], LATER);

        expect(history).toHaveLength(CLAIM_HISTORY_MAX_ENTRIES);
        expect(history.some((entry) => entry.code === 'KEY-1')).toBe(true);
        expect(history.some((entry) => entry.title === 'Game 0')).toBe(false);
    });
});

describe('withHistoryClaimStatus', () => {
    const listed = (platform: Platforms, link: string, title: string): FreeGame => ({ platform, link, title, img: '' });

    // Steam's ownership lookup and IndieGala's claimed slugs never reached the
    // Free Games list, so games the Claims tab showed as claimed had no mark.
    it('marks a listed Steam game and IndieGala freebie claimed once the history says so', () => {
        const history = applyClaimUpdates([], [
            { platform: Platforms.Steam, url: 'https://store.steampowered.com/app/204450/?snr=1', title: 'Call of Juarez: Gunslinger', status: 'claimed' },
            { platform: Platforms.IndieGala, url: 'https://freebies.indiegala.com/my-darkest-witch/', title: 'My Darkest Witch', status: 'claimed' },
        ], LATER);
        const games = [
            listed(Platforms.Steam, 'https://store.steampowered.com/app/204450/Call_of_Juarez_Gunslinger/', 'Call of Juarez: Gunslinger'),
            listed(Platforms.IndieGala, 'https://freebies.indiegala.com/my-darkest-witch', 'My Darkest Witch'),
        ];

        expect(withHistoryClaimStatus(games, history).map((game) => game.claimed)).toEqual([true, true]);
    });

    it('leaves a game unmarked when its history entry is not a claim, or is for another store', () => {
        const history = applyClaimUpdates([], [
            { platform: Platforms.IndieGala, url: 'https://freebies.indiegala.com/ancient-evil', title: 'Ancient Evil', status: 'notClaimed', reason: 'historyReasonSignedOut' },
            { platform: Platforms.Epic, url: 'https://store.steampowered.com/app/1/', title: 'Other', status: 'claimed' },
        ], LATER);
        const games = [
            listed(Platforms.IndieGala, 'https://freebies.indiegala.com/ancient-evil', 'Ancient Evil'),
            listed(Platforms.Steam, 'https://store.steampowered.com/app/1/', 'Other'),
        ];

        expect(withHistoryClaimStatus(games, history).map((game) => game.claimed)).toEqual([undefined, undefined]);
    });
});

function entry(overrides: Partial<ClaimHistoryEntry>): ClaimHistoryEntry {
    return {
        platform: Platforms.Epic, gameId: 'p/game', title: 'Game', url: 'https://store.epicgames.com/p/game',
        status: 'claimed', firstSeenAt: EARLIER.toISOString(), updatedAt: EARLIER.toISOString(), ...overrides,
    };
}

describe('notClaimedUpdate', () => {
    it("records a listed game's cover, but not the extension's stand-in icon", () => {
        const listedGame = (img: string): FreeGame => ({ platform: Platforms.Epic, link: EPIC_GAME, title: 'Some Game', img });

        expect(notClaimedUpdate(listedGame('https://cdn/cover.jpg'), 'historyReasonUnconfirmed').imageUrl).toBe('https://cdn/cover.jpg');
        expect(notClaimedUpdate(listedGame(FALLBACK_GAME_IMAGE), 'historyReasonUnconfirmed').imageUrl).toBeUndefined();
    });
});

describe('historyArtwork', () => {
    const epicListed: FreeGame = { platform: Platforms.Epic, link: 'https://store.epicgames.com/en-US/p/game', title: 'Game', img: 'https://cdn/game.jpg', description: 'Blurb' };

    it("borrows the cover of the stored list's game with the same store and id, whatever its address's language", () => {
        expect(historyArtwork(entry({}), gameArtworkIndex([epicListed]))).toEqual({ imageUrl: 'https://cdn/game.jpg', description: 'Blurb' });
    });

    it('keeps the cover recorded with the entry over a listed one', () => {
        expect(historyArtwork(entry({ imageUrl: 'https://cdn/own.jpg' }), gameArtworkIndex([epicListed])).imageUrl).toBe('https://cdn/own.jpg');
    });

    it("never takes another store's game with the same id", () => {
        expect(historyArtwork(entry({ platform: Platforms.GOG }), gameArtworkIndex([epicListed])).imageUrl).toBeUndefined();
    });

    it('finds a code, kept by its code, by its offer\'s title', () => {
        const offer: FreeGame = { platform: Platforms.PrimeGaming, link: 'https://luna.amazon.com/claims/x/dp/amzn1.x', title: 'WarBreeds', img: 'https://cdn/wb.jpg' };
        const code = entry({ platform: Platforms.PrimeGaming, gameId: 'code:AAAA', code: 'AAAA', title: 'WarBreeds', status: 'codePending' });

        expect(historyArtwork(code, gameArtworkIndex([offer])).imageUrl).toBe('https://cdn/wb.jpg');
    });

    it("doesn't borrow another game's cover by title for an entry without a code", () => {
        const other: FreeGame = { ...epicListed, link: 'https://store.epicgames.com/en-US/p/other' };

        expect(historyArtwork(entry({ gameId: 'p/unlisted' }), gameArtworkIndex([other])).imageUrl).toBeUndefined();
    });

    it("leaves a game listed with only the stand-in icon to the placeholder", () => {
        expect(historyArtwork(entry({}), gameArtworkIndex([{ ...epicListed, img: FALLBACK_GAME_IMAGE }])).imageUrl).toBeUndefined();
    });
});

describe('groupByDay', () => {
    it('splits newest-first entries at local midnight, a new year included', () => {
        const at = (date: Date, title: string) => entry({ title, updatedAt: date.toISOString() });
        const entries = [
            at(new Date(2027, 0, 1, 0, 0, 0), 'new year'),
            at(new Date(2026, 11, 31, 23, 59, 59), 'eve late'),
            at(new Date(2026, 11, 31, 8, 0, 0), 'eve early'),
            at(new Date(2026, 11, 30, 12, 0, 0), 'before'),
        ];

        expect(groupByDay(entries).map(({ day, entries: games }) => [day, games.map((game) => game.title)])).toEqual([
            [new Date(2027, 0, 1), ['new year']],
            [new Date(2026, 11, 31), ['eve late', 'eve early']],
            [new Date(2026, 11, 30), ['before']],
        ]);
    });

    it('groups entries with an invalid date in one section', () => {
        const entries = [entry({ title: 'a', updatedAt: 'nope' }), entry({ title: 'b', updatedAt: '' })];

        expect(groupByDay(entries).map((section) => section.entries.length)).toEqual([2]);
    });
});

describe('entriesWithStat', () => {
    const entries = [
        entry({ gameId: 'a', status: 'claimed' }),
        entry({ gameId: 'b', status: 'codeRedeemed' }),
        entry({ gameId: 'c', status: 'notClaimed' }),
        entry({ gameId: 'd', status: 'codePending' }),
    ];

    it('shows, for each count, exactly the entries it counts', () => {
        const counts = countClaims(entries);
        for (const stat of ['claimed', 'notClaimed', 'codesToRedeem'] as const) {
            expect(entriesWithStat(entries, stat)).toHaveLength(counts[stat]);
        }
        expect(entriesWithStat(entries, 'claimed').map((e) => e.gameId)).toEqual(['a', 'b']);
    });

    it('shows everything without a count chosen', () => {
        expect(entriesWithStat(entries, null)).toEqual(entries);
    });
});
