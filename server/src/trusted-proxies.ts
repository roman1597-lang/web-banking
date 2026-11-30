// Which proxies to believe in X-Forwarded-For on Render (WB-112).
// Express walks the header from the right, starting at the socket's own
// address, and stops at the first address it does not trust: that one is
// `req.ip`, the key of the per-IP limits (D10). Every proxy between
// the caller and the app must be trusted, and nothing the caller controls.
// Measured on the live API, 2026-11-25:
//   straight to the API:  caller, Cloudflare, Render load balancer (10.x)
//   via the static site:  caller, Cloudflare, Cloudflare, Render's
//                         static-site egress (74.220.48.x), Cloudflare, 10.x
// A trusted range also lets its owner write a fake address. Keep the list
// to proxies that only Render or Cloudflare run.
import { BlockList, isIPv6 } from 'node:net';

const RANGES = [
  // Private networks: Render's load balancers (10.x) and a laptop's Docker.
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '127.0.0.0/8',
  'fc00::/7',
  '::1/128',
  // Cloudflare, which Render puts in front of every service: the lists at
  // https://www.cloudflare.com/ips-v4 and /ips-v6 (read 2026-11-25).
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
  // Render's static-site egress, as measured (no published list). If
  // Render moves it, the routes that use it warn: see `warnIfUntrustedProxy`.
  '74.220.48.0/24',
] as const;

// `BlockList` (Node's built-in) answers "is this address in one of these
// subnets?". Built once, at module load.
const trusted = new BlockList();
for (const range of RANGES) {
  const [net, bits] = range.split('/') as [string, string];
  trusted.addSubnet(net, Number(bits), isIPv6(net) ? 'ipv6' : 'ipv4');
}

// Inside Cloudflare's 2a06:98c0::/29, but not a proxy: when any customer's
// Worker calls another customer's site, CF-Connecting-IP is this address
// (developers.cloudflare.com/fundamentals/reference/http-headers, read
// 2026-11-30). If Cloudflare also adds it to X-Forwarded-For (not stated,
// not measured), trusting it would let the address before it, which the
// Worker may write, become the key. Untrusted, all such calls share one
// per-IP key (WB-141).
const anyWorker = new BlockList();
anyWorker.addAddress('2a06:98c0:3600::103', 'ipv6');

/** Express's custom trust rule: `hop` 0 is the socket's peer, Render's own
 * proxy (the only way in), so always trusted; further hops by range, the
 * Workers' address left out. */
export function trustRender(address: string, hop: number): boolean {
  if (hop === 0) return true;
  const family = isIPv6(address) ? 'ipv6' : 'ipv4';
  return trusted.check(address, family) && !anyWorker.check(address, family);
}

/** What `app.set('trust proxy', ...)` gets: a hop count, or the rule. */
export function trustSetting(
  trust: number | 'render',
): number | ((address: string, hop: number) => boolean) {
  return trust === 'render' ? trustRender : trust;
}

/** Warns, with no address in the log, when the per-IP key is not the first
 * forwarded address: a forged prefix, or Render moved its egress and every
 * visitor now shares one key (WB-112). */
export function warnIfUntrustedProxy(
  forwardedFor: string | undefined,
  ip: string | undefined,
): void {
  if (!forwardedFor || !ip) return;
  const first = forwardedFor.split(',')[0]?.trim();
  if (first !== ip) {
    console.warn('proxy-trust: per-IP key is not the first forwarded address');
  }
}
