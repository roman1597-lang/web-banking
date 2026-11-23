// D111: an ad slot that never gives up. It shows ad number `turn`. Its [X]
// hides it, and it comes back after AD_SECONDS.comeback with the next ad;
// a slot that rotates also moves on every AD_SECONDS.rotate while shown,
// until `hold()`: an ad in play stays until its [X] (WB-79).
// `onClosed` tells the page each close, so the pop-up can count them.
import { useEffect, useState } from 'react';
import { AD_SECONDS } from './motion';

export function useRecurringAd(rotates: boolean, onClosed: () => void) {
  const [turn, setTurn] = useState(0);
  const [open, setOpen] = useState(true);
  const [held, setHeld] = useState(false);

  // One timer at a time: the comeback while closed, the rotation while
  // open. The cleanup clears it when the state flips or the page leaves,
  // so no timer fires into an unmounted slot.
  useEffect(() => {
    if (!open) {
      const id = setTimeout(() => {
        setTurn((t) => t + 1);
        setOpen(true);
      }, AD_SECONDS.comeback * 1000);
      return () => clearTimeout(id);
    }
    if (!rotates || held) return undefined;
    const id = setInterval(() => setTurn((t) => t + 1), AD_SECONDS.rotate * 1000);
    return () => clearInterval(id);
  }, [open, rotates, held]);

  const close = () => {
    setOpen(false);
    setHeld(false);
    onClosed();
  };
  return { turn, open, close, hold: () => setHeld(true) };
}
