// The chat panel (D18, D140-D143): a button in the bottom right corner that
// opens the chat above it. ChatDock draws one above the pages. Closing only
// hides it: the chat and the draft stay. A new asker gets a new panel; a
// full page reload shows the chat the server saved (D142).
//
// Known limit (D148, WB-145): its calls use the browser's current login. If
// another account logs in from another tab, this one uses that account's
// chat until a reload of the page's account succeeds.
import { Box, Button, CircularProgress, Paper, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import {
  type Asker,
  type Chat,
  type ChatAnswer,
  MAX_MESSAGE,
  type ShownTurn,
  type VoteValue,
  chatNotice,
  chatPath,
  messageLength,
} from '../api/chat';
import { ApiError, SessionEnded, api } from '../api/http';
import { ChatForm } from './ChatForm';
import { ChatTurns } from './ChatTurns';
import { ErrorBanner } from './ErrorBanner';

// Above the Y2K pop-ups (1200), which use both bottom corners, so none can
// cover the message box; below MUI's toasts (1400).
const LAYER = 1250;

export function ChatPanel(props: {
  asker: Asker;
  onSessionEnded?: () => void; // logged in only: a visitor has no session
  hidden?: boolean; // hidden by CSS, which does not stop every key press
}) {
  const { asker, onSessionEnded, hidden } = props;
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<ShownTurn[] | null>(null); // null = not loaded
  const [attempt, setAttempt] = useState(0); // bumped by Retry
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState<ShownTurn | null>(null); // the question being answered
  const [error, setError] = useState<ApiError | null>(null);
  const [voting, setVoting] = useState<string | null>(null); // the answer whose vote is out

  const toggleButton = useRef<HTMLButtonElement>(null);
  // False once the panel is gone: an old panel's late error must not send
  // the next account to Login. Set in the effect, since Strict Mode runs
  // each effect, its cleanup, then the effect again.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  function fail(err: unknown) {
    if (!here.current) return;
    if (err instanceof SessionEnded) onSessionEnded?.();
    // A network failure has no code: show it as the 500 banner.
    else setError(err instanceof ApiError ? err : new ApiError(0, 'INTERNAL_ERROR'));
  }

  const loaded = turns !== null;
  // Nothing loads until the panel is first opened.
  useEffect(() => {
    if (!open || loaded) return;
    let live = true; // ignore an answer that arrives after a close or Retry
    api<Chat>(chatPath(asker))
      .then((chat) => live && setTurns(chat.turns))
      .catch((err: unknown) => live && fail(err));
    return () => {
      live = false;
    };
    // `fail` is new on each render but always does the same thing.
  }, [open, loaded, attempt, asker]);

  function retry() {
    // Retry is about to go, so focus moves now. Never once the load is done:
    // the user may be typing elsewhere by then.
    toggleButton.current?.focus();
    setError(null);
    setAttempt((n) => n + 1);
  }

  async function send() {
    const message = draft.trim(); // as the server does, before it counts
    const length = messageLength(message);
    // As the panel hides, Chrome can leave the focus in its box for a
    // moment, and Enter there would still get here.
    if (hidden || length === 0 || length > MAX_MESSAGE || sending) return;
    // Its key here only; GET gives the saved question its real id.
    const question: ShownTurn = { id: crypto.randomUUID(), role: 'user', content: message };
    setSending(question);
    setDraft('');
    setError(null);
    try {
      // Only the new message: the server holds the chat (D142).
      const { id, kind, answer, votable } = await api<ChatAnswer>(chatPath(asker), {
        method: 'POST',
        json: { message },
      });
      setTurns((prev) => [
        ...(prev ?? []),
        question,
        { id, role: 'assistant', content: answer, kind, votable },
      ]);
    } catch (err) {
      setDraft(message); // back in the box, to send again
      fail(err);
    }
    setSending(null);
  }

  /** Sends a vote; the thumb changes once the server has saved it. A visitor
   * has no thumbs: the route needs a login (D145). */
  async function vote(answerId: string, value: VoteValue) {
    // One vote out at a time, and the pressed thumb sends nothing (review
    // 2, M2); never from a hidden panel, as in `send` (review 2, L3).
    const same = turns?.find((t) => t.id === answerId)?.vote === value;
    if (hidden || voting || same) return;
    setVoting(answerId);
    setError(null);
    try {
      await api('/chat/votes', { method: 'POST', json: { answerId, vote: value } });
      if (!here.current) return;
      setTurns((prev) => prev && prev.map((t) => (t.id === answerId ? { ...t, vote: value } : t)));
    } catch (err) {
      fail(err);
    }
    if (here.current) setVoting(null);
  }

  function toggle() {
    // A failed load starts again when the panel is reopened.
    if (!open && !loaded) setError(null);
    setOpen(!open);
  }

  return (
    <>
      {/* Room below the page until 1200 px wide, where the button clears the
          960 px column: without it, it hid the Dashboard's last amounts. */}
      <Box sx={{ height: 80, display: { lg: 'none' } }} />
      {/* Drawn bottom up: the button comes first, so Tab goes from it into
          the panel above. */}
      <Box
        sx={{
          position: 'fixed', right: 16, bottom: 16, zIndex: LAYER,
          display: 'flex', flexDirection: 'column-reverse', alignItems: 'flex-end',
          // This box is as wide as the panel: clicks beside the button must
          // reach the page under it.
          pointerEvents: 'none', '& > *': { pointerEvents: 'auto' },
        }}
      >
        {/* One button for both, so keyboard focus stays on it. */}
        <Button ref={toggleButton} variant="contained" aria-expanded={open} onClick={toggle}>
          {open ? 'Close chat' : 'Chat'}
        </Button>
        {open && (
          <Paper
            component="section"
            aria-label="Chat with the bank's bot"
            elevation={8}
            sx={{
              display: 'flex', flexDirection: 'column', mb: 1, p: 2,
              overflowY: 'auto', // a short screen scrolls the whole panel
              width: 'min(380px, calc(100vw - 32px))', height: 'min(560px, calc(100vh - 88px))',
              // Solid in both themes: the classic card is see-through glass.
              bgcolor: 'common.white', color: 'common.black',
            }}
          >
            <Typography variant="h6" component="h2">
              Ask about the bank
            </Typography>
            <Typography variant="caption" sx={{ mb: 1 }}>
              {chatNotice(asker)}
            </Typography>
            {turns ? (
              <ChatTurns
                turns={turns}
                sending={sending}
                voting={
                  asker === 'visitor' ? undefined : { onVote: (id, value) => void vote(id, value), pending: voting }
                }
              />
            ) : (
              <Box sx={{ flexGrow: 1 }}>
                {!error && <CircularProgress size={24} aria-label="Loading the chat" />}
              </Box>
            )}
            {error && (
              <ErrorBanner
                error={error}
                action={
                  !turns && (
                    <Button color="inherit" size="small" onClick={retry}>
                      Retry
                    </Button>
                  )
                }
              />
            )}
            {turns && (
              <ChatForm draft={draft} onDraft={setDraft} busy={sending !== null} onSend={() => void send()} />
            )}
          </Paper>
        )}
      </Box>
    </>
  );
}
