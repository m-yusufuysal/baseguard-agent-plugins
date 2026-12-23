/**
 * BaseGuard shared client core (used by the AgentKit, ElizaOS and Virtuals GAME plugins).
 *
 * Payment priority for every paid call:
 *   (a) prepaid API key            -> X-API-Key (or RapidAPI key)
 *   (b) automatic x402 payment     -> @x402/fetch v2 (PAYMENT-SIGNATURE), falling back to
 *                                     x402 v1 (X-PAYMENT) when the server only speaks v1,
 *                                     when an EVM private key / signer / paying fetch is configured
 *   (c) keyless free trial         -> X-BaseGuard-Free-Trial: 1, ONLY on the 5 starter endpoints
 *   (d) otherwise                  -> BaseGuardPaymentRequiredError with price + https://baseguard.xyz/credits
 *
 * The core never asks the server to make a paid endpoint free: the free-trial header is only
 * ever sent to the starter endpoints that BaseGuard itself offers as a keyless trial.
 */

export const DEFAULT_BASE_URL = "https://baseguard.xyz";
export const CREDITS_URL = "https://baseguard.xyz/credits";
export const DEFAULT_RAPIDAPI_HOST = "baseguard-crypto-trading-security-ai.p.rapidapi.com";

/** The only endpoints BaseGuard offers as a keyless free trial (10 requests/day). */
export const STARTER_ENDPOINTS = [
  "live-token-price",
  "token-risk-audit",
  "solana-token-audit",
  "url-phishing-check",
  "quick-vet",
] as const;

export type FetchLike = (input: any, init?: any) => Promise<Response>;

export interface BaseGuardClientOptions {
  baseUrl?: string;
  /** Prepaid BaseGuard API key (bg_live_...), sent as X-API-Key. */
  apiKey?: string;
  /** RapidAPI key, sent as x-rapidapi-key. */
  rapidApiKey?: string;
  rapidApiHost?: string;
  /** 0x EVM private key of the agent wallet that pays x402 USDC. */
  privateKey?: string;
  /** Optional pre-built viem LocalAccount (or ClientEvmSigner) that pays x402. */
  evmSigner?: unknown;
  /** Optional pre-built paying fetch (e.g. wrapFetchWithPayment(...) or an AgentKit x402 fetch). */
  paymentFetch?: FetchLike;
  /** Transport fetch (defaults to global fetch). If it is already x402-wrapped it pays transparently on the first request. */
  fetchImpl?: FetchLike;
  /** Allow the keyless free trial on the 5 starter endpoints (default true). */
  allowFreeTrial?: boolean;
  /** Optional 0x wallet that accrues 10% referral credits. */
  referrerWallet?: string;
  /** Preferred x402 settlement network: "base" (default), "polygon", "arbitrum", "ethereum", ... */
  preferredNetwork?: string;
  /** Safety cap for a single automatic x402 payment in USD (default 0.25). */
  maxPaymentUsd?: number;
  timeoutMs?: number;
  /** Environment lookup used for defaults (defaults to process.env). */
  env?: Record<string, string | undefined>;
}

export interface CallOptions {
  /** Extra headers for this call. */
  headers?: Record<string, string>;
  /** Skip payment for this call (used internally). */
  idempotencyKey?: string;
}

export class BaseGuardApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  readonly endpoint: string;
  constructor(endpoint: string, status: number, message: string, body: unknown) {
    super(message);
    this.name = "BaseGuardApiError";
    this.status = status;
    this.body = body;
    this.endpoint = endpoint;
  }
}

export class BaseGuardPaymentRequiredError extends BaseGuardApiError {
  readonly priceUsd: string | null;
  readonly creditsUrl = CREDITS_URL;
  readonly paymentAttempted: boolean;
  readonly paymentError: string | null;
  constructor(endpoint: string, priceUsd: string | null, paymentAttempted: boolean, paymentError: string | null, body: unknown) {
    const price = priceUsd ? ` ${priceUsd}` : "";
    const lines = [
      `BaseGuard ${endpoint} requires payment (HTTP 402${price ? "," + price + " per call" : ""}).`,
      paymentAttempted
        ? `Automatic x402 payment was attempted but did not succeed${paymentError ? ": " + paymentError : "."}`
        : "No prepaid API key or paying agent wallet is configured.",
      "Options: set BASEGUARD_API_KEY (prepaid credits from " + CREDITS_URL + ", from $1), or set BASEGUARD_PRIVATE_KEY / EVM_PRIVATE_KEY to an agent wallet holding USDC so the plugin pays per call via x402.",
    ];
    if (STARTER_ENDPOINTS.includes(normalizeEndpoint(endpoint) as any)) {
      lines.push('This is a starter endpoint: the keyless trial (header "X-BaseGuard-Free-Trial: 1", 10 requests/day) is also available.');
    }
    super(endpoint, 402, lines.join(" "), body);
    this.name = "BaseGuardPaymentRequiredError";
    this.priceUsd = priceUsd;
    this.paymentAttempted = paymentAttempted;
    this.paymentError = paymentError;
  }
}

