// The buttons under the assistant's transfer question (phase 9; D173).
// The sentence itself is the answer above, built by the server's code.
import { Box, Button, Typography } from '@mui/material';
import type { ShownCard } from '../api/chat';
import { formatShekels } from '../api/money';

export function ConfirmCard(props: {
  card: ShownCard;
  busy: boolean; // an answer or a message is out
  onAnswer: (confirm: boolean) => void;
}) {
  const { card, busy, onAnswer } = props;
  const by = new Date(card.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return (
    <Box
      role="group"
      aria-label="Confirm the transfer"
      sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1, mb: 1 }}
    >
      <Typography variant="body2">
        {formatShekels(card.amountAgorot)} to {card.toEmail}
      </Typography>
      <Typography variant="caption" component="p">
        Nothing moves until you confirm. Answer by {by}.
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, mt: 0.5 }}>
        <Button variant="contained" size="small" disabled={busy} onClick={() => onAnswer(true)}>
          Confirm transfer
        </Button>
        <Button size="small" disabled={busy} onClick={() => onAnswer(false)}>
          Cancel transfer
        </Button>
      </Box>
    </Box>
  );
}
