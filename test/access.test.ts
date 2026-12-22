import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAccess, teamDomain, verifyToken } from "../src/access.ts";
import { testEnv, testTeam, validPayload } from "./helpers.ts";

const AUD = "aud-example-123";

test("teamDomain accepts name, domain and URL", () => {
  assert.equal(teamDomain("example"), "example.cloudflareaccess.com");
  assert.equal(teamDomain("example.cloudflareaccess.com"), "example.cloudflareaccess.com");
  assert.equal(teamDomain(" https://Example.cloudflareaccess.com/ "), "example.cloudflareaccess.com");
});

test("a valid token is accepted", async () => {
  const team = await testTeam("valid.cloudflareaccess.com");
  const token = await team.sign(validPayload(team, AUD));
  assert.deepEqual(await verifyToken(token, "valid", AUD), { ok: true, email: "test@example.com" });
  // aud as a single string
  const single = await team.sign(validPayload(team, AUD, { aud: AUD }));
  assert.equal((await verifyToken(single, "valid", AUD)).ok, true);
});

test("wrong audience, wrong issuer, expired, not yet valid", async () => {
  const team = await testTeam("strict.cloudflareaccess.com");
  const now = Math.floor(Date.now() / 1000);
  const cases: Array<[Record<string, unknown>, string]> = [
    [{ aud: ["other-aud"] }, "Falsche Audience"],
    [{ iss: "https://other.cloudflareaccess.com" }, "Falscher Aussteller"],
    [{ exp: now - 3600 }, "Token abgelaufen"],
    [{ exp: undefined }, "Token abgelaufen"],
    [{ nbf: now + 3600 }, "Token noch nicht gültig"],
  ];
  for (const [change, reason] of cases) {
    const token = await team.sign(validPayload(team, AUD, change));
    assert.deepEqual(await verifyToken(token, "strict", AUD), { ok: false, reason });
  }
});

test("a token from another team or a tampered token is rejected", async () => {
  const own = await testTeam("own.cloudflareaccess.com");
  const other = await testTeam("other.cloudflareaccess.com");
  // The other team signs with its own key but claims to be "own" and uses its kid: the
  // signature does not match.
  const forged = await other.sign(validPayload(own, AUD), "kid-own.cloudflareaccess.com");
  assert.deepEqual(await verifyToken(forged, "own", AUD), { ok: false, reason: "Signatur ungültig" });

  const genuine = await own.sign(validPayload(own, AUD));
  const [header, , signature] = genuine.split(".");
  const swapped = Buffer.from(
    JSON.stringify(validPayload(own, AUD, { email: "evil@example.com" })),
  ).toString("base64url");
  assert.deepEqual(await verifyToken(`${header}.${swapped}.${signature}`, "own", AUD), {
    ok: false,
    reason: "Signatur ungültig",
  });

  const unknown = await own.sign(validPayload(own, AUD), "kid-does-not-exist");
  assert.deepEqual(await verifyToken(unknown, "own", AUD), {
    ok: false,
    reason: "Unbekannter Schlüssel",
  });
});

test("garbage, alg none and HS256 are rejected", async () => {
  await testTeam("garbage.cloudflareaccess.com");
  assert.equal((await verifyToken("not.a-token", "garbage", AUD)).ok, false);
  assert.equal((await verifyToken("a.b.c", "garbage", AUD)).ok, false);
  const header = (alg: string) =>
    Buffer.from(JSON.stringify({ alg, kid: "kid-garbage.cloudflareaccess.com" })).toString(
      "base64url",
    );
  const body = Buffer.from(JSON.stringify({ aud: [AUD] })).toString("base64url");
  for (const alg of ["none", "HS256"]) {
    assert.deepEqual(await verifyToken(`${header(alg)}.${body}.`, "garbage", AUD), {
      ok: false,
      reason: "Unerwarteter Algorithmus",
    });
  }
});

test("checkAccess: no variables or no token means no access", async () => {
  const request = new Request("https://www.example.com/verwaltung/");
  assert.deepEqual(await checkAccess(request, testEnv()), {
    ok: false,
    reason: "Anmeldung nicht eingerichtet",
  });
  assert.deepEqual(
    await checkAccess(request, testEnv({ STRATUS_ACCESS_TEAM: "example", STRATUS_ACCESS_AUD: AUD })),
    { ok: false, reason: "Nicht angemeldet" },
  );
});

test("checkAccess: a valid header token grants access", async () => {
  const team = await testTeam("header.cloudflareaccess.com");
  const token = await team.sign(validPayload(team, AUD));
  const request = new Request("https://www.example.com/verwaltung/", {
    headers: { "Cf-Access-Jwt-Assertion": token },
  });
  const env = testEnv({ STRATUS_ACCESS_TEAM: "header", STRATUS_ACCESS_AUD: AUD });
  assert.equal((await checkAccess(request, env)).ok, true);
});

test("checkAccess: the local exception only applies to localhost", async () => {
  const env = testEnv({ STRATUS_LOCAL_SKIP_AUTH: "true" });
  for (const url of ["http://localhost:8788/verwaltung", "http://127.0.0.1:8788/verwaltung"]) {
    assert.equal((await checkAccess(new Request(url), env)).ok, true, url);
  }
  for (const url of [
    "https://example.pages.dev/verwaltung",
    "http://192.168.0.10:8788/verwaltung",
    "https://localhost.example.com/verwaltung",
  ]) {
    assert.equal((await checkAccess(new Request(url), env)).ok, false, url);
  }
  const off = testEnv({ STRATUS_LOCAL_SKIP_AUTH: "false" });
  assert.equal((await checkAccess(new Request("http://localhost/verwaltung"), off)).ok, false);
});
