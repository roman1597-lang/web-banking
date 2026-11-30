// The chat's message box and its Send button. Enter sends; Shift+Enter
// starts a new line.
import { Box, Button, TextField } from '@mui/material';
import type { KeyboardEvent, SubmitEvent } from 'react';
import { MAX_MESSAGE } from '../api/chat';

export function ChatForm(props: {
  draft: string;
  onDraft: (text: string) => void;
  busy: boolean; // an answer is on its way
  onSend: () => void; // ignores a blank message, and one sent while busy
}) {
  function onSubmit(event: SubmitEvent) {
    event.preventDefault(); // the page stays
    props.onSend();
  }

  function onKeyDown(event: KeyboardEvent) {
    // `isComposing` = Enter only accepts a word in an input method.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault(); // no new line
    props.onSend();
  }

  return (
    <Box component="form" onSubmit={onSubmit} sx={{ display: 'flex', gap: 1, alignItems: 'flex-end' }}>
      <TextField
        label="Your message"
        size="small"
        multiline
        maxRows={4}
        fullWidth
        autoFocus
        value={props.draft}
        onChange={(e) => props.onDraft(e.target.value)}
        onKeyDown={onKeyDown}
        // Read-only, not disabled, while busy: a disabled box loses focus.
        slotProps={{ htmlInput: { maxLength: MAX_MESSAGE, readOnly: props.busy, dir: 'auto' } }}
      />
      <Button type="submit" variant="contained" disabled={props.busy || props.draft.trim() === ''}>
        Send
      </Button>
    </Box>
  );
}
