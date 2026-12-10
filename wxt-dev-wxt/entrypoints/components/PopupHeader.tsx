import {useStorageValue} from "@/entrypoints/hooks/useStorage.ts";
import {claimedCountLabel} from "@/entrypoints/utils/popupText.ts";
import {t} from "@/entrypoints/utils/i18n.ts";

interface PopupHeaderProps {
    // False until the popup's first storage read is back: the count stays
    // blank until then, rather than opening on "0 games claimed".
    isReady: boolean;
}

function PopupHeader({isReady}: PopupHeaderProps) {
    // Read-only and live: claim tabs count up while the popup is open. Unset
    // until the first claim.
    const counter = useStorageValue<number>("counter") ?? 0;
    // Shared with background.ts: also true during an alarm-triggered run.
    const isClaiming = useStorageValue<boolean>("isClaiming") === true;

    return (
        <header className="app-header">
            <img className="app-logo" src="/icon/48.png" alt=""/>
            <div className="app-title">
                <h1>Free Games Collector</h1>
                <p>
                    {isReady && claimedCountLabel(counter)}
                    {isClaiming && <span className="app-claiming"> · {t("headerClaimingStatus")}</span>}
                </p>
            </div>
        </header>
    );
}

export default PopupHeader;
