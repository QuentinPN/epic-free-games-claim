import { browser } from "wxt/browser";
import { Platforms } from "@/entrypoints/enums/platforms.ts";
import { FALLBACK_GAME_IMAGE, FreeGame } from "@/entrypoints/types/freeGame.ts";
import { getStorageItem, setStorageItem } from "@/entrypoints/hooks/useStorage.ts";
import { epicProductKey } from "@/entrypoints/utils/epicGames.ts";
import { indieGalaFreebieSlug } from "@/entrypoints/utils/indieGalaGiveaway.ts";
import { steamActivationUrl } from "@/entrypoints/utils/steamKeyActivation.ts";
import { buildMicrosoftRedeemUrl } from "@/entrypoints/utils/microsoftRedeem.ts";
import { extractRedeemCodeParam } from "@/entrypoints/utils/redeemCode.ts";
import type { HealthProblem } from "@/entrypoints/utils/health.ts";
import type { MessageKey } from "@/entrypoints/utils/i18n.ts";
import {
    PENDING_REASON_KEYS,
    type PendingReasonKey,
    type PendingRedemption,
    type RedeemPlatform,
} from "@/entrypoints/utils/pendingRedemptions.ts";

// The popup's Claims tab: what each store offered and what came of it, one
// entry per store and game, kept across runs. Only the background writes it
// (recordClaimHistory, one write at a time); content scripts and the popup
// hand their updates over with noteClaimHistory.

export const CLAIM_HISTORY_KEY = "claimHistory";
// The entries updated longest ago go first.
export const CLAIM_HISTORY_MAX_ENTRIES = 2000;

// - claimed: the game is on the account (claimed now, or found already owned)
// - notClaimed: the store offered it and the extension didn't get it
// - codePending: a code or key the user still has to redeem
// - codeRedeemed: that code was redeemed (confirmed by its page, or marked by the user)
export const CLAIM_STATUSES = ["claimed", "notClaimed", "codePending", "codeRedeemed"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

// Why a game wasn't claimed, as message keys. Entries outlive releases, so a
// key here must not be renamed: see entrypoints/tests/storedMessageKeys.test.ts.
export const HISTORY_REASON_KEYS = [
    "historyReasonUnconfirmed",
    "historyReasonSignedOut",
    "historyReasonCaptcha",
    "historyReasonAction",
    "historyReasonUnfinished",
    "historyReasonFailed",
    "historyReasonLinkRequired",
    "historyReasonEnded",
] as const satisfies readonly MessageKey[];

export type HistoryReasonKey = (typeof HISTORY_REASON_KEYS)[number];
// A code's reason is its pending redemption's.
export type ClaimReasonKey = HistoryReasonKey | PendingReasonKey;

export interface ClaimHistoryEntry {
    // The store that offered it: Prime Gaming for an Amazon code, IndieGala
    // for a key from its wheel or a gift.
    platform: Platforms;
    // See claimHistoryGameId.
    gameId: string;
    title: string;
    // The game's page on that store (a code without one: where it shows).
    url: string;
    firstSeenAt: string;
    // When its status last changed: the Claims tab's periods go by this.
    updatedAt: string;
    status: ClaimStatus;
    reason?: ClaimReasonKey;
    code?: string;
    // The store the code is redeemed on.
    redeemPlatform?: RedeemPlatform;
    redeemUrl?: string;
    // The cover and blurb of the listed game it was recorded from; entries
    // without them borrow a stored list's (see historyArtwork).
    imageUrl?: string;
    description?: string;
}

// Identifies an entry by its code when it has one, else by store and game:
// a code's own pages (GOG's, Microsoft's) don't know the offer it came from.
// Only an update with a store, a page and a title can add an entry.
export interface ClaimHistoryUpdate {
    platform?: Platforms;
    url?: string;
    gameId?: string;
    title?: string;
    status: ClaimStatus;
    reason?: ClaimReasonKey;
    code?: string;
    redeemPlatform?: RedeemPlatform;
    redeemUrl?: string;
    imageUrl?: string;
    description?: string;
}

/**
 * The same game whichever of its store's addresses a page reports: Epic's
 * product key, IndieGala's freebie slug, Steam's app id, otherwise the path
 * without a language prefix (GOG's /en/), a trailing slash or Amazon's
 * /details success page; the host is left out, since Amazon serves the same
 * offer on every regional Luna site. Prime Gaming's in-place offers all share
 * one claims page, so those go by their title.
 */
export function claimHistoryGameId(platform: Platforms, url: string, title?: string): string {
    if (platform === Platforms.Epic) {
        const key = epicProductKey(url);
        if (key) return key;
    }
    if (platform === Platforms.IndieGala) {
        const slug = indieGalaFreebieSlug(url);
        if (slug) return slug;
    }
    let path: string;
    try {
        path = new URL(url).pathname;
    } catch {
        return url;
    }
    if (platform === Platforms.Steam) {
        const app = path.match(/\/app\/(\d+)/);
        if (app) return `app/${app[1]}`;
    }
    if (platform === Platforms.PrimeGaming && !path.includes("/dp/") && title) return `title:${title}`;
    return path
        .replace(/\/details\/?$/, "")
        .replace(/\/+$/, "")
        .replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i, "") || "/";
}

