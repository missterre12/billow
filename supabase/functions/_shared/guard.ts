// Guards shared by the edge functions: body size limits, per-user rate limits, safe error responses.

import { createClient } from "npm:@supabase/supabase-js@2";
import { json } from "./llm.ts";

export class HttpError extends Error {
    constructor(public status: number, message: string) { super(message); }
}

/** Calls per user per hour, by kind. Keep these below the AI provider's own quota. */
export const PER_HOUR = { scan: 20, ask: 30, parse: 30, ingest: 120, test: 10 } as const;
const GLOBAL_PER_DAY = Number(Deno.env.get("GLOBAL_DAILY_LIMIT") ?? 1000);

export function adminClient() {
    return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}

/** Reads a JSON body but refuses anything bigger than maxBytes (checked before and after reading). */
export async function readJson(req: Request, maxBytes: number): Promise<any> {
    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > maxBytes) throw new HttpError(413, "payload_too_large");
    const text = await req.text();
    if (text.length > maxBytes) throw new HttpError(413, "payload_too_large");
    try { return JSON.parse(text); } catch { throw new HttpError(400, "invalid_json"); }
}

/** Verifies the caller's JWT and returns the user id. */
export async function getUserId(req: Request): Promise<string> {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) throw new HttpError(401, "unauthorized");
    const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
    const { data, error } = await anon.auth.getUser(token);
    if (error || !data.user) throw new HttpError(401, "unauthorized");
    return data.user.id;
}

/** Records one call and throws 429 when the user (or the whole app today) is over the limit. */
export async function rateLimit(userId: string, kind: keyof typeof PER_HOUR) {
    const { data, error } = await adminClient().rpc("consume_quota", {
        p_user: userId, p_kind: kind, p_per_hour: PER_HOUR[kind], p_global_per_day: GLOBAL_PER_DAY,
    });
    if (error) throw error;
    if (data === "user_limit") throw new HttpError(429, "rate_limited");
    if (data === "global_limit") throw new HttpError(429, "rate_limited_global");
}

/** Known errors keep their short code; anything else is logged and hidden from the client. */
export function errorResponse(e: unknown): Response {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "internal_error" }, 500);
}
