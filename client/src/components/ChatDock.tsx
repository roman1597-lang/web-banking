// One chat panel per tab, above the pages (App.tsx), so a page change keeps
// an open chat, its draft and an answer on its way. Each page says whose
// chat it is; a different asker gets a new panel, with nothing of the last
// one's in it.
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
const ChatContext = createContext<(who: Who) => void>(() => {});

/** Says whose chat the panel shows; `null` = not known yet, no change. */
export function useChatAsker(asker: Asker | null, email = ''): void {
  const show = useContext(ChatContext);
  // `useLayoutEffect` runs before the browser draws, so after Log out the
  // account's chat is not seen on Login, not even for one frame.
  useLayoutEffect(() => {
    if (asker) show({ asker, email });
  }, [show, asker, email]);
}

export function ChatDock() {
  const [who, setWho] = useState<Who | null>(null); // null = no panel yet
  const navigate = useNavigate();
  const notices = useNotices();
  const show = useCallback((next: Who) => setWho(next), []);

  // As Transfer does when its refresh fails; a demo gets its own text.
  function onSessionEnded() {
    notices.offline(); // D131: no session, so no socket
    const notice = who?.asker === 'demo' ? 'demoEnded' : 'sessionEnded';
    navigate('/login', { replace: true, state: { notice } });
  }

  return (
    <ChatContext value={show}>
      <Outlet />
      {who && (
        // A new key makes React start a new panel with empty state.
        <ChatPanel
          key={`${who.asker} ${who.email}`}
          asker={who.asker}
          onSessionEnded={onSessionEnded}
        />
      )}
    </ChatContext>
  );
}
