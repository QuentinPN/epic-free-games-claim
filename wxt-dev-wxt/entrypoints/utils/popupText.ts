import { FreeGame } from "@/entrypoints/types/freeGame.ts";
import { parseGameDate } from "@/entrypoints/utils/gameDates.ts";
import { formatLocale, MessageKey, t, tPlural } from "@/entrypoints/utils/i18n.ts";
import { HealthError, HealthProblem } from "@/entrypoints/utils/health.ts";
import { Platforms } from "@/entrypoints/enums/platforms.ts";
import { LoginState } from "@/entrypoints/utils/loginState.ts";
import { PendingRedemption, RedeemPlatform } from "@/entrypoints/utils/pendingRedemptions.ts";
import type { ClaimHistoryEntry, ClaimStatus, HistoryPeriod, PeriodRange } from "@/entrypoints/utils/claimHistory.ts";

// Short copy the popup builds from stored data, kept here so it can be tested.

// Whether a warning's dialog offers "Try again": Epic's captcha, a check it
// left for the user (an age gate, a security check), or a claim tab that did
// not get to the end. The tab may be gone (closed, or given up on after 10
// minutes) by the time the user sees it. "Try again" reruns Epic's claim at
// once (the background's retryEpicClaim).
export function canRetryClaim(platform: Platforms, problem: HealthProblem): boolean {
    return platform === Platforms.Epic && (problem === "captcha" || problem === "action" || problem === "unfinished");
}

export type LoginDisplay = "signedIn" | "accountWarning" | "signedOut" | "unchecked";

// What a store's sign-in badge shows. Only a stored `false` (a store's own page
// or a check saw a signed-out session) is "signedOut"; no answer yet is
// "unchecked", which must not alarm: most installers are already signed in.
export function loginDisplay(state: LoginState, hasAccountWarning: boolean): LoginDisplay {
    if (state === true) return hasAccountWarning ? "accountWarning" : "signedIn";
    if (state === false) return "signedOut";
    return "unchecked";
}

export function claimedCountLabel(count: number): string {
    return tPlural("headerClaimedCount", count);
}

// "Prime Gaming → GOG" for a Prime offer that goes to another store.
export function platformLabel(game: FreeGame): string {
    return game.store ? `${game.platform} → ${game.store}` : game.platform;
}

function shortDate(date: Date, now: Date, locale: string): string {
    const isOtherYear = date.getFullYear() !== now.getFullYear();
    return date.toLocaleDateString(locale, {
        month: "short",
        day: "numeric",
        ...(isOtherYear ? { year: "numeric" } : {}),
    });
}

/**
 * "Free until Nov 13" for a current giveaway, "Nov 13 – Nov 20" (or "From
 * Nov 13") for an upcoming one, or null when the store gave no usable date.
 */
export function gameDateLabel(game: FreeGame, now: Date = new Date(), locale: string = formatLocale()): string | null {
    const start = parseGameDate(game.startDate);
    const end = parseGameDate(game.endDate);
    if (game.future) {
        if (!start) return null;
        return end
            ? t("gameDateRange", [shortDate(start, now, locale), shortDate(end, now, locale)])
            : t("gameFreeFrom", shortDate(start, now, locale));
    }
    return end ? t("gameFreeUntil", shortDate(end, now, locale)) : null;
}

// A game card's one meta line: "Epic Games · Free until Nov 13", or
// "Steam" when the store gave no date.
export function gameMetaLine(game: FreeGame, now: Date = new Date(), locale: string = formatLocale()): string {
    const dateLabel = gameDateLabel(game, now, locale);
    return dateLabel ? `${platformLabel(game)} · ${dateLabel}` : platformLabel(game);
}

const HEALTH_LABEL_KEYS: Record<HealthProblem, MessageKey> = {
    network: "healthNetwork",
    changed: "healthChanged",
    captcha: "healthCaptcha",
    action: "healthAction",
    unfinished: "healthUnfinished",
};

// A store warning's short name: "Can't reach store", "Store changed", ...
export function healthLabel(problem: HealthProblem): string {
    return t(HEALTH_LABEL_KEYS[problem]);
}

/**
 * A store warning's details line: what went wrong, then when. A claim tab's
 * explanation is stored as a key and translated here; a check's diagnostic
 * stays as it was. With neither (a stored key a later release renamed
 * resolves to ""), the warning's own name stands in, so the tooltip never
 * reads " (11/14/2026, ...)".
 */
export function healthTooltip(error: HealthError, locale: string = formatLocale()): string {
    const detail = (error.detailKey && t(error.detailKey)) || error.detail || healthLabel(error.problem);
    const time = new Date(error.at).toLocaleString(locale);
    return t("healthTooltip", [detail, time]);
}

