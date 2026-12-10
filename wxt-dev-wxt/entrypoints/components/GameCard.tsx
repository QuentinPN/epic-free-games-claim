import {ReactNode} from "react";
import {FALLBACK_GAME_IMAGE, FreeGame} from "@/entrypoints/types/freeGame.ts";
import {Platforms} from "@/entrypoints/enums/platforms.ts";
import {PLATFORM_SHORT_NAMES} from "@/entrypoints/components/PlatformFilter.tsx";
import {gameMetaLine} from "@/entrypoints/utils/popupText.ts";
import {t} from "@/entrypoints/utils/i18n.ts";

interface GameCardFrameProps {
    // The whole card links there (a Free Games card); without it the card
    // is a plain block, so it can hold buttons (a Claims card).
    href?: string;
    className?: string;
    // None: a tile with the store's name, the cover's size.
    imageUrl?: string;
    platform: Platforms;
    title: ReactNode;
    meta: ReactNode;
    // A coloured line under the meta line.
    status?: ReactNode;
    description?: string;
    // Under the description: a code and its actions.
    children?: ReactNode;
}

// The look the Free Games and Claims tabs share: cover left, then title,
// meta line, status, two lines of description.
export function GameCardFrame({href, className, imageUrl, platform, title, meta, status, description, children}: GameCardFrameProps) {
    const classes = ["game-card", className].filter(Boolean).join(" ");
    const content = (
        <>
            {imageUrl
                ? <img className={imageUrl === FALLBACK_GAME_IMAGE ? "is-fallback" : undefined} src={imageUrl} alt="" loading="lazy"/>
                : <span className="game-cover-placeholder" aria-hidden="true">{PLATFORM_SHORT_NAMES[platform]}</span>}
            <div className="game-body">
                <p className="game-title">{title}</p>
                <p className="game-meta">{meta}</p>
                {status}
                {description && <p className="game-description">{description}</p>}
                {children}
            </div>
        </>
    );
    return href
        ? <a className={classes} href={href} target="_blank" rel="noopener noreferrer">{content}</a>
        : <div className={classes}>{content}</div>;
}

// Prime Gaming's mark is Amazon's "collected" (a code may still need
// redeeming); everywhere else it means the game is on the account.
function claimedLabel(game: FreeGame): string {
    return t(game.platform === Platforms.PrimeGaming ? "gameClaimedPrime" : "gameInLibrary");
}

interface GameCardProps {
    game: FreeGame;
}

function GameCard({game}: GameCardProps) {
    return (
        <GameCardFrame href={game.link} className={`${game.future ? "future" : ""}${game.claimed ? " claimed" : ""}`.trim()}
                       imageUrl={game.img || FALLBACK_GAME_IMAGE} platform={game.platform} title={game.title}
                       description={game.description}
                       meta={<>
                           {gameMetaLine(game)}
                           {game.claimed && <> · <span className="game-claimed">{claimedLabel(game)}</span></>}
                       </>}/>
    );
}

export default GameCard;
