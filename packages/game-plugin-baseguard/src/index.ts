/**
 * Official Virtuals GAME plugin for BaseGuard (https://baseguard.xyz) — v1.0.0
 *
 * Returns plain GameFunction-compatible definitions ({ name, description, args, executable, hint })
 * that can be passed straight to `new GameFunction(def)` from @virtuals-protocol/game, or used
 * directly as worker functions. No hard dependency on the GAME SDK.
 *
 * Payment: prepaid BASEGUARD_API_KEY, or automatic x402 from BASEGUARD_PRIVATE_KEY / EVM_PRIVATE_KEY,
 * or the keyless trial on the 5 starter endpoints.
 */
import { BaseGuardClient, BaseGuardClientOptions, BaseGuardApiError } from "./shared/client.js";
import { ACTION_SPECS, PRIMARY_ENDPOINTS, ActionSpec } from "./shared/catalog.js";
import { buildPayload, summarize } from "./shared/helpers.js";

export * from "./shared/client.js";
export { ACTION_SPECS, PRIMARY_ENDPOINTS } from "./shared/catalog.js";

export type GameFunctionStatus = "DONE" | "FAILED" | "REJECTED";

export interface GameFunctionResponseLike {
  status: GameFunctionStatus;
  feedback: string;
}

export interface GameFunctionArgLike {
  name: string;
  description: string;
  type?: string;
  optional?: boolean;
}

export interface BaseGuardGameFunction {
  name: string;
  description: string;
  args: GameFunctionArgLike[];
  hint?: string;
  executable: (args: Record<string, string>, logger?: (msg: string) => void) => Promise<GameFunctionResponseLike>;
}

export interface BaseGuardGameConfig extends BaseGuardClientOptions {}

function toGameType(t: string): string {
  return t === "number" ? "number" : t === "boolean" ? "boolean" : "string";
}

function makeFunction(spec: ActionSpec, client: BaseGuardClient): BaseGuardGameFunction {
  return {
    name: spec.agentkitName,
    description: spec.description,
    hint: `Pays ${spec.priceUsd} per call through BaseGuard (x402 USDC or prepaid key). Response is JSON.`,
    args: spec.fields.map((f) => ({
      name: f.name,
      description: f.description + (f.type === "string[]" ? " Comma-separated." : ""),
      type: toGameType(f.type),
      optional: !f.required,
    })),
    executable: async (args, logger) => {
      try {
        const data = await client.call(spec.endpoint, buildPayload(spec, (args || {}) as Record<string, unknown>));
        logger?.(`BaseGuard ${spec.endpoint} ok`);
        return { status: "DONE", feedback: JSON.stringify({ summary: summarize(spec, data), result: data }) };
      } catch (err: any) {
        logger?.(`BaseGuard ${spec.endpoint} failed: ${err?.message || err}`);
        return {
          status: "FAILED",
          feedback: err instanceof BaseGuardApiError ? err.message : `BaseGuard ${spec.endpoint} error: ${err?.message || String(err)}`,
        };
      }
    },
  };
}

/** The 10 primary BaseGuard GAME functions. */
export function createBaseGuardGameFunctions(config: BaseGuardGameConfig = {}): BaseGuardGameFunction[] {
  const client = new BaseGuardClient(config);
  return ACTION_SPECS.filter((s) => PRIMARY_ENDPOINTS.includes(s.endpoint)).map((s) => makeFunction(s, client));
}

/** Plugin object grouping the functions, convenient for GAME workers. */
export function createBaseGuardGamePlugin(config: BaseGuardGameConfig = {}) {
  const functions = createBaseGuardGameFunctions(config);
  return {
    name: "baseguard",
    description: "BaseGuard pre-trade security and market-risk functions for Virtuals GAME agents.",
    functions,
  };
}

/**
 * Convert definitions into @virtuals-protocol/game GameFunction instances.
 * Pass the GameFunction class, or omit it to import it dynamically.
 */
export async function toGameFunctions(defs: BaseGuardGameFunction[], GameFunctionClass?: new (options: any) => unknown): Promise<unknown[]> {
  const Ctor = GameFunctionClass ?? ((await import("@virtuals-protocol/game" as string)) as any).GameFunction;
  return defs.map((d) => new Ctor(d));
}

export default createBaseGuardGamePlugin;