export function normalizeEndpoint(endpoint: string): string {
  return String(endpoint || "")
    .trim()
    .replace(/^https?:\/\/[^/]+/i, "")
    .replace(/^\/+/, "")
    .replace(/^api\/v1\//, "")
    .replace(/[?#].*$/, "");
}

export function isStarterEndpoint(endpoint: string): boolean {
  return (STARTER_ENDPOINTS as readonly string[]).includes(normalizeEndpoint(endpoint));
}

const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const EVM_KEY = /^(0x)?[a-fA-F0-9]{64}$/;

const NETWORK_PREFERENCE: Record<string, string[]> = {
  base: ["eip155:8453", "base"],
  "base-sepolia": ["eip155:84532", "base-sepolia"],
  ethereum: ["eip155:1"],
  polygon: ["eip155:137", "polygon"],
  arbitrum: ["eip155:42161"],
  optimism: ["eip155:10"],
  avalanche: ["eip155:43114", "avalanche"],
  bsc: ["eip155:56"],
  monad: ["eip155:143"],
  world: ["eip155:480"],
  solana: ["solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp", "solana"],
};

function envOf(opts: BaseGuardClientOptions): Record<string, string | undefined> {
  if (opts.env) return opts.env;
  return typeof process !== "undefined" && process.env ? (process.env as Record<string, string | undefined>) : {};
}

function clean(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

async function readBody(res: Response): Promise<any> {
  // Tolerate minimal fetch mocks that only implement json().
  if (typeof (res as any).text !== "function" && typeof (res as any).json === "function") {
    try {
      return await (res as any).json();
    } catch {
      return null;
    }
  }
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function priceFrom402(body: any): string | null {
  const p = body?.howToCall?.priceUsd;
  if (typeof p === "string" && p) return p.startsWith("$") ? p : "$" + p;
  const a = Array.isArray(body?.accepts) ? body.accepts[0] : null;
  const raw = a?.maxAmountRequired ?? a?.amount;
  if (raw && /^\d+$/.test(String(raw))) {
    const decimals = String(a?.network) === "eip155:56" ? 18 : 6;
    const usd = Number(raw) / 10 ** decimals;
    if (Number.isFinite(usd)) return "$" + usd.toFixed(usd < 0.01 ? 3 : 3).replace(/0+$/, "").replace(/\.$/, "");
  }
  return null;
}

function errorText(endpoint: string, status: number, body: any): string {
  const detail = body && typeof body === "object" ? body.error || body.message || JSON.stringify(body).slice(0, 200) : String(body ?? "").slice(0, 200);
  return `BaseGuard ${endpoint} HTTP ${status}${detail ? ": " + detail : ""}`;
}

export class BaseGuardClient {
  readonly baseUrl: string;
  readonly options: BaseGuardClientOptions;
  private payingFetchPromise: Promise<FetchLike | null> | null = null;

  constructor(options: BaseGuardClientOptions = {}) {
    this.options = options;
    const env = envOf(options);
    this.baseUrl = (clean(options.baseUrl) || clean(env.BASEGUARD_BASE_URL) || clean(env.BASEGUARD_API_URL) || DEFAULT_BASE_URL).replace(/\/+$/, "");
  }

  private get env() {
    return envOf(this.options);
  }

  get apiKey(): string {
    return clean(this.options.apiKey) || clean(this.env.BASEGUARD_API_KEY) || clean(this.env.BASEGUARD_KEY);
  }

  get rapidApiKey(): string {
    return clean(this.options.rapidApiKey) || clean(this.env.RAPIDAPI_KEY);
  }

  get privateKey(): string {
    const k = clean(this.options.privateKey) || clean(this.env.BASEGUARD_PRIVATE_KEY) || clean(this.env.EVM_PRIVATE_KEY) || clean(this.env.BUYER_PRIVATE_KEY);
    return k;
  }

  get referrerWallet(): string {
    return clean(this.options.referrerWallet) || clean(this.env.BASEGUARD_REFERRER_WALLET);
  }

  /** True when some automatic x402 payment method is configured. */
  get canPayX402(): boolean {
    return Boolean(this.options.paymentFetch || this.options.evmSigner || EVM_KEY.test(this.privateKey));
  }

  private get transport(): FetchLike {
    return this.options.fetchImpl || (globalThis.fetch as FetchLike);
  }

  private url(endpoint: string): string {
    const ep = normalizeEndpoint(endpoint);
    if (this.rapidApiKey) {
      const host = clean(this.options.rapidApiHost) || clean(this.env.RAPIDAPI_HOST) || DEFAULT_RAPIDAPI_HOST;
      return `https://${host}/api/v1/${ep}`;
    }
    return `${this.baseUrl}/api/v1/${ep}`;
  }

  private headers(extra?: Record<string, string>, call?: CallOptions): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json", ...(extra || {}), ...(call?.headers || {}) };
    if (this.rapidApiKey) {
      h["x-rapidapi-key"] = this.rapidApiKey;
      h["x-rapidapi-host"] = clean(this.options.rapidApiHost) || clean(this.env.RAPIDAPI_HOST) || DEFAULT_RAPIDAPI_HOST;
    } else if (this.apiKey) {
      h["X-API-Key"] = this.apiKey;
    }
    if (call?.idempotencyKey) h["Idempotency-Key"] = call.idempotencyKey;
    return h;
  }

  private withReferrer(payload: Record<string, unknown> | undefined): Record<string, unknown> {
    const body: Record<string, unknown> = { ...(payload || {}) };
    const ref = this.referrerWallet;
    if (ref && !body.referrerWallet && EVM_ADDRESS.test(ref)) body.referrerWallet = ref;
    return body;
  }

  private init(method: string, headers: Record<string, string>, body?: unknown): RequestInit {
    const timeout = this.options.timeoutMs ?? 30_000;
    const init: RequestInit = { method, headers };
    if (method !== "GET" && method !== "HEAD") init.body = JSON.stringify(body ?? {});
    if (typeof AbortSignal !== "undefined" && typeof (AbortSignal as any).timeout === "function") {
      init.signal = (AbortSignal as any).timeout(timeout);
    }
    return init;
  }

  /** Build (once) the paying fetch that signs x402 payments. Returns null when no wallet is configured. */
  private getPayingFetch(): Promise<FetchLike | null> {
    if (!this.payingFetchPromise) this.payingFetchPromise = this.buildPayingFetch();
    return this.payingFetchPromise;
  }

  private async buildPayingFetch(): Promise<FetchLike | null> {
    if (this.options.paymentFetch) return this.options.paymentFetch;
    let signer: any = this.options.evmSigner;
    if (!signer) {
      const pk = this.privateKey;
      if (EVM_KEY.test(pk)) {
        const { privateKeyToAccount } = await import("viem/accounts");
        signer = privateKeyToAccount((pk.startsWith("0x") ? pk : "0x" + pk) as `0x${string}`);
      }
    }
    if (!signer) {
      // No wallet configured. (An x402-wrapped fetchImpl pays transparently on the first request.)
      return null;
    }
    const { wrapFetchWithPayment, x402Client } = await import("@x402/fetch");
    const { ExactEvmScheme } = await import("@x402/evm");
    const scheme = new ExactEvmScheme(signer as any);
    const client = new x402Client();
    client.register("eip155:*" as any, scheme as any);
    const preferred = NETWORK_PREFERENCE[(this.options.preferredNetwork || this.env.BASEGUARD_PAYMENT_NETWORK || "base").toLowerCase()] || NETWORK_PREFERENCE.base;
    client.registerPolicy((_version: number, reqs: any[]) => {
      const idx = (r: any) => {
        const i = preferred.indexOf(String(r.network));
        return i === -1 ? preferred.length + (String(r.network).startsWith("eip155:") ? 0 : 1) : i;
      };
      return [...reqs].sort((a, b) => idx(a) - idx(b));
    });
    const maxUsd = this.options.maxPaymentUsd ?? 0.25;
    client.registerPolicy((_version: number, reqs: any[]) =>
      reqs.filter((r: any) => {
        const raw = r.amount ?? r.maxAmountRequired;
        if (raw == null || !/^\d+$/.test(String(raw))) return true;
        const decimals = String(r.network) === "eip155:56" ? 18 : 6;
        return Number(raw) / 10 ** decimals <= maxUsd + 1e-12;
      }),
    );
    const transport = this.transport as typeof fetch;
    return wrapFetchWithPayment(transport, client) as FetchLike;
  }

  /** v1 fallback: pay with the legacy X-PAYMENT header using x402-fetch, filtering CAIP-only accepts the v1 parser rejects. */
  private async payV1(url: string, method: string, headers: Record<string, string>, body: unknown, firstResponse: Response, firstBody: any): Promise<Response | null> {
    const pk = this.privateKey;
    if (!EVM_KEY.test(pk) && !this.options.evmSigner) return null;
    let mod: any;
    try {
      mod = await import("x402-fetch");
    } catch {
      return null;
    }
    let signer: any;
    if (EVM_KEY.test(pk)) signer = await mod.createSigner("base", pk.startsWith("0x") ? pk : "0x" + pk);
    else signer = this.options.evmSigner;
    let served = false;
    const transport = this.transport;
    const replaying: FetchLike = async (input, init) => {
      if (!served) {
        served = true;
        const v1Body = firstBody && typeof firstBody === "object" ? { ...firstBody } : {};
        if (Array.isArray(v1Body.accepts)) {
          const legacy = v1Body.accepts.filter((a: any) => typeof a?.network === "string" && !a.network.includes(":"));
          if (legacy.length) v1Body.accepts = legacy;
        }
        v1Body.x402Version = 1;
        return new Response(JSON.stringify(v1Body), { status: 402, headers: { "content-type": "application/json" } });
      }
      return transport(input, init);
    };
    void firstResponse;
    const paying = mod.wrapFetchWithPayment(replaying, signer);
    return paying(url, this.init(method, headers, body));
  }

  /**
   * Call a BaseGuard endpoint (POST by default) and return the parsed JSON.
   * Applies the payment priority order described at the top of this file.
   */
  async call<T = any>(endpoint: string, payload: Record<string, unknown> = {}, call: CallOptions & { method?: "GET" | "POST" } = {}): Promise<T> {
    const ep = normalizeEndpoint(endpoint);
    const method = call.method || "POST";
    const url = this.url(ep);
    const body = method === "GET" ? undefined : this.withReferrer(payload);
    const headers = this.headers(undefined, call);

    // (a) prepaid key / RapidAPI key, or plain unpaid probe
    let res = await this.transport(url, this.init(method, headers, body));
    if (res.ok) return (await readBody(res)) as T;
    let resBody = await readBody(res);
    if (res.status !== 402) throw new BaseGuardApiError(ep, res.status, errorText(ep, res.status, resBody), resBody);

    // (b) automatic x402 payment
    let paymentAttempted = false;
    let paymentError: string | null = null;
    const paying = await this.getPayingFetch();
    if (paying) {
      paymentAttempted = true;
      try {
        const paid = await paying(url, this.init(method, headers, body));
        if (paid.ok) return (await readBody(paid)) as T;
        const paidBody = await readBody(paid);
        if (paid.status !== 402) throw new BaseGuardApiError(ep, paid.status, errorText(ep, paid.status, paidBody), paidBody);
        // Still 402: try the v1 X-PAYMENT fallback if the paying fetch was not caller-supplied.
        if (!this.options.paymentFetch) {
          const v1 = await this.payV1(url, method, headers, body, paid, paidBody ?? resBody);
          if (v1) {
            if (v1.ok) return (await readBody(v1)) as T;
            const v1Body = await readBody(v1);
            if (v1.status !== 402) throw new BaseGuardApiError(ep, v1.status, errorText(ep, v1.status, v1Body), v1Body);
          }
        }
        paymentError = "server still returned HTTP 402 after payment";
        resBody = paidBody ?? resBody;
      } catch (err: any) {
        if (err instanceof BaseGuardApiError) throw err;
        paymentError = err?.message ? String(err.message).slice(0, 200) : String(err);
        if (!this.options.paymentFetch) {
          try {
            const v1 = await this.payV1(url, method, headers, body, res, resBody);
            if (v1) {
              if (v1.ok) return (await readBody(v1)) as T;
              const v1Body = await readBody(v1);
              if (v1.status !== 402) throw new BaseGuardApiError(ep, v1.status, errorText(ep, v1.status, v1Body), v1Body);
            }
          } catch (err2: any) {
            if (err2 instanceof BaseGuardApiError) throw err2;
            paymentError = err2?.message ? String(err2.message).slice(0, 200) : paymentError;
          }
        }
      }
    }

    // (c) keyless free trial, starter endpoints only
    const trialAllowed = this.options.allowFreeTrial !== false && isStarterEndpoint(ep);
    if (trialAllowed) {
      const trial = await this.transport(url, this.init(method, { ...headers, "X-BaseGuard-Free-Trial": "1" }, body));
      if (trial.ok) return (await readBody(trial)) as T;
      const trialBody = await readBody(trial);
      if (trial.status !== 402 && trial.status !== 429) throw new BaseGuardApiError(ep, trial.status, errorText(ep, trial.status, trialBody), trialBody);
    }

    // (d) clear guidance
    throw new BaseGuardPaymentRequiredError(ep, priceFrom402(resBody), paymentAttempted, paymentError, resBody);
  }
}

export function createBaseGuardClient(options: BaseGuardClientOptions = {}): BaseGuardClient {
  return new BaseGuardClient(options);
}
