// Jitsi's call screen inside our page. To leave, set `leaving` and take this
// off the screen on `onHangUp`. Taking it off without that, or leaving the
// page, leaves the call too, but the others see the old tile for about a
// minute (WB-233).
import { Box, LinearProgress } from '@mui/material';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Call } from '../api/calls';
import { CALL_CONFIG, JITSI_DOMAIN, type JitsiCall, loadJitsi } from '../api/jitsi';

const HANG_UP_LIMIT_MS = 3000; // then a stuck call screen goes anyway

export function CallFrame(props: {
  call: Call;
  leaving?: boolean; // our own button was pressed: hang up, then `onHangUp`
  onHangUp: () => void; // the call was left, by Jitsi's button or `leaving`
  onFail: () => void; // 8x8's script did not load
  onJoined?: (name: string) => void; // somebody else is in the call
}) {
  const { call, leaving = false } = props;
  const box = useRef<HTMLDivElement>(null); // the element Jitsi fills
  const screen = useRef<JitsiCall | null>(null); // the open call screen
  const [loading, setLoading] = useState(true); // 8x8's script
  // `useEffectEvent` = always the newest props, without a new call each
  // time the parent renders.
  const hangUp = useEffectEvent(props.onHangUp);
  const fail = useEffectEvent(props.onFail);
  const joined = useEffectEvent((name: string) => props.onJoined?.(name));

  useEffect(() => {
    let live = true; // false once this call left the screen
    let jitsi: JitsiCall | undefined;
    loadJitsi(call.appId)
      .then((Jitsi) => {
        if (!live || !box.current) return;
        jitsi = new Jitsi(JITSI_DOMAIN, {
          roomName: `${call.appId}/${call.room}`,
          jwt: call.token,
          parentNode: box.current,
          width: '100%',
          height: '100%',
          configOverwrite: CALL_CONFIG,
        });
        screen.current = jitsi;
        jitsi.addListener('readyToClose', () => {
          if (live) hangUp();
        });
        jitsi.addListener('participantJoined', ({ displayName }) => {
          if (live) joined(displayName);
        });
        setLoading(false);
      })
      .catch(() => {
        if (live) fail();
      });
    return () => {
      live = false;
      screen.current = null;
      jitsi?.dispose();
    };
  }, [call]);

  // While the iframe is still in the page: once React has taken it out, a
  // command reaches nobody.
  useEffect(() => {
    if (!leaving) return;
    if (!screen.current) return hangUp(); // no call was opened yet
    const timer = setTimeout(() => hangUp(), HANG_UP_LIMIT_MS);
    screen.current.executeCommand('hangup'); // `readyToClose` answers it
    return () => clearTimeout(timer);
  }, [leaving]);

  return (
    <>
      {loading && <LinearProgress aria-label="Loading the call screen" />}
      <Box ref={box} sx={{ height: { xs: '70vh', md: 560 } }} />
    </>
  );
}
