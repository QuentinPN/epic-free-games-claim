import {useMemo, useState} from "react";
import {useStorage, useStorageValue} from "@/entrypoints/hooks/useStorage.ts";
import {useCopyCode} from "@/entrypoints/hooks/useCopyCode.ts";
import {useGameLists} from "@/entrypoints/hooks/useGameLists.ts";
import {Platforms} from "@/entrypoints/enums/platforms.ts";
import {
    ArtworkIndex,
    CLAIM_HISTORY_KEY,
    ClaimHistoryEntry,
    ClaimStat,
    countClaims,
    entriesInPeriod,
    entriesWithStat,
    gameArtworkIndex,
    groupByDay,
    HISTORY_PERIODS,
    HistoryPeriod,
    historyArtwork,
    noteClaimHistory,
    periodRange,
    redeemLink,
} from "@/entrypoints/utils/claimHistory.ts";
import {removePendingRedemption} from "@/entrypoints/utils/pendingRedemptions.ts";
import {codelessText, daySectionLabel, historyMetaLine, historyStatus, periodLabel} from "@/entrypoints/utils/popupText.ts";
import {MessageKey, t} from "@/entrypoints/utils/i18n.ts";
import Icon from "@/entrypoints/components/Icon.tsx";
import PlatformFilter, {ALL_PLATFORMS} from "@/entrypoints/components/PlatformFilter.tsx";
import {GameCardFrame} from "@/entrypoints/components/GameCard.tsx";

const PERIOD_LABELS: Record<HistoryPeriod, MessageKey> = {
    daily: "claimsPeriodDaily",
    weekly: "claimsPeriodWeekly",
    monthly: "claimsPeriodMonthly",
    yearly: "claimsPeriodYearly",
};

const EMPTY_PERIOD: Record<HistoryPeriod, MessageKey> = {
    daily: "claimsEmptyDaily",
    weekly: "claimsEmptyWeekly",
    monthly: "claimsEmptyMonthly",
    yearly: "claimsEmptyYearly",
};

// The counts, coloured like the status lines they filter to.
const STATS: { stat: ClaimStat; label: MessageKey; tone: string }[] = [
    {stat: "claimed", label: "claimsClaimed", tone: "claimed"},
    {stat: "notClaimed", label: "claimsNotClaimed", tone: "missed"},
    {stat: "codesToRedeem", label: "claimsCodesToRedeem", tone: "pending"},
];

