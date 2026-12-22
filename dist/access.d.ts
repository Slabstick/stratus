import type { StratusEnv } from "./env.js";
export type AccessResult = {
    ok: true;
    email?: string;
} | {
    ok: false;
    reason: string;
};
/** "example", "example.cloudflareaccess.com" or "https://example.cloudflareaccess.com/". */
export declare function teamDomain(input: string): string;
/** Verifies an Access token. Never throws: when in doubt, no access. */
export declare function verifyToken(token: string, team: string, audience: string, now?: Date): Promise<AccessResult>;
/**
 * Access to the admin page. Without the variables or without a valid token: no access. The
 * only exception is local development, and only for requests to localhost.
 */
export declare function checkAccess(request: Request, env: StratusEnv): Promise<AccessResult>;
