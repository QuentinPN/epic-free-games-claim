import './App.css';
import {useEffect} from "react";
import {setBadgeText} from "@/entrypoints/utils/badge.ts";
import {useStorage} from "@/entrypoints/hooks/useStorage.ts";
import GamesList from "@/entrypoints/components/GamesList.tsx";
import {ActiveTabs} from "@/entrypoints/enums/activeTabs.ts";
import Settings from "@/entrypoints/components/Settings.tsx";
import Footer from "@/entrypoints/components/Footer.tsx";
import PopupHeader from "@/entrypoints/components/PopupHeader.tsx";
import ReviewPrompt from "@/entrypoints/components/ReviewPrompt.tsx";
import SponsorMilestonePrompt from "@/entrypoints/components/SponsorMilestonePrompt.tsx";
import FirstClaimNote from "@/entrypoints/components/FirstClaimNote.tsx";
import WhatsNewCard from "@/entrypoints/components/WhatsNewCard.tsx";
import {usePromptChoice} from "@/entrypoints/hooks/usePromptChoice.ts";
import Connections from "@/entrypoints/components/Connections.tsx";
import ClaimsHistory from "@/entrypoints/components/ClaimsHistory.tsx";
import {MessageKey, t} from "@/entrypoints/utils/i18n.ts";
import {requestLoginRecheck} from "@/entrypoints/utils/loginState.ts";

const TABS: { tab: ActiveTabs; label: MessageKey }[] = [
    {tab: ActiveTabs.MAIN, label: "settingsTab"},
    {tab: ActiveTabs.FREE_GAMES, label: "freeGamesTab"},
    {tab: ActiveTabs.CONNECTIONS, label: "connectionsTab"},
    {tab: ActiveTabs.CLAIMS, label: "claimsTab"},
];

function App() {
    const [activeTab, setActiveTab] = useStorage<ActiveTabs>("activeTab", ActiveTabs.MAIN);
    const {choice, claimedCount, answered} = usePromptChoice();

    // In an effect, not the render body: a throw here used to take the whole
    // popup down with it, and clearing the badge is a side effect either way.
    useEffect(() => {
        void setBadgeText("");
    }, []);

    // Picks up sign-ins GOG, IndieGala and Prime Gaming can't report from their own pages.
    useEffect(requestLoginRecheck, []);

    return (
        <div className="App">
            {/* choice is undefined until storage is read. One card at a time: no
                Donate button while a card shows or before the choice is known.
                Above the tabs, so a card shows on whichever tab opens. */}
            <PopupHeader isReady={choice !== undefined} showSponsor={choice === null}/>
            <FirstClaimNote/>
            {choice === 'whatsNew' && <WhatsNewCard onAnswered={answered}/>}
            {choice === 'review' && <ReviewPrompt claimedCount={claimedCount} onAnswered={answered}/>}
            {choice === 'sponsor' && <SponsorMilestonePrompt claimedCount={claimedCount} onAnswered={answered}/>}
            <nav className="tabs" aria-label={t("tabsLabel")}>
                {TABS.map(({tab, label}) => (
                    <button type="button" key={tab} onClick={() => setActiveTab(tab)}
                            className={activeTab === tab ? 'active' : ''}
                            aria-current={activeTab === tab ? 'page' : undefined}>{t(label)}
                    </button>
                ))}
            </nav>
            {activeTab === ActiveTabs.MAIN && <Settings/>}
            {activeTab === ActiveTabs.FREE_GAMES && <GamesList/>}
            {activeTab === ActiveTabs.CONNECTIONS && <Connections/>}
            {activeTab === ActiveTabs.CLAIMS && <ClaimsHistory/>}
            <Footer/>
        </div>
    );
}

export default App;
