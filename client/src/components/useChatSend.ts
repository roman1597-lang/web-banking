// Sending a message from the chat panel (D18, D142): the question shows at
// once, the answer joins it when it comes, and a failed message goes back
// in the box.
import { type Dispatch, type SetStateAction, useState } from 'react';
import { type Asker, type ChatAnswer, MAX_MESSAGE, type ShownTurn, chatPath, messageLength } from '../api/chat';
import { api } from '../api/http';

/** What sending needs from the panel. */
interface Panel {
  asker: Asker;
  hidden?: boolean;
  draft: string;
  setDraft: (draft: string) => void;
  setTurns: Dispatch<SetStateAction<ShownTurn[] | null>>;
  fail: (err: unknown) => void;
  clearError: () => void;
  answering: boolean; // a card's answer is out (useConfirmCard)
  onReply: (reply: ChatAnswer) => void; // after the pair is shown
}

/** The question being answered (null = none), and how to send the draft. */
export function useChatSend(panel: Panel) {
  const [sending, setSending] = useState<ShownTurn | null>(null);

  async function send() {
    const { asker, hidden, draft, setDraft, setTurns, fail, clearError, answering, onReply } = panel;
    const message = draft.trim(); // as the server does, before it counts
    const length = messageLength(message);
    // As the panel hides, Chrome can leave the focus in its box for a
    // moment, and Enter there would still get here.
    if (hidden || length === 0 || length > MAX_MESSAGE || sending || answering) return;
    // Its key here only; GET gives the saved question its real id.
    const question: ShownTurn = { id: crypto.randomUUID(), role: 'user', content: message };
    setSending(question);
    setDraft('');
    clearError();
    try {
      // Only the new message: the server holds the chat (D142).
      const reply = await api<ChatAnswer>(chatPath(asker), { method: 'POST', json: { message } });
      const { id, kind, answer, votable, transfer } = reply;
      setTurns((prev) => [
        ...(prev ?? []),
        question,
        { id, role: 'assistant', content: answer, kind, votable, ...(transfer && { transfer }) },
      ]);
      onReply(reply);
    } catch (err) {
      setDraft(message); // back in the box, to send again
      fail(err);
    }
    setSending(null);
  }

  return { sending, send: () => void send() };
}
