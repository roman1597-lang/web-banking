// Jitsi's call screen from 8x8 (JaaS, D203). 8x8 serves a script that puts
// `JitsiMeetExternalAPI` on `window`; that builds the call's iframe. Docs:
// developer.8x8.com/jaas/docs/iframe-api-integration. It is loaded when a
// call opens, never on other pages: it is another company's code.

/** Where JaaS calls live; the script and the iframe both come from it. */
export const JITSI_DOMAIN = '8x8.vc';

/** The parts of Jitsi's object this app uses. */
export interface JitsiCall {
  /** `readyToClose` = the user pressed hang up, and Jitsi has finished.
   * `participantJoined` = somebody else is in the call. */
  addListener(event: 'readyToClose' | 'participantJoined', fn: () => void): unknown;
  dispose(): void; // removes the iframe, which leaves the call
}
type Options = {
  roomName: string; // "<app id>/<room>"
  jwt: string;
  parentNode: HTMLElement;
  width: string;
  height: string;
};
export type Jitsi = new (domain: string, options: Options) => JitsiCall;

declare global {
  interface Window {
    JitsiMeetExternalAPI?: Jitsi;
  }
}

// One script tag, however many calls this page opens.
let loading: Promise<Jitsi> | null = null;

/** Loads 8x8's script once. A failed load is forgotten, so the next call
 * tries again. */
export function loadJitsi(appId: string): Promise<Jitsi> {
  loading ??= new Promise<Jitsi>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      script.remove();
      loading = null;
      reject(new Error("8x8's script did not load"));
    };
    script.src = `https://${JITSI_DOMAIN}/${appId}/external_api.js`;
    script.onerror = fail;
    script.onload = () => {
      if (window.JitsiMeetExternalAPI) resolve(window.JitsiMeetExternalAPI);
      else fail(); // loaded, but not the script we know
    };
    document.head.append(script);
  });
  return loading;
}
