import {useState} from "react";
import {useStorage, useStorageValue} from "@/entrypoints/hooks/useStorage.ts";
import {useCopyCode} from "@/entrypoints/hooks/useCopyCode.ts";
import {Platforms} from "@/entrypoints/enums/platforms.ts";
import {
    CLAIM_HISTORY_KEY,
    ClaimHistoryEntry,
    countClaims,
    entriesInPeriod,
    HISTORY_PERIODS,
    HistoryPeriod,
    noteClaimHistory,
    periodRange,
    redeemLink,
} from "@/entrypoints/utils/claimHistory.ts";
import {removePendingRedemption} from "@/entrypoints/utils/pendingRedemptions.ts";
import {codelessText, periodLabel} from "@/entrypoints/utils/popupText.ts";
import {formatLocale, MessageKey, t} from "@/entrypoints/utils/i18n.ts";
import Icon from "@/entrypoints/components/Icon.tsx";

const PERIOD_LABELS: Record<HistoryPeriod, MessageKey> = {
    daily: "claimsPeriodDaily",
    weekly: "claimsPeriodWeekly",
    monthly: "claimsPeriodMonthly",
    yearly: "claimsPeriodYearly",
};

// The Free Games tab's order.
const STORE_ORDER: Platforms[] = [Platforms.Epic, Platforms.PrimeGaming, Platforms.Steam, Platforms.GOG, Platforms.IndieGala];

function ClaimsHistory() {
    // Read-only and live: only the background writes the history.
    const history = useStorageValue<ClaimHistoryEntry[]>(CLAIM_HISTORY_KEY) ?? [];
    const [period, setPeriod] = useStorage<HistoryPeriod>("claimsPeriod", "weekly");
    // 0 is the current period, -1 the one before; never ahead of now.
    const [offset, setOffset] = useState(0);
    const range = periodRange(period, new Date(), offset);
    const entries = entriesInPeriod(history, range);
    const counts = countClaims(entries);
    const had = entries.filter((entry) => entry.status !== "notClaimed");
    const missed = entries.filter((entry) => entry.status === "notClaimed");

    function choosePeriod(next: HistoryPeriod) {
        setPeriod(next);
        setOffset(0);
    }

    return (
        <div className="tab-content">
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
            <dl className="claims-stats">
                <div><dt>{t("claimsClaimed")}</dt><dd>{counts.claimed}</dd></div>
                <div><dt>{t("claimsNotClaimed")}</dt><dd>{counts.notClaimed}</dd></div>
                <div><dt>{t("claimsCodesToRedeem")}</dt><dd>{counts.codesToRedeem}</dd></div>
            </dl>
            {entries.length === 0 && <p className="empty-state">{t("claimsEmpty")}</p>}
            {had.length > 0 && <ClaimList heading={t("claimsClaimed")} entries={had}/>}
            {missed.length > 0 && <ClaimList heading={t("claimsNotClaimed")} entries={missed}/>}
        </div>
    );
}

function ClaimList({heading, entries}: { heading: string; entries: ClaimHistoryEntry[] }) {
    const stores = STORE_ORDER.filter((platform) => entries.some((entry) => entry.platform === platform));
    return (
        <section className="claims-section">
            <h2 className="section-heading">{heading}</h2>
            {stores.map((platform) => (
                <div className="claims-store" key={platform}>
                    <h3 className="claims-store-name">{platform}</h3>
                    {entries.filter((entry) => entry.platform === platform).map((entry) => (
                        <ClaimRow entry={entry} key={`${entry.platform}|${entry.gameId}`}/>
                    ))}
                </div>
            ))}
        </section>
    );
}

const CODE_STATUS_TEXT: Partial<Record<ClaimHistoryEntry["status"], MessageKey>> = {
    codePending: "claimsCodePending",
    codeRedeemed: "claimsCodeRedeemed",
};

// "Dec 8 · Code to redeem · Steam's region lock", the parts that apply.
function metaLine(entry: ClaimHistoryEntry): string {
    const date = new Date(entry.updatedAt).toLocaleDateString(formatLocale(), {month: "short", day: "numeric"});
    const codeStatus = CODE_STATUS_TEXT[entry.status];
    return [date, codeStatus && t(codeStatus), entry.reason && t(entry.reason)].filter(Boolean).join(" · ");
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

function ClaimRow({entry}: { entry: ClaimHistoryEntry }) {
    const {copiedCode, copy} = useCopyCode();
    const isCode = entry.status in CODE_STATUS_TEXT;
    const link = entry.status === "codePending" ? redeemLink(entry) : null;
    const codeless = codelessText(entry.redeemPlatform);

    return (
        <div className="claim-row">
            <p className="claim-title">
                <a href={entry.url} target="_blank" rel="noopener noreferrer">{entry.title}</a>
            </p>
            <p className="game-meta">{metaLine(entry)}</p>
            {isCode && entry.code && <code className="pending-redemption-code">{entry.code}</code>}
            {entry.status === "codePending" && !entry.code && <p className="hint">{codeless.hint}</p>}
            {link && entry.code && !link.isPrefilled && <p className="hint">{t("claimsRedeemCopiesCode")}</p>}
            {entry.status === "codePending" && (
                <div className="pending-redemption-actions claim-actions">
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
            )}
        </div>
    );
}

export default ClaimsHistory;
