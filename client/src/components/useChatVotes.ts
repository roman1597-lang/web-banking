// The chat panel's votes (D145, D160), out of ChatPanel.tsx to keep it
// under D99's 150 code lines (phase 8 audit, M3).
import { type Dispatch, type RefObject, type SetStateAction, useState } from 'react';
import type { ShownTurn, VoteValue } from '../api/chat';
import { api } from '../api/http';

/** What a vote needs from the panel. */
interface Panel {
  turns: ShownTurn[] | null;
  setTurns: Dispatch<SetStateAction<ShownTurn[] | null>>;
  hidden?: boolean;
  here: RefObject<boolean>; // false once the panel is gone
  fail: (err: unknown) => void;
  clearError: () => void;
}

/** The answer whose vote is out (its thumbs wait), and how to vote. */
export function useChatVotes(panel: Panel) {
  const [pending, setPending] = useState<string | null>(null);

  /** Sends a vote; the thumb changes once the server has saved it. */
  async function vote(answerId: string, value: VoteValue) {
    const { turns, setTurns, hidden, here, fail, clearError } = panel;
    // One vote out at a time, and the pressed thumb sends nothing (review
    // 2, M2); never from a hidden panel, as in `send` (review 2, L3).
    const same = turns?.find((t) => t.id === answerId)?.vote === value;
    if (hidden || pending || same) return;
    setPending(answerId);
    clearError();
    try {
      await api('/chat/votes', { method: 'POST', json: { answerId, vote: value } });
      if (!here.current) return;
      setTurns((prev) => prev && prev.map((t) => (t.id === answerId ? { ...t, vote: value } : t)));
    } catch (err) {
      fail(err);
    }
    if (here.current) setPending(null);
  }

  return { pending, onVote: (id: string, value: VoteValue) => void vote(id, value) };
}