function ClaimsHistory() {
    // Read-only and live: only the background writes the history.
    const history = useStorageValue<ClaimHistoryEntry[]>(CLAIM_HISTORY_KEY) ?? [];
    const [period, setPeriod] = useStorage<HistoryPeriod>("claimsPeriod", "weekly");
    const [platforms, setPlatforms] = useStorage<Platforms[]>("claimsPlatforms", ALL_PLATFORMS);
    // One count's games only; null: all of them.
    const [stat, setStat] = useState<ClaimStat | null>(null);
    // 0 is the current period, -1 the one before; never ahead of now.
    const [offset, setOffset] = useState(0);
    const lists = useGameLists();
    const artwork = useMemo(
        () => gameArtworkIndex([...lists.epic, ...lists.primeGaming, ...lists.steam, ...lists.gog, ...lists.indieGala, ...lists.future]),
        [lists.epic, lists.primeGaming, lists.steam, lists.gog, lists.indieGala, lists.future],
    );

    const now = new Date();
    const range = periodRange(period, now, offset);
    const inPeriod = entriesInPeriod(history, range).filter((entry) => platforms.includes(entry.platform));
    const counts = countClaims(inPeriod);
    const shown = entriesWithStat(inPeriod, stat);
    // A day needs no day heading.
    const sections = period === "daily" ? [{day: range.start, entries: [...shown]}] : groupByDay(shown);

    function choosePeriod(next: HistoryPeriod) {
        setPeriod(next);
        setOffset(0);
    }

    return (
        <div className="tab-content">
            <div className="filter-bar">
                <PlatformFilter visiblePlatforms={platforms} onChange={setPlatforms}/>
            </div>
            <div className="filter-bar" role="group" aria-label={t("claimsPeriodLabel")}>
                {HISTORY_PERIODS.map((option) => (
                    <button key={option} type="button" className={`chip${option === period ? " active" : ""}`}
                            aria-pressed={option === period} onClick={() => choosePeriod(option)}>
                        {t(PERIOD_LABELS[option])}
                    </button>
                ))}
            </div>
            <div className="period-nav">
                <button type="button" className="icon-button" onClick={() => setOffset(offset - 1)}
                        aria-label={t("claimsPrevious")} title={t("claimsPrevious")}>
                    <Icon name="chevronLeft"/>
                </button>
                <span className="period-label" aria-live="polite">{periodLabel(period, range)}</span>
                <button type="button" className="icon-button" onClick={() => setOffset(offset + 1)} disabled={offset >= 0}
                        aria-label={t("claimsNext")} title={t("claimsNext")}>
                    <Icon name="chevronRight"/>
                </button>
            </div>
            <div className="claims-stats" role="group" aria-label={t("claimsStatusFilterLabel")}>
                {STATS.map(({stat: option, label, tone}) => (
                    <button key={option} type="button" className={`chip stat-pill ${tone}${option === stat ? " active" : ""}`}
                            aria-pressed={option === stat} onClick={() => setStat(option === stat ? null : option)}>
                        <span className="stat-count">{counts[option]}</span> {t(label)}
                    </button>
                ))}
            </div>
            {inPeriod.length === 0 && <p className="empty-state">{t(EMPTY_PERIOD[period])}</p>}
            {inPeriod.length > 0 && shown.length === 0 && <p className="empty-state">{t("claimsFilterEmpty")}</p>}
            {shown.length > 0 && sections.map(({day, entries}) => (
                <section className="claims-day" key={day.getTime()}>
                    {period !== "daily" && <h2 className="section-heading">{daySectionLabel(day, now)}</h2>}
                    <div className="game-list">
                        {entries.map((entry) => (
                            <ClaimCard entry={entry} artwork={artwork} key={`${entry.platform}|${entry.gameId}`}/>
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
}

// The redeem page confirms a code itself (GOG's, Microsoft's, Steam's): this
// is for one redeemed by hand. A code's own removal records it (see
// removePendingRedemption); one that wasn't read goes by its game.
function markRedeemed(entry: ClaimHistoryEntry) {
    if (entry.code) {
        void removePendingRedemption(entry.code);
    } else {
        void noteClaimHistory({platform: entry.platform, gameId: entry.gameId, status: "codeRedeemed"});
    }
}

function ClaimCard({entry, artwork}: { entry: ClaimHistoryEntry; artwork: ArtworkIndex }) {
    const {imageUrl, description} = historyArtwork(entry, artwork);
    const status = historyStatus(entry);

    return (
        <GameCardFrame className="claim-card" imageUrl={imageUrl} platform={entry.platform}
                       title={<a href={entry.url} target="_blank" rel="noopener noreferrer">{entry.title}</a>}
                       meta={historyMetaLine(entry)}
                       status={<p className={`game-status ${status.tone}`}>{status.text}</p>}
                       description={description}>
            {entry.status === "codeRedeemed" && entry.code && <code className="code-pill redeemed">{entry.code}</code>}
            {entry.status === "codePending" && <CodeActions entry={entry}/>}
        </GameCardFrame>
    );
}

function CodeActions({entry}: { entry: ClaimHistoryEntry }) {
    const {copiedCode, copy} = useCopyCode();
    const link = redeemLink(entry);
    const codeless = codelessText(entry.redeemPlatform);

    return (
        <>
            {!entry.code && <p className="hint">{codeless.hint}</p>}
            {link && entry.code && !link.isPrefilled && <p className="hint">{t("claimsRedeemCopiesCode")}</p>}
            <div className="pending-redemption-actions claim-actions">
                {entry.code && <code className="code-pill">{entry.code}</code>}
                {entry.code && (
                    <button type="button" onClick={() => copy(entry.code!)}>
                        {copiedCode === entry.code ? t("pendingCopied") : t("pendingCopy")}
                    </button>
                )}
                {link && (
                    <a href={link.url} target="_blank" rel="noopener noreferrer"
                       onClick={() => { if (entry.code && !link.isPrefilled) void copy(entry.code); }}>
                        {entry.code ? t("claimsRedeem") : codeless.link}
                    </a>
                )}
                <button type="button" onClick={() => markRedeemed(entry)}>{t("claimsMarkRedeemed")}</button>
            </div>
        </>
    );
}

export default ClaimsHistory;
