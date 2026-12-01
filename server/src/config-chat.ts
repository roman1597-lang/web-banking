// The chatbot's settings (D143). Unlike the rest of config.ts, none of them
// stops the start: the bank must run when chat or tracing cannot. A missing
// or malformed value turns its own feature off, and `off` says so in the
// start-up log. Those lines name a setting, never its value: each key here
// is a secret.

/** Langfuse's keys and address (D146). `secretKey` is a secret. */
export interface TracingSettings {
  publicKey: string;
  secretKey: string;
  /** The EU region unless LANGFUSE_BASE_URL names another. */
  baseUrl: string;
}

export interface ChatSettings {
  /** Claude's API key (D139); absent = chat answers 503. */
  chatKey?: string;
  /** Absent = no call is traced. */
  tracing?: TracingSettings;
  /** One line per feature that is off, for the start-up log. */
  off: string[];
}

// Langfuse's EU region; accounts are separate per region.
const LANGFUSE_EU = 'https://cloud.langfuse.com';

/** What is wrong with the Langfuse settings; undefined = nothing. */
function tracingProblem(
  publicKey: string | undefined,
  secretKey: string | undefined,
  baseUrl: string,
): string | undefined {
  // `!x` is true for undefined and for '' (an empty line in server/.env).
  if (!publicKey && !secretKey) {
    return 'LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are not set';
  }
  if (!publicKey) return 'LANGFUSE_PUBLIC_KEY is not set';
  if (!secretKey) return 'LANGFUSE_SECRET_KEY is not set';
  // https only: each trace carries chat text, and each call the key.
  if (!URL.canParse(baseUrl) || new URL(baseUrl).protocol !== 'https:') {
    return 'LANGFUSE_BASE_URL must start with https://';
  }
  return undefined;
}

/** What traces say about where they come from (D153). The Docker image sets
 * NODE_ENV=production; a laptop doesn't. */
export function traceEnvironment(
  env: NodeJS.ProcessEnv,
): 'production' | 'development' {
  return env.NODE_ENV === 'production' ? 'production' : 'development';
}

/** Reads the chat and tracing settings; never throws. */
export function loadChat(env: NodeJS.ProcessEnv): ChatSettings {
  const off: string[] = [];
  // Never ANTHROPIC_API_KEY: other tools, Claude Code included, read that
  // name from a shell and would spend this key.
  const key = env.CHAT_ANTHROPIC_API_KEY;
  // `\S+$` = no spaces or line breaks up to the end, so a key pasted with
  // its line break fails here, not later in a request header.
  const keyOk = key !== undefined && /^sk-ant-\S+$/.test(key);
  if (!key) {
    off.push('Chat is off (503): CHAT_ANTHROPIC_API_KEY is not set');
  } else if (!keyOk) {
    off.push(
      'Chat is off (503): CHAT_ANTHROPIC_API_KEY must start with sk-ant- ' +
        'and hold no spaces or line breaks',
    );
  }
  const { LANGFUSE_PUBLIC_KEY: publicKey, LANGFUSE_SECRET_KEY: secretKey } =
    env;
  // `||`, not `??`: an empty line in server/.env means "not set" too.
  const baseUrl = env.LANGFUSE_BASE_URL || LANGFUSE_EU;
  const problem = tracingProblem(publicKey, secretKey, baseUrl);
  if (problem) off.push(`Tracing is off: ${problem}`);
  return {
    // The spread leaves a key out when its feature is off (see config.ts).
    ...(keyOk ? { chatKey: key } : {}),
    // The two checks repeat tracingProblem's, for the type checker only.
    ...(!problem && publicKey && secretKey
      ? { tracing: { publicKey, secretKey, baseUrl } }
      : {}),
    off,
  };
}
