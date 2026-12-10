import {useStorage} from "@/entrypoints/hooks/useStorage.ts";
import {useCopyCode} from "@/entrypoints/hooks/useCopyCode.ts";
import {
    PENDING_REDEMPTIONS_STORAGE_KEY,
    PendingRedemption,
    pendingRedemptionKey,
    removePendingRedemption,
} from "@/entrypoints/utils/pendingRedemptions.ts";
import Icon from "@/entrypoints/components/Icon.tsx";
import {t} from "@/entrypoints/utils/i18n.ts";
import {codelessText, pendingReasonText} from "@/entrypoints/utils/popupText.ts";

// Fallback for GOG/Microsoft codes the redeem content scripts couldn't
// auto-submit (not signed in, a captcha, already used, ...) — see
// recordRedeemFallback in pendingRedemptions.ts. Renders nothing when empty,
// so this is invisible on the common path where auto-redeem just works.
function PendingRedemptions() {
    const [pending, setPending] = useStorage<PendingRedemption[]>(PENDING_REDEMPTIONS_STORAGE_KEY, []);
    const {copiedCode, copy} = useCopyCode();

    if (pending.length === 0) return null;

    function handleDismiss(key: string) {
        const dismissed = pending.find((entry) => pendingRedemptionKey(entry) === key);
        if (dismissed?.code) void removePendingRedemption(dismissed.code);
        else setPending(pending.filter((entry) => pendingRedemptionKey(entry) !== key));
    }

    return (
        <div className="pending-redemptions">
            <p className="pending-redemptions-title">{t("pendingTitle")}</p>
            {pending.map((entry) => {
                const key = pendingRedemptionKey(entry);
                const codeless = codelessText(entry.platform);
                const reason = pendingReasonText(entry);
                return (
                    <div className="pending-redemption" key={key}>
                        <div className="pending-redemption-info">
                            <p className="pending-redemption-title">
                                <span className="pending-redemption-name">{entry.title}</span>
                                <span className="pending-redemption-platform"> {t("pendingStore", entry.platform)}</span>
                            </p>
                            {entry.code
                                ? <code className="pending-redemption-code">{entry.code}</code>
                                : <p className="hint">{codeless.hint}</p>}
                            {reason && <p className="hint">{reason}</p>}
                        </div>
                        <div className="pending-redemption-actions">
                            {entry.code && (
                                <button type="button" onClick={() => copy(entry.code)}>
                                    {copiedCode === entry.code ? t("pendingCopied") : t("pendingCopy")}
                                </button>
                            )}
                            <a href={entry.redeemUrl} target="_blank" rel="noopener noreferrer">
                                {entry.code ? t(entry.platform === "Steam" ? "pendingActivate" : "pendingTryAgain") : codeless.link}
                            </a>
                            <button type="button" onClick={() => handleDismiss(key)} aria-label={t("pendingDismiss")}>
                                <Icon name="close"/>
                            </button>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

export default PendingRedemptions;
