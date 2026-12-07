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
import { type Asker, type Chat, type ShownTurn, chatNotice, chatPath } from '../api/chat';
import { ApiError, SessionEnded, api } from '../api/http';
import { ChatForm } from './ChatForm';
import { ChatTurns } from './ChatTurns';
import { ConfirmCard } from './ConfirmCard';
import { ErrorBanner } from './ErrorBanner';
import { useChatSend } from './useChatSend';
import { useChatVotes } from './useChatVotes';
import { useConfirmCard } from './useConfirmCard';

// Above the Y2K pop-ups (1200), which use both bottom corners, so none can
// cover the message box; below MUI's toasts (1400).
const LAYER = 1250;

export function ChatPanel(props: {
  asker: Asker;
  onSessionEnded?: () => void; // logged in only: a visitor has no session
  hidden?: boolean; // hidden by CSS, which does not stop every key press
  onTransferSent?: () => void; // the assistant moved money: pages reload
}) {
  const { asker, onSessionEnded, hidden, onTransferSent } = props;
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<ShownTurn[] | null>(null); // null = not loaded
  const [attempt, setAttempt] = useState(0); // bumped by Retry
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<ApiError | null>(null);

  const toggleButton = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // False once the panel is gone: an old panel's late error must not send
  // the next account to Login. Set in the effect, since Strict Mode runs
  // each effect, its cleanup, then the effect again.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);

  function fail(err: unknown) {
    if (!here.current) return;
    if (err instanceof SessionEnded) onSessionEnded?.();
    // A network failure has no code: show it as the 500 banner.
    else setError(err instanceof ApiError ? err : new ApiError(0, 'INTERNAL_ERROR'));
  }

  const clearError = () => setError(null);
  // A visitor has no thumbs: the route needs a login (D145).
  const votes = useChatVotes({ turns, setTurns, hidden, here, fail, clearError });
  const onSent = () => onTransferSent?.();
  const confirm = useConfirmCard({ setTurns, hidden, here, section, box, fail, clearError, onSent });
  const { sending, send } = useChatSend({
    asker,
    hidden,
    draft,
    setDraft,
    setTurns,
    fail,
    clearError,
    answering: confirm.answering,
    onReply: confirm.afterMessage,
  });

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
            ref={section}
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
                voting={asker === 'visitor' ? undefined : votes}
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
            {confirm.card && (
              <ConfirmCard card={confirm.card} busy={confirm.answering || sending !== null} onAnswer={confirm.answer} />
            )}
            {turns && (
              <ChatForm
                draft={draft}
                onDraft={setDraft}
                busy={sending !== null || confirm.answering}
                onSend={send}
                inputRef={box}
              />
            )}
          </Paper>
        )}
      </Box>
    </>
  );
}
