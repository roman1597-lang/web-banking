// Jitsi's call screen inside our page. Leaving the page, or taking this
// off the screen, leaves the call.
import { Box, LinearProgress } from '@mui/material';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Call } from '../api/calls';
import { CALL_CONFIG, JITSI_DOMAIN, type JitsiCall, loadJitsi } from '../api/jitsi';

export function CallFrame(props: {
  call: Call;
  onHangUp: () => void; // the user pressed Jitsi's hang up
  onFail: () => void; // 8x8's script did not load
  onJoined?: (name: string) => void; // somebody else is in the call
}) {
  const { call } = props;
  const box = useRef<HTMLDivElement>(null); // the element Jitsi fills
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
      jitsi?.dispose();
    };
  }, [call]);

  return (
    <>
      {loading && <LinearProgress aria-label="Loading the call screen" />}
      <Box ref={box} sx={{ height: { xs: '70vh', md: 560 } }} />
    </>
  );
}