/**
 * The listed games the history has as on the account (claimed, or a redeemed
 * code), marked claimed: the one record every store's claim tab reports to,
 * so the Free Games list agrees with the Claims tab. Steam's ownership lookup
 * and IndieGala's claimed slugs never reached the list on their own.
 */
export function withHistoryClaimStatus<T extends Pick<FreeGame, "platform" | "link" | "title" | "claimed">>(
    games: readonly T[],
    history: readonly ClaimHistoryEntry[],
): T[] {
    const had = new Set(history
        .filter((entry) => hasStat(entry, "claimed"))
        .map((entry) => `${entry.platform}|${entry.gameId}`));
    if (had.size === 0) return [...games];
    return games.map((game) => !game.claimed && had.has(`${game.platform}|${claimHistoryGameId(game.platform, game.link, game.title)}`)
        ? { ...game, claimed: true }
        : game);
}

// A status only moves on toward the game being had, so a late or repeated
// report can't undo a claim or hide a pending code (a code's redeem failing
// for another reason still leaves it pending).
const STATUS_RANK: Record<ClaimStatus, number> = { notClaimed: 0, codePending: 1, claimed: 2, codeRedeemed: 3 };

function isAcceptedChange(entry: ClaimHistoryEntry, update: ClaimHistoryUpdate): boolean {
    return STATUS_RANK[update.status] >= STATUS_RANK[entry.status];
}

const COMPARED_FIELDS = ["status", "reason", "code", "redeemPlatform", "redeemUrl"] as const;

function withoutUnset<T extends object>(value: T): T {
    return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined && field !== "")) as T;
}

function findEntry(entries: readonly ClaimHistoryEntry[], update: ClaimHistoryUpdate, gameId: string | undefined): number {
    const byCode = update.code ? entries.findIndex((entry) => entry.code === update.code) : -1;
    if (byCode !== -1 || !update.platform || gameId === undefined) return byCode;
    return entries.findIndex((entry) => entry.platform === update.platform && entry.gameId === gameId);
}

