import {useStorageValue} from "@/entrypoints/hooks/useStorage.ts";
import {t} from "@/entrypoints/utils/i18n.ts";
import {firstClaimLabel} from "@/entrypoints/utils/popupText.ts";
import {FIRST_CLAIM_AT_KEY, isActive} from "@/entrypoints/utils/scheduling.ts";

// One line while a fresh install waits for its first claim: when it runs, so
// the user can sign in to the stores first. Not dismissable: it goes by
// itself once any run has reached a store (the background clears firstClaimAt).
function FirstClaimNote() {
    // Live: the run can start, or auto-claim be switched, while the popup is open.
    const isClaiming = useStorageValue<boolean>("isClaiming") === true;
    const active = isActive(useStorageValue<boolean>("active"));
    const firstClaimAt = useStorageValue<string>(FIRST_CLAIM_AT_KEY);

    const when = firstClaimLabel(firstClaimAt, new Date());
    if (when === null) return null;

    return <p className="first-claim-note">
        {isClaiming ? t("welcomeFirstClaimRunning") : active ? when : t("welcomeAutoClaimOff")}
    </p>;
}

export default FirstClaimNote;
