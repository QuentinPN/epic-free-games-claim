import {useCallback, useEffect, useState} from "react";
import {getStorageItem} from "@/entrypoints/hooks/useStorage.ts";
import {shouldShowWhatsNew, WHATS_NEW_SEEN_KEY} from "@/entrypoints/utils/whatsNew.ts";

export interface WhatsNewVisibility {
    // undefined until storage has been read, so the card doesn't flash in and out.
    visible: boolean | undefined;
    // Hides the card after it was dismissed, without re-reading storage.
    dismissed: () => void;
}

/** Decides once at popup load whether the "What's new" card shows. */
export function useWhatsNewVisible(): WhatsNewVisibility {
    const [visible, setVisible] = useState<boolean | undefined>(undefined);

    useEffect(() => {
        getStorageItem(WHATS_NEW_SEEN_KEY)
            .then((seen) => setVisible(shouldShowWhatsNew(seen)))
            .catch(() => setVisible(false));
    }, []);

    const dismissed = useCallback(() => setVisible(false), []);
    return {visible, dismissed};
}
