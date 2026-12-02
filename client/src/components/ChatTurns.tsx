// The chat's messages, oldest first. Each one is plain text: React escapes
// it, so a model's answer can never become HTML.
import { Box, IconButton, Typography } from '@mui/material';
import { useEffect, useRef } from 'react';
import { KIND_NOTE, type ShownTurn, type VoteValue } from '../api/chat';

/** Called with an answer's id and a vote; absent = no thumbs (a visitor). */
type OnVote = (answerId: string, vote: VoteValue) => void;

// Each thumb: its vote, its name for a screen reader, and what it shows.
const THUMBS = [
  ['up', 'Helpful', '👍'],
  ['down', 'Not helpful', '👎'],
] as const;

function Message(props: { turn: ShownTurn; onVote?: OnVote }) {
  const { id, role, content, kind, vote } = props.turn;
  const { onVote } = props;
  const mine = role === 'user';
  const note = kind && KIND_NOTE[kind];
  return (
    <Box
      sx={{
        alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', px: 1.5, py: 1, borderRadius: 2,
        bgcolor: mine ? '#e0e7ff' : '#f1f5f9',
      }}
    >
      {/* In words too: colour and side alone say nothing to a screen reader. */}
      <Typography variant="caption" component="p">
        {mine ? 'You' : 'Bot'}
      </Typography>
      {/* Keeps line breaks, and breaks a long word; `dir="auto"` = Hebrew
          runs right to left. */}
      <Typography variant="body2" dir="auto" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {content}
      </Typography>
      {note && (
        <Typography variant="caption" component="p">
          {note}
        </Typography>
      )}
      {/* Answers only (D145). `aria-pressed` says which one is the vote. */}
      {onVote && !mine && (
        <Box>
          {THUMBS.map(([value, label, icon]) => (
            <IconButton
              key={value}
              size="small"
              aria-label={label}
              aria-pressed={vote === value}
              onClick={() => onVote(id, value)}
              sx={{ opacity: vote === value ? 1 : 0.5 }}
            >
              {icon}
            </IconButton>
          ))}
        </Box>
      )}
    </Box>
  );
}

export function ChatTurns(props: {
  turns: ShownTurn[];
  sending: ShownTurn | null; // a question still being answered
  onVote?: OnVote;
}) {
  const { turns, sending, onVote } = props;
  // One list, so an answered question keeps its key and place: drawn anew, a
  // screen reader could read it twice.
  const shown = sending ? [...turns, sending] : turns;
  const list = useRef<HTMLDivElement>(null);
  // Show the newest message after each change.
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [turns, sending]);
  return (
    // `role="log"` = a screen reader reads each new message aloud.
    // `tabIndex={0}` = a keyboard can focus the list, to scroll it.
    <Box
      ref={list}
      role="log"
      aria-label="Messages"
      tabIndex={0}
      sx={{ flexGrow: 1, minHeight: 120, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 1, mb: 1 }}
    >
      {shown.length === 0 && (
        <Typography variant="body2">No messages yet. Ask how the bank works.</Typography>
      )}
      {shown.map((turn) => (
        <Message key={turn.id} turn={turn} onVote={onVote} />
      ))}
      {sending && <Typography variant="body2">The bot is answering…</Typography>}
    </Box>
  );
}
