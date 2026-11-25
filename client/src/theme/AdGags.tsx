// D111 (WB-79, his ask 2026-11-23): the ads that act out their joke, drawn
// from the rules in gags.ts. Every control is a real <button> with its own
// name, and only a press changes anything: no timer, and the piggy's dodge
// stops under prefers-reduced-motion, as before.
import { Box } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import { useState, type ReactNode } from 'react';
import {
  CLOSE_ASKS, TOOLBARS_MAX, TRANSFER_TENTHS,
  dealText, modemText, piggyText, queueText, toolbarText, transferText, type Gag,
} from './gags';
import { MOVE_SECONDS } from './motion';
import { CALM } from './Y2kParts';

const dodge = keyframes`50% { transform: translateX(120px); }`; // the piggy runs
const PIGGY = {
  position: 'absolute', left: 8, top: 14, width: 28, height: 28, p: 0, border: 0, borderRadius: '50%', bgcolor: '#ff99cc',
  fontSize: 10, animation: `${dodge} ${MOVE_SECONDS.piggy}s ease-in-out infinite`, ...CALM,
};

/** `onPlay` tells the banner an ad is in play, so it stops rotating. */
type GagProps = { dark?: boolean; onPlay?: () => void };

/** A Windows 98 push button; `label` names it when its text is short.
 * The scam pop-up's bait uses it too (ScamAd.tsx). */
export function Press(props: { label?: string; onClick: () => void; children: ReactNode; sx?: object }) {
  const look = { font: 'inherit', fontSize: 11, px: 1, color: '#000000', bgcolor: '#c0c0c0', border: '2px outset #dfdfdf', cursor: 'pointer' };
  return (
    <Box component="button" type="button" aria-label={props.label} onClick={props.onClick} sx={{ ...look, ...props.sx }}>
      {props.children}
    </Box>
  );
}

/** The line a press changes; role="status" has a screen reader say it. */
function Line(props: { dark?: boolean; children: ReactNode }) {
  const sx = { fontSize: 11, textAlign: 'center', color: props.dark ? '#000000' : '#ffffff', my: props.dark ? 0.5 : 0 };
  return <Box role="status" sx={sx}>{props.children}</Box>;
}

function usePresses(onPlay?: () => void) {
  const [n, setN] = useState(0);
  const press = () => {
    setN((c) => c + 1);
    onPlay?.();
  };
  return [n, press] as const;
}

function PiggyGag(props: GagProps) {
  const [punches, punch] = usePresses(props.onPlay);
  return (
    <>
      <Line>{piggyText(punches)}</Line>
      <Press label="Punch the piggy" onClick={punch} sx={PIGGY}>
        (oo)
      </Press>
    </>
  );
}

function TransferGag(props: GagProps) {
  const [fees, pay] = usePresses(props.onPlay);
  const done = (100 * Math.min(fees, TRANSFER_TENTHS)) / TRANSFER_TENTHS;
  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box aria-hidden sx={{ width: 80, height: 10, border: '2px inset #808080', bgcolor: '#c0c0c0' }}>
          <Box sx={{ width: `${done}%`, height: '100%', bgcolor: '#000080' }} />
        </Box>
        <Line>{transferText(fees)}</Line>
      </Box>
      <Press onClick={pay}>Make it instant</Press>
    </>
  );
}

/** A browser window: each install stacks one more toolbar over the page. */
function ToolbarGag(props: GagProps) {
  const [installed, install] = usePresses(props.onPlay);
  const bars = Math.min(installed, TOOLBARS_MAX);
  return (
    <>
      <Box aria-hidden sx={{ width: 96, height: 60, border: '2px inset #808080', bgcolor: '#ffffff' }}>
        {Array.from({ length: bars }, (_, i) => (
          <Box key={i} sx={{ height: 12, bgcolor: i % 2 ? '#808080' : '#000080' }} />
        ))}
      </Box>
      <Line dark={props.dark}>{toolbarText(installed)}</Line>
      <Press label="Install a toolbar" onClick={install}>
        INSTALL!!!
      </Press>
    </>
  );
}

/** A gag that is a line and a button: each press shows the next line. */
const lineGag = (text: (n: number) => string, button: string, label?: string) =>
  function LineGag(props: GagProps) {
    const [n, press] = usePresses(props.onPlay);
    return (
      <>
        <Line dark={props.dark}>{text(n)}</Line>
        <Press label={label} onClick={press}>
          {button}
        </Press>
      </>
    );
  };

/** The gags an ad's body acts out; 'confirm' lives on the [X] instead. */
export const GAGS: Record<Exclude<Gag, 'confirm'>, (props: GagProps) => ReactNode> = {
  piggy: PiggyGag,
  transfer: TransferGag,
  queue: lineGag(queueText, 'Press 1 for a human'),
  coat: lineGag(dealText, 'SHOW ME MORE', 'Show me more deals'),
  modem: lineGag(modemText, 'BOOST!!!', 'Boost my modem'),
  toolbar: ToolbarGag,
};

/** When `on`, the [X] asks CLOSE_ASKS in turn and "No" keeps the ad: the
 * guilt-trip "No" is a real dark pattern (confirmshaming). */
export function useConfirmClose(on: boolean, close: () => void) {
  const [asked, setAsked] = useState(0);
  const onX = () => {
    if (on && asked < CLOSE_ASKS.length) return setAsked(asked + 1);
    setAsked(0); // the next Confirm ad asks from the start again
    close();
  };
  const panel = asked > 0 && (
    <Box sx={{ p: 2, textAlign: 'center' }}>
      <Line dark>{CLOSE_ASKS[asked - 1]}</Line>
      <Box sx={{ display: 'flex', justifyContent: 'center', gap: 1, mt: 1 }}>
        <Press onClick={onX}>Yes, close it</Press>
        <Press onClick={() => setAsked(0)}>No, I love ads</Press>
      </Box>
    </Box>
  );
  return { onX, panel };
}