function applyClaimUpdate(entries: readonly ClaimHistoryEntry[], update: ClaimHistoryUpdate, now: string): readonly ClaimHistoryEntry[] {
    const gameId = update.gameId ?? (update.platform && update.url ? claimHistoryGameId(update.platform, update.url, update.title) : undefined);
    const index = findEntry(entries, update, gameId);
    if (index === -1) {
        if (!update.platform || !update.url || !update.title || gameId === undefined) return entries;
        const added: ClaimHistoryEntry = withoutUnset({
            platform: update.platform,
            gameId,
            title: update.title,
            url: update.url,
            firstSeenAt: now,
            updatedAt: now,
            status: update.status,
            reason: update.reason,
            code: update.code,
            redeemPlatform: update.redeemPlatform,
            redeemUrl: update.redeemUrl,
            imageUrl: update.imageUrl,
            description: update.description,
        });
        return [...entries, added];
    }
    const entry = entries[index];
    if (!isAcceptedChange(entry, update)) return entries;
    // The reason goes with the status it explains; what identifies the game stays.
    const changed: ClaimHistoryEntry = withoutUnset({
        ...entry,
        status: update.status,
        reason: update.reason,
        code: update.code || entry.code,
        redeemPlatform: update.redeemPlatform ?? entry.redeemPlatform,
        redeemUrl: update.redeemUrl ?? entry.redeemUrl,
        imageUrl: entry.imageUrl ?? update.imageUrl,
        description: entry.description ?? update.description,
    });
    if (COMPARED_FIELDS.every((field) => changed[field] === entry[field])) return entries;
    // Moved to the end, so the list stays in update order for the cap.
    return [...entries.slice(0, index), ...entries.slice(index + 1), { ...changed, updatedAt: now }];
}

// The same array when nothing changed.
export function applyClaimUpdates(
    history: readonly ClaimHistoryEntry[],
    updates: readonly ClaimHistoryUpdate[],
    now: Date,
): readonly ClaimHistoryEntry[] {
    const at = now.toISOString();
    const next = updates.reduce((entries, update) => applyClaimUpdate(entries, update, at), history);
    return capEntries(next);
}

// Drops the oldest updates, keeping a pending code (the only copy of it)
// unless those alone exceed the cap.
function capEntries(entries: readonly ClaimHistoryEntry[]): readonly ClaimHistoryEntry[] {
    let excess = entries.length - CLAIM_HISTORY_MAX_ENTRIES;
    if (excess <= 0) return entries;
    const withoutOthers = entries.filter((entry) => entry.status === "codePending" || excess-- <= 0);
    return withoutOthers.slice(-CLAIM_HISTORY_MAX_ENTRIES);
}

type Updates = ClaimHistoryUpdate | readonly ClaimHistoryUpdate[] | null;

function asList(updates: Updates): ClaimHistoryUpdate[] {
    return ([] as ClaimHistoryUpdate[]).concat(updates ?? []);
}

// Two reports a moment apart (claim tabs, a code's pages) would otherwise
// both read the same list and one would lose the other's change.
let pendingWrite: Promise<void> = Promise.resolve();

// Background only: anywhere else, noteClaimHistory. Never throws.
export function recordClaimHistory(updates: Updates, now: Date = new Date()): Promise<void> {
    const list = asList(updates);
    if (list.length === 0) return pendingWrite;
    pendingWrite = pendingWrite.then(async () => {
        try {
            const history = (await getStorageItem<ClaimHistoryEntry[]>(CLAIM_HISTORY_KEY)) ?? [];
            const next = applyClaimUpdates(history, list, now);
            if (next !== history) await setStorageItem(CLAIM_HISTORY_KEY, next);
        } catch (error: unknown) {
            console.error("[claimHistory] couldn't record a claim:", error);
        }
    });
    return pendingWrite;
}

// From any part of the extension: the background records it at once, a
// content script or the popup sends it there. Never throws: the history must
// never cost a claim or a code.
export async function noteClaimHistory(updates: Updates): Promise<void> {
    const list = asList(updates);
    if (list.length === 0) return;
    if (import.meta.env.ENTRYPOINT === "background") return recordClaimHistory(list);
    try {
        await browser.runtime.sendMessage({ target: "background", action: "claimHistory", data: list });
    } catch (error: unknown) {
        console.warn("[claimHistory] couldn't send a claim to the background:", error);
    }
}

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
    typeof value === "string" && (values as readonly string[]).includes(value);

const REDEEM_PLATFORMS: readonly RedeemPlatform[] = ["GOG", "Windows", "Legacy", "Steam", "IndieGala"];

function optionalString(value: unknown): string | undefined {
    return typeof value === "string" && value !== "" ? value : undefined;
}

