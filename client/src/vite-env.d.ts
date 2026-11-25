// Types for the client's VITE_* settings. Vite bakes them into the bundle
// at build time: anyone can read them, so they never hold a secret.
interface ImportMetaEnv {
  /** D7: the API's origin, such as https://api.example.com (no trailing
   * slash). Set in Render; unset in development, where Vite's proxy
   * serves /api. */
  readonly VITE_API_BASE_URL?: string;
}
