import {useStorageValue} from "@/entrypoints/hooks/useStorage.ts";
import {FreeGame} from "@/entrypoints/types/freeGame.ts";

// One stable empty list, so a list not stored yet doesn't change every render.
const NONE: FreeGame[] = [];

// The stored game lists, read-only and live: the background writes them (the
// install listing may still be running while the popup opens), and
// useStorage would write what it read back over a newer list.
export function useGameLists() {
    return {
        epic: useStorageValue<FreeGame[]>("epicGames") ?? NONE,
        primeGaming: useStorageValue<FreeGame[]>("primeGamingGames") ?? NONE,
        steam: useStorageValue<FreeGame[]>("steamGames") ?? NONE,
        gog: useStorageValue<FreeGame[]>("gogGames") ?? NONE,
        indieGala: useStorageValue<FreeGame[]>("indieGalaGames") ?? NONE,
        future: useStorageValue<FreeGame[]>("futureGames") ?? NONE,
    };
}
