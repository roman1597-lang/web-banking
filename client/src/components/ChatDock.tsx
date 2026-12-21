// One chat panel per tab, above the pages (App.tsx), so a page change keeps
// an open chat, its draft and an answer on its way. Each page says whose
// chat it is, or that it doesn't know yet: then the panel is hidden, so
// nobody reads or sends anything in the wrong chat (D140). A different
// asker gets a new panel, with nothing of the last one's in it.
import { Box } from '@mui/material';
import { createContext, useCallback, useContext, useLayoutEffect, useState } from 'react';
import { Outlet, useNavigate } from 'react-router';
import type { Asker } from '../api/chat';
import { useNotices } from '../auth/Notices';
import { ChatPanel } from './ChatPanel';

interface Who {
  asker: Asker;
  email: string; // '' for a visitor
}

// Outside ChatDock (a page test renders pages alone): do nothing.
const ChatContext = createContext<(who: Who | null) => void>(() => {});

/** Says whose chat the panel shows; `null` = not known yet: hide it. */
export function useChatAsker(asker: Asker | null, email = ''): void {
  const show = useContext(ChatContext);
  // `useLayoutEffect` runs before the browser draws, so after Log out the
  // account's chat is not seen on Login, not even for one frame.
  useLayoutEffect(() => {
    show(asker && { asker, email });
  }, [show, asker, email]);
}

const HideContext = createContext<(on: boolean) => void>(() => {});

/** Hides the panel while `on`: its button would cover a video call's. The
 * chat stays as it was, and comes back when `on` ends or the page leaves. */
export function useChatHidden(on: boolean): void {
  const hide = useContext(HideContext);
  useLayoutEffect(() => {
    hide(on);
    return () => hide(false);
  }, [hide, on]);
}

export function ChatDock() {
  // The last known asker stays while a page doesn't know it, so the same
  // account finds its draft again.
  const [who, setWho] = useState<Who | null>(null); // null = no panel yet
  const [known, setKnown] = useState(false);
  const [covered, setCovered] = useState(false); // a call is on the screen
  const visible = known && !covered;
  const navigate = useNavigate();
  const notices = useNotices();
  const show = useCallback((next: Who | null) => {
    setKnown(next !== null);
    if (next) setWho(next);
  }, []);

  // As Transfer does when its refresh fails; a demo gets its own text.
  function onSessionEnded() {
    notices.offline(); // D131: no session, so no socket
    const notice = who?.asker === 'demo' ? 'demoEnded' : 'sessionEnded';
    navigate('/login', { replace: true, state: { notice } });
  }

  return (
    <ChatContext value={show}>
      <HideContext value={setCovered}>
        <Outlet />
      </HideContext>
      {who && (
        // `visibility: hidden` = not seen or clicked, and not focused, except
        // for a moment as it hides; `hidden` stops a send then too. Unlike
        // `display: none`, it keeps how far the messages scrolled.
        <Box sx={{ visibility: visible ? 'visible' : 'hidden' }}>
          {/* A new key makes React start a new panel with empty state. */}
          <ChatPanel
            key={`${who.asker} ${who.email}`}
            asker={who.asker}
            hidden={!visible}
            onSessionEnded={onSessionEnded}
            onTransferSent={() => notices.reload()}
          />
        </Box>
      )}
    </ChatContext>
  );
}