function parseClaimHistoryUpdate(raw: unknown): ClaimHistoryUpdate | null {
    if (typeof raw !== "object" || raw === null) return null;
    const data = raw as Record<string, unknown>;
    if (!isOneOf(CLAIM_STATUSES, data.status)) return null;
    const isReason = isOneOf(HISTORY_REASON_KEYS, data.reason) || isOneOf(PENDING_REASON_KEYS, data.reason);
    return withoutUnset<ClaimHistoryUpdate>({
        platform: isOneOf(Object.values(Platforms), data.platform) ? data.platform : undefined,
        url: optionalString(data.url),
        gameId: optionalString(data.gameId),
        title: optionalString(data.title),
        status: data.status,
        reason: isReason ? data.reason as ClaimReasonKey : undefined,
        code: optionalString(data.code),
        redeemPlatform: isOneOf(REDEEM_PLATFORMS, data.redeemPlatform) ? data.redeemPlatform : undefined,
        redeemUrl: optionalString(data.redeemUrl),
    });
}

// The background's check on a "claimHistory" message: anything malformed is dropped.
export function parseClaimHistoryUpdates(data: unknown): ClaimHistoryUpdate[] {
    return (Array.isArray(data) ? data : [data])
        .map(parseClaimHistoryUpdate)
        .filter((update): update is ClaimHistoryUpdate => update !== null);
}

// ---------- Updates from what the extension already learns ----------

// What a claim tab found: claimed (or already owned), or why not.
export type ClaimTabOutcome = "claimed" | "signedOut" | "failed" | "linkRequired" | HealthProblem;

const OUTCOME_REASONS: Record<Exclude<ClaimTabOutcome, "claimed">, HistoryReasonKey> = {
    signedOut: "historyReasonSignedOut",
    failed: "historyReasonFailed",
    linkRequired: "historyReasonLinkRequired",
    network: "historyReasonFailed",
    changed: "historyReasonFailed",
    captcha: "historyReasonCaptcha",
    action: "historyReasonAction",
    unfinished: "historyReasonUnfinished",
};

// `url` is the claim tab's page. Null without one.
export function claimTabUpdate(platform: Platforms, url: string | undefined, outcome: ClaimTabOutcome, title?: string): ClaimHistoryUpdate | null {
    if (!url) return null;
    return outcome === "claimed"
        ? { platform, url, title, status: "claimed" }
        : { platform, url, title, status: "notClaimed", reason: OUTCOME_REASONS[outcome] };
}

// Enough for the card's two clamped lines; 2000 entries stay small in storage.
const MAX_STORED_DESCRIPTION = 300;

// A listed game's cover, unless it is the extension's own stand-in icon.
function gameImage(game: Pick<FreeGame, "img">): string | undefined {
    return game.img && game.img !== FALLBACK_GAME_IMAGE ? game.img : undefined;
}

// A listed game the extension didn't get (yet).
export function notClaimedUpdate(game: FreeGame, reason: HistoryReasonKey): ClaimHistoryUpdate {
    return {
        platform: game.platform,
        url: game.link,
        title: game.title,
        status: "notClaimed",
        reason,
        imageUrl: gameImage(game),
        description: game.description?.slice(0, MAX_STORED_DESCRIPTION),
    };
}

// The games a claim was tried for (a claim-attempts record's links) that the
// store no longer lists: the giveaway ended. Those claimed keep their status.
export function endedOfferUpdates(
    platform: Platforms,
    attemptedLinks: readonly string[],
    listed: readonly (Pick<FreeGame, "link"> & { title?: string })[],
): ClaimHistoryUpdate[] {
    const listedIds = new Set(listed.map((game) => claimHistoryGameId(platform, game.link, game.title)));
    return attemptedLinks
        .filter((link) => !listedIds.has(claimHistoryGameId(platform, link)))
        .map((link) => ({ platform, url: link, status: "notClaimed", reason: "historyReasonEnded" }));
}