const HEALTH_HELP_KEYS: Record<HealthProblem, MessageKey> = {
    network: "healthNetworkHelp",
    changed: "healthChangedHelp",
    captcha: "healthCaptchaHelp",
    action: "healthActionHelp",
    unfinished: "healthUnfinishedHelp",
};

// A store warning's explanation in its dialog: what it means, what to try.
export function healthHelp(problem: HealthProblem, store: string): string {
    return t(HEALTH_HELP_KEYS[problem], store);
}

// Why a code is still pending: its stored key, translated, or the English
// text earlier versions stored. Undefined when neither gives any text.
// Where a code that wasn't read was kept, and how to get there.
export function codelessText(platform: RedeemPlatform | undefined): { hint: string; link: string } {
    return platform === "IndieGala"
        ? { hint: t("pendingIndieGalaKeyNotRead"), link: t("pendingOpenOnIndieGala") }
        : { hint: t("pendingAmazonCodeNotRead"), link: t("pendingOpenOnAmazon") };
}

export function pendingReasonText(entry: PendingRedemption): string | undefined {
    return (entry.reasonKey && t(entry.reasonKey)) || entry.reason || undefined;
}

/**
 * The first-claim line: when the first claim runs ("at 10:30" today,
 * "tomorrow at 10:30" otherwise), or "in a moment" once that time has passed.
 * Null when there is no usable time (already cleared, or never stored).
 */
export function firstClaimLabel(firstClaimAt: unknown, now: Date, locale: string = formatLocale()): string | null {
    if (typeof firstClaimAt !== "string") return null;
    const at = new Date(firstClaimAt);
    if (Number.isNaN(at.getTime())) return null;
    if (at.getTime() <= now.getTime()) return t("welcomeFirstClaimSoon");
    const time = at.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
    return at.toDateString() === now.toDateString()
        ? t("welcomeFirstClaimAt", time)
        : t("welcomeFirstClaimTomorrow", time);
}

// The Claims tab's period: "Wed, Dec 10, 2026", "Dec 8 – 14, 2026",
// "December 2026" or "2026", in the popup's language.
export function periodLabel(period: HistoryPeriod, range: PeriodRange, locale: string = formatLocale()): string {
    switch (period) {
        case "daily":
            return range.start.toLocaleDateString(locale, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
        case "weekly": {
            const sunday = new Date(range.end.getFullYear(), range.end.getMonth(), range.end.getDate() - 1);
            return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric" }).formatRange(range.start, sunday);
        }
        case "monthly":
            return range.start.toLocaleDateString(locale, { month: "long", year: "numeric" });
        case "yearly":
            return range.start.toLocaleDateString(locale, { year: "numeric" });
    }
}

// A Claims card's meta line: "Epic Games · Dec 8", the day of the claim or
// of the last attempt.
export function historyMetaLine(entry: ClaimHistoryEntry, now: Date = new Date(), locale: string = formatLocale()): string {
    return `${entry.platform} · ${shortDate(new Date(entry.updatedAt), now, locale)}`;
}

export type HistoryTone = "claimed" | "missed" | "pending" | "redeemed";

const HISTORY_STATUS: Record<ClaimStatus, { tone: HistoryTone; key: MessageKey }> = {
    claimed: { tone: "claimed", key: "claimsStatusClaimed" },
    notClaimed: { tone: "missed", key: "claimsStatusNotClaimed" },
    codePending: { tone: "pending", key: "claimsCodePending" },
    codeRedeemed: { tone: "redeemed", key: "claimsCodeRedeemed" },
};

// A Claims card's coloured status line: "Not claimed · Not signed in to the
// store". A stored reason key a later release dropped (it resolves to "")
// leaves the status alone.
export function historyStatus(entry: Pick<ClaimHistoryEntry, "status" | "reason">): { tone: HistoryTone; text: string } {
    const { tone, key } = HISTORY_STATUS[entry.status];
    const showsReason = entry.status === "notClaimed" || entry.status === "codePending";
    const reason = showsReason && entry.reason ? t(entry.reason) : "";
    return { tone, text: reason ? `${t(key)} · ${reason}` : t(key) };
}

// A Claims day heading: "Today", "Yesterday", else the date ("Mon, Dec 8"),
// with its year when it isn't this one.
export function daySectionLabel(day: Date, now: Date = new Date(), locale: string = formatLocale()): string {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
    if (start === today.getTime()) return t("claimsToday");
    if (start === yesterday.getTime()) return t("claimsYesterday");
    return day.toLocaleDateString(locale, {
        weekday: "short",
        month: "short",
        day: "numeric",
        ...(day.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
    });
}
