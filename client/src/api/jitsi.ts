// Jitsi's call screen from 8x8 (JaaS, D203). 8x8 serves a script that puts
// `JitsiMeetExternalAPI` on `window`; that builds the call's iframe. Docs:
// developer.8x8.com/jaas/docs/iframe-api-integration. It is loaded when a
// call opens, and not before: it is another company's code. Once loaded,
// it stays until the page is loaded again.

/** Where JaaS calls live; the script and the iframe both come from it. */
export const JITSI_DOMAIN = '8x8.vc';

/** Our changes to Jitsi's own settings (jitsi-meet's `config.js`). */
export const CALL_CONFIG = {
  prejoinConfig: { enabled: false }, // no second "Join meeting" page
  hideConferenceSubject: true, // the title would be the room's name
  disableInviteFunctions: true, // nobody else can be let in
  readOnlyName: true, // Customer or Support, from the token (D208)
  deeplinking: { disabled: true }, // a phone stays in the browser
  toolbarButtons: [
    'microphone', 'camera', 'toggle-camera', 'desktop', 'chat', 'tileview', 'settings', 'hangup',
  ],
};

/** The parts of Jitsi's object this app uses. */
export interface JitsiCall {
  /** The user pressed hang up, and Jitsi has finished. */
  addListener(event: 'readyToClose', fn: () => void): unknown;
  /** Somebody else is in the call, or was there first. */
  addListener(event: 'participantJoined', fn: (who: { displayName: string }) => void): unknown;
  /** Leaves the call; `readyToClose` says when that is done. */
  executeCommand(name: 'hangup'): void;
  /** Only removes the iframe. 8x8 is not told, and shows the others this
   * person's tile for about a minute more (measured, WB-233). */
  dispose(): void;
}
type Options = {
  roomName: string; // "<app id>/<room>"
  jwt: string;
  parentNode: HTMLElement;
  width: string;
  height: string;
  configOverwrite: typeof CALL_CONFIG;
};
export type Jitsi = new (domain: string, options: Options) => JitsiCall;

declare global {
  interface Window {
    JitsiMeetExternalAPI?: Jitsi;
  }
}

const LOAD_LIMIT_MS = 20_000; // then a slow script counts as failed

// One script tag, however many calls this page opens.
let loading: Promise<Jitsi> | null = null;

/** Loads 8x8's script once. A failed load is forgotten, so the next call
 * tries again. */
export function loadJitsi(appId: string): Promise<Jitsi> {
  loading ??= new Promise<Jitsi>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      loading = null;
      reject(new Error("8x8's script did not load"));
    };
    const timer = setTimeout(fail, LOAD_LIMIT_MS);
    script.src = `https://${JITSI_DOMAIN}/${appId}/external_api.js`;
    script.onerror = fail;
    script.onload = () => {
      if (!window.JitsiMeetExternalAPI) return fail(); // not the script we know
      clearTimeout(timer);
      resolve(window.JitsiMeetExternalAPI);
    };
    document.head.append(script);
  });
  return loading;
}