// Codes come from Amazon (Prime Gaming) and keys from IndieGala's wheel and gifts.
const CODE_SOURCES: Record<RedeemPlatform, Platforms> = {
    GOG: Platforms.PrimeGaming,
    Windows: Platforms.PrimeGaming,
    Legacy: Platforms.PrimeGaming,
    Steam: Platforms.IndieGala,
    IndieGala: Platforms.IndieGala,
};

// A pending redemption, as a code still to redeem. One without a code goes by
// the page it's kept on (an Amazon offer's, an IndieGala gift's).
export function pendingRedemptionUpdate(entry: PendingRedemption): ClaimHistoryUpdate {
    return {
        platform: CODE_SOURCES[entry.platform],
        url: entry.redeemUrl,
        gameId: entry.code ? `code:${entry.code}` : undefined,
        title: entry.title,
        status: "codePending",
        reason: entry.reasonKey,
        code: entry.code || undefined,
        redeemPlatform: entry.platform,
        redeemUrl: entry.redeemUrl,
    };
}

export function redeemedCodeUpdate(code: string): ClaimHistoryUpdate {
    return { code, status: "codeRedeemed" };
}

// ---------- The Claims tab's periods ----------

export const HISTORY_PERIODS = ["daily", "weekly", "monthly", "yearly"] as const;
export type HistoryPeriod = (typeof HISTORY_PERIODS)[number];

export interface PeriodRange {
    start: Date;
    // Exclusive.
    end: Date;
}

/**
 * The calendar day, week (from Monday), month or year containing `now`, in
 * local time, moved by `offset` periods (-1: the one before).
 */
export function periodRange(period: HistoryPeriod, now: Date, offset: number = 0): PeriodRange {
    const year = now.getFullYear();
    const month = now.getMonth();
    const day = now.getDate();
    switch (period) {
        case "daily":
            return { start: new Date(year, month, day + offset), end: new Date(year, month, day + offset + 1) };
        case "weekly": {
            const monday = day - ((now.getDay() + 6) % 7) + offset * 7;
            return { start: new Date(year, month, monday), end: new Date(year, month, monday + 7) };
        }
        case "monthly":
            return { start: new Date(year, month + offset, 1), end: new Date(year, month + offset + 1, 1) };
        case "yearly":
            return { start: new Date(year + offset, 0, 1), end: new Date(year + offset + 1, 0, 1) };
    }
}

