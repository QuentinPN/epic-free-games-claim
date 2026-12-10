import {useEffect} from "react";
import {useStorageValue} from "@/entrypoints/hooks/useStorage.ts";
import {useOptionalAccess} from "@/entrypoints/hooks/useOptionalAccess.ts";
import {Platforms} from "@/entrypoints/enums/platforms.ts";
import {
    LOGIN_STATE_KEYS,
    LoginState,
    PRIME_MEMBERSHIP_KEY,
    requestLoginRecheck,
    storeLoginUrl,
} from "@/entrypoints/utils/loginState.ts";
import {PRIME_REGIONAL_HOST_KEY} from "@/entrypoints/utils/primeGamingApi.ts";
import {PLATFORM_ACCESS_TOGGLES} from "@/entrypoints/utils/platformToggles.ts";
import {LoginDisplay, loginDisplay} from "@/entrypoints/utils/popupText.ts";
import {MessageKey, t} from "@/entrypoints/utils/i18n.ts";

// The Settings tab's order.
const STORES: Platforms[] = [Platforms.Steam, Platforms.Epic, Platforms.GOG, Platforms.IndieGala, Platforms.PrimeGaming];

const STATE_TEXT: Record<LoginDisplay, MessageKey> = {
    signedIn: "loginLoggedIn",
    accountWarning: "primeNoMembership",
    signedOut: "connectionsSignedOut",
    unchecked: "connectionsUnchecked",
};

// Each supported store's sign-in state as stored by its pages and checks,
// whether its optional site access is granted (Steam and Epic need none), and
// its sign-in page. Only these stores: listing every site the browser is
// signed in to would need the cookies permission on all sites.
function Connections() {
    // Throttled by the background, like the popup's own on opening.
    useEffect(requestLoginRecheck, []);
    const access = useOptionalAccess();
    const lunaRegionalHost = useStorageValue<string>(PRIME_REGIONAL_HOST_KEY);
    const hasPrime = useStorageValue<boolean>(PRIME_MEMBERSHIP_KEY);

    return (
        <div className="tab-content">
            <section className="group" aria-label={t("storesLabel")}>
                {STORES.map((platform) => {
                    const toggle = PLATFORM_ACCESS_TOGGLES[platform];
                    return (
                        <ConnectionRow key={platform} platform={platform}
                                       hasAccess={toggle ? access.isOn(toggle, true) : null}
                                       hasAccountWarning={platform === Platforms.PrimeGaming && hasPrime === false}
                                       loginUrl={storeLoginUrl(platform, lunaRegionalHost)}/>
                    );
                })}
            </section>
            <p className="hint">{t("connectionsNote")}</p>
        </div>
    );
}

interface ConnectionRowProps {
    platform: Platforms;
    // Null: the store needs no optional access.
    hasAccess: boolean | null;
    hasAccountWarning: boolean;
    loginUrl: string;
}

function ConnectionRow({platform, hasAccess, hasAccountWarning, loginUrl}: ConnectionRowProps) {
    // Live and read-only: a store visit can record it while the popup is open.
    const state = useStorageValue<LoginState>(LOGIN_STATE_KEYS[platform]);
    const display = loginDisplay(state, hasAccountWarning);

    return (
        <div className="connection-row">
            <span className="connection-name">{platform}</span>
            <span className={`connection-state ${display}`}>{t(STATE_TEXT[display])}</span>
            {hasAccess !== null && (
                <span className={`connection-access${hasAccess ? "" : " missing"}`}>
                    {t(hasAccess ? "connectionsAccessGranted" : "connectionsAccessMissing")}
                </span>
            )}
            <a className="connection-link" href={loginUrl} target="_blank" rel="noopener noreferrer">
                {t("connectionsSignInPage")}
            </a>
        </div>
    );
}

export default Connections;
