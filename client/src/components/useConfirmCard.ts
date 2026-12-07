// The assistant's transfer card in the chat panel (phase 9; D173, D177):
// the card the last answer proposed, and the user's yes or no to it.
// Only the card's id and the answer go to the server; what is paid is the
// card the server saved.
import { type Dispatch, type RefObject, type SetStateAction, useState } from 'react';
import type { ChatAnswer, ConfirmationAnswer, ShownCard, ShownTurn } from '../api/chat';
import { ApiError, api } from '../api/http';

/** What an answer needs from the panel. */
interface Panel {
  setTurns: Dispatch<SetStateAction<ShownTurn[] | null>>;
  hidden?: boolean;
  here: RefObject<boolean>; // false once the panel is gone
  fail: (err: unknown) => void;
  clearError: () => void;
  onSent: () => void; // money moved: the pages reload their numbers
}

/** The waiting card (null = none), and how to answer it. */
export function useConfirmCard(panel: Panel) {
  const [card, setCard] = useState<ShownCard | null>(null);
  const [answering, setAnswering] = useState(false);

  async function answer(confirm: boolean) {
    const { setTurns, hidden, here, fail, clearError, onSent } = panel;
    if (hidden || !card || answering) return;
    setAnswering(true);
    clearError();
    try {
      const reply = await api<ConfirmationAnswer>('/chat/confirmations', {
        method: 'POST',
        json: { confirmationId: card.confirmationId, confirm },
      });
      if (!here.current) return;
      // The server saves the same pair (`GET /chat` after a reload).
      const question = confirm ? 'Yes, send it.' : 'No, cancel it.';
      const { id, kind, answer: content, votable, transfer } = reply;
      setTurns((prev) => [
        ...(prev ?? []),
        { id: crypto.randomUUID(), role: 'user', content: question },
        { id, role: 'assistant', content, kind, votable, transfer },
      ]);
      setCard(reply.confirmation ?? null); // a new card, when Claude proposed one
      if (transfer.status === 'sent') onSent();
    } catch (err) {
      // 404: the card no longer waits. Any other error: it still waits.
      if (err instanceof ApiError && err.status === 404) setCard(null);
      fail(err);
    }
    if (here.current) setAnswering(false);
  }

  /** A message went through: it settled any waiting card (D177), and may
   * have proposed a new one. A failed message left the card waiting, so
   * this never runs for one. */
  function afterMessage(reply: ChatAnswer) {
    setCard(reply.confirmation ?? null);
    if (reply.transfer?.status === 'sent') panel.onSent(); // the card's earlier yes had paid
  }

  return { card, answering, answer: (confirm: boolean) => void answer(confirm), afterMessage };
}