// The entries whose status last changed within the range, newest first.
export function entriesInPeriod(entries: readonly ClaimHistoryEntry[], range: PeriodRange): ClaimHistoryEntry[] {
    const start = range.start.getTime();
    const end = range.end.getTime();
    return entries
        .filter((entry) => {
            const at = new Date(entry.updatedAt).getTime();
            return at >= start && at < end;
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

// The Claims tab's three counts, which also filter its list. Claimed counts
// the games on the account, redeemed codes included.
const CLAIM_STAT_STATUSES = {
    claimed: ["claimed", "codeRedeemed"],
    notClaimed: ["notClaimed"],
    codesToRedeem: ["codePending"],
} as const satisfies Record<string, readonly ClaimStatus[]>;

export type ClaimStat = keyof typeof CLAIM_STAT_STATUSES;
export type ClaimCounts = Record<ClaimStat, number>;

function hasStat(entry: ClaimHistoryEntry, stat: ClaimStat): boolean {
    return (CLAIM_STAT_STATUSES[stat] as readonly ClaimStatus[]).includes(entry.status);
}

export function countClaims(entries: readonly ClaimHistoryEntry[]): ClaimCounts {
    const count = (stat: ClaimStat) => entries.filter((entry) => hasStat(entry, stat)).length;
    return { claimed: count("claimed"), notClaimed: count("notClaimed"), codesToRedeem: count("codesToRedeem") };
}

// The entries a count stands for; all of them without one.
export function entriesWithStat(entries: readonly ClaimHistoryEntry[], stat: ClaimStat | null): readonly ClaimHistoryEntry[] {
    return stat ? entries.filter((entry) => hasStat(entry, stat)) : entries;
}

export interface DaySection {
    // Local midnight.
    day: Date;
    entries: ClaimHistoryEntry[];
}

// Entries (newest first) split by the local day they last changed, in order;
// those with no valid date share one section (an Invalid Date).
export function groupByDay(entries: readonly ClaimHistoryEntry[]): DaySection[] {
    const sections: DaySection[] = [];
    for (const entry of entries) {
        const at = new Date(entry.updatedAt);
        const day = new Date(at.getFullYear(), at.getMonth(), at.getDate());
        const last = sections[sections.length - 1];
        if (last && Object.is(last.day.getTime(), day.getTime())) last.entries.push(entry);
        else sections.push({ day, entries: [entry] });
    }
    return sections;
}

// ---------- Covers ----------

export interface HistoryArtwork {
    imageUrl?: string;
    description?: string;
}

export type ArtworkIndex = ReadonlyMap<string, HistoryArtwork>;

const artworkKey = (platform: Platforms, id: string) => `${platform}|${id}`;
const titleKey = (platform: Platforms, title: string) => artworkKey(platform, `title:${title.trim().toLowerCase()}`);

// The stored game lists' covers, by store and game, and by title for a code
// (kept by its code, which no listed game has).
export function gameArtworkIndex(games: readonly FreeGame[]): ArtworkIndex {
    const index = new Map<string, HistoryArtwork>();
    for (const game of games) {
        const imageUrl = gameImage(game);
        if (!imageUrl) continue;
        const artwork = withoutUnset({ imageUrl, description: game.description });
        index.set(artworkKey(game.platform, claimHistoryGameId(game.platform, game.link, game.title)), artwork);
        if (!index.has(titleKey(game.platform, game.title))) index.set(titleKey(game.platform, game.title), artwork);
    }
    return index;
}

// An entry's own cover, else its game's in a stored list; none: a placeholder.
export function historyArtwork(entry: ClaimHistoryEntry, index: ArtworkIndex): HistoryArtwork {
    if (entry.imageUrl) return withoutUnset({ imageUrl: entry.imageUrl, description: entry.description });
    const listed = index.get(artworkKey(entry.platform, entry.gameId))
        ?? (entry.code ? index.get(titleKey(entry.platform, entry.title)) : undefined);
    return listed ?? withoutUnset({ description: entry.description });
}

// ---------- Redeeming a code ----------

// GOG's redeem page takes the code in its path.
export const GOG_CODE_REDEEM_URL = "https://www.gog.com/redeem";

export interface RedeemLink {
    url: string;
    // False: the page opens empty, and the user pastes the code.
    isPrefilled: boolean;
}

/**
 * Where a code is redeemed, with the code filled in when the store allows:
 * Steam's activation page and GOG's redeem page take it in the address;
 * Microsoft's and Legacy Games' get it through the extension's own redeem
 * scripts (the same links the claim used). Otherwise the page the code was
 * kept with, empty. Null when there is nowhere to go.
 */
export function redeemLink(entry: Pick<ClaimHistoryEntry, "code" | "redeemPlatform" | "redeemUrl" | "title">): RedeemLink | null {
    const { code, redeemPlatform, redeemUrl } = entry;
    if (code && redeemPlatform === "Steam") return { url: steamActivationUrl(code), isPrefilled: true };
    if (code && redeemPlatform === "GOG") return { url: `${GOG_CODE_REDEEM_URL}/${encodeURIComponent(code)}`, isPrefilled: true };
    if (code && redeemPlatform === "Windows") return { url: buildMicrosoftRedeemUrl(code, entry.title), isPrefilled: true };
    if (!redeemUrl) return null;
    return { url: redeemUrl, isPrefilled: !!code && carriesCode(redeemUrl, code) };
}

function carriesCode(url: string, code: string): boolean {
    try {
        return extractRedeemCodeParam(new URL(url).search) === code;
    } catch {
        return false;
    }
}
