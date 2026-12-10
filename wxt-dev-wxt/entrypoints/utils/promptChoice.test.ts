// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { WHATS_NEW_VERSION } from './whatsNew';
import { choosePrompt, type PromptState } from './promptChoice';

const state = (over: Partial<PromptState> = {}): PromptState => ({
  claimedCount: 25,
  reviewAnswer: null,
  whatsNewSeen: WHATS_NEW_VERSION,
  env: { isFirefox: false, extensionId: 'mndghaafpgiinfecbbbcppppiblmjepk' },
  ...over,
});

describe('choosePrompt', () => {
  it("shows what's new first to a user who updated, ahead of a review that is due", () => {
    expect(choosePrompt(state({ whatsNewSeen: undefined }))).toBe('whatsNew');
  });

  it("shows what's new again when a later release brings new notes", () => {
    expect(choosePrompt(state({ whatsNewSeen: '3.9' }))).toBe('whatsNew');
  });

  it('shows the review card once the notes are seen and the review is unanswered', () => {
    expect(choosePrompt(state())).toBe('review');
  });

  it('shows nothing once the review is answered', () => {
    expect(choosePrompt(state({ reviewAnswer: 'dismissed' }))).toBeNull();
  });
});
