// The chat's message box and its Send button. Enter sends; Shift+Enter
// starts a new line.
import { Box, Button, TextField } from '@mui/material';
import type { KeyboardEvent, Ref, SubmitEvent } from 'react';
import { MAX_MESSAGE, messageLength } from '../api/chat';

export function ChatForm(props: {
  draft: string;
  onDraft: (text: string) => void;
  busy: boolean; // an answer is on its way
  onSend: () => void; // ignores one that is blank, too long, or sent while busy
  inputRef?: Ref<HTMLTextAreaElement>; // to give the box focus
}) {
  const length = messageLength(props.draft);
  const tooLong = length > MAX_MESSAGE;
  const blocked = props.busy || length === 0 || tooLong;

  function onSubmit(event: SubmitEvent) {
    event.preventDefault(); // the page stays
    props.onSend();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey) return;
    // Enter that only accepts a word in an input method. Some browsers mark
    // it with the key code 229 instead of `isComposing`.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault(); // no new line
    props.onSend();
  }

  return (
    <Box component="form" onSubmit={onSubmit} sx={{ display: 'flex', gap: 1, alignItems: 'flex-end' }}>
      <TextField
        label="Your message"
        inputRef={props.inputRef}
        size="small"
        multiline
        maxRows={4}
        fullWidth
        // Never `autoFocus`: this box appears when the chat has loaded, and
        // would take over a password being typed elsewhere on the page.
        value={props.draft}
        onChange={(e) => props.onDraft(e.target.value)}
        onKeyDown={onKeyDown}
        // Read-only, not disabled, while busy: a disabled box loses focus.
        // No maxLength: it counts an emoji as 2, and cuts a long paste
        // without a word.
        slotProps={{ htmlInput: { readOnly: props.busy, dir: 'auto' } }}
        error={tooLong}
        helperText={tooLong ? 'Use up to 1,000 characters.' : undefined}
      />
      {/* Looks disabled but is not: `disabled` would drop the focus of a
          keyboard user who has just pressed it. */}
      <Button type="submit" variant="contained" aria-disabled={blocked} sx={{ opacity: blocked ? 0.5 : 1 }}>
        Send
      </Button>
    </Box>
  );
}
