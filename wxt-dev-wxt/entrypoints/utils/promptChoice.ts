import {shouldShowReviewPrompt, type ReviewEnv} from "@/entrypoints/utils/reviewPrompt.ts";
import {shouldShowWhatsNew} from "@/entrypoints/utils/whatsNew.ts";

export type PromptChoice = 'whatsNew' | 'review' | null;

export interface PromptState {
    claimedCount: number;
    reviewAnswer: unknown;
    whatsNewSeen: unknown;
    env: ReviewEnv;
}

/**
 * Which card, if any, the popup shows. One answer, so no two cards can ever
 * show together. A release's "What's new" comes first: it is shown once, and
 * the review ask waits for the next popup.
 */
export function choosePrompt({claimedCount, reviewAnswer, whatsNewSeen, env}: PromptState): PromptChoice {
    if (shouldShowWhatsNew(whatsNewSeen)) return 'whatsNew';
    if (shouldShowReviewPrompt(claimedCount, reviewAnswer, env)) return 'review';
    return null;
}
