import { test } from "node:test";
import assert from "node:assert/strict";
import { pruefeToken, pruefeZugang, teamDomain } from "../src/zugang.ts";
import { gueltigerInhalt, testTeam, umgebung } from "./hilfen.ts";

const AUD = "aud-muster-123";

test("teamDomain versteht Name, Domain und URL", () => {
  assert.equal(teamDomain("muster"), "muster.cloudflareaccess.com");
  assert.equal(teamDomain("muster.cloudflareaccess.com"), "muster.cloudflareaccess.com");
  assert.equal(teamDomain(" https://Muster.cloudflareaccess.com/ "), "muster.cloudflareaccess.com");
});

test("gültiges Token wird angenommen", async () => {
  const team = await testTeam("gueltig.cloudflareaccess.com");
  const token = await team.signieren(gueltigerInhalt(team, AUD));
  assert.deepEqual(await pruefeToken(token, "gueltig", AUD), { ok: true, email: "test@example.com" });
  // aud als einzelner String
  const einzeln = await team.signieren(gueltigerInhalt(team, AUD, { aud: AUD }));
  assert.equal((await pruefeToken(einzeln, "gueltig", AUD)).ok, true);
});

test("falsche Audience, falscher Aussteller, abgelaufen, noch nicht gültig", async () => {
  const team = await testTeam("streng.cloudflareaccess.com");
  const jetzt = Math.floor(Date.now() / 1000);
  const faelle: Array<[Record<string, unknown>, string]> = [
    [{ aud: ["andere-aud"] }, "Falsche Audience"],
    [{ iss: "https://fremd.cloudflareaccess.com" }, "Falscher Aussteller"],
    [{ exp: jetzt - 3600 }, "Token abgelaufen"],
    [{ exp: undefined }, "Token abgelaufen"],
    [{ nbf: jetzt + 3600 }, "Token noch nicht gültig"],
  ];
  for (const [abweichung, grund] of faelle) {
    const token = await team.signieren(gueltigerInhalt(team, AUD, abweichung));
    assert.deepEqual(await pruefeToken(token, "streng", AUD), { ok: false, grund });
  }
});

test("Token eines anderen Teams oder verändertes Token wird abgelehnt", async () => {
  const eigenes = await testTeam("eigen.cloudflareaccess.com");
  const fremdes = await testTeam("fremd.cloudflareaccess.com");
  // Fremdes Team signiert mit eigenem Schlüssel, gibt sich aber als „eigen“ aus und nutzt
  // dessen kid: Signatur passt nicht.
  const gefaelscht = await fremdes.signieren(gueltigerInhalt(eigenes, AUD), "kid-eigen.cloudflareaccess.com");
  assert.deepEqual(await pruefeToken(gefaelscht, "eigen", AUD), { ok: false, grund: "Signatur ungültig" });

  const echt = await eigenes.signieren(gueltigerInhalt(eigenes, AUD));
  const [kopf, , signatur] = echt.split(".");
  const anderer = Buffer.from(JSON.stringify(gueltigerInhalt(eigenes, AUD, { email: "boese@example.com" }))).toString("base64url");
  assert.deepEqual(await pruefeToken(`${kopf}.${anderer}.${signatur}`, "eigen", AUD), {
    ok: false,
    grund: "Signatur ungültig",
  });

  const unbekannt = await eigenes.signieren(gueltigerInhalt(eigenes, AUD), "kid-gibt-es-nicht");
  assert.deepEqual(await pruefeToken(unbekannt, "eigen", AUD), { ok: false, grund: "Unbekannter Schlüssel" });
});

test("Unsinn, alg none oder HS256 werden abgelehnt", async () => {
  await testTeam("unsinn.cloudflareaccess.com");
  assert.equal((await pruefeToken("kein.token", "unsinn", AUD)).ok, false);
  assert.equal((await pruefeToken("a.b.c", "unsinn", AUD)).ok, false);
  const kopf = (alg: string) => Buffer.from(JSON.stringify({ alg, kid: "kid-unsinn.cloudflareaccess.com" })).toString("base64url");
  const rumpf = Buffer.from(JSON.stringify({ aud: [AUD] })).toString("base64url");
  for (const alg of ["none", "HS256"]) {
    assert.deepEqual(await pruefeToken(`${kopf(alg)}.${rumpf}.`, "unsinn", AUD), {
      ok: false,
      grund: "Unerwarteter Algorithmus",
    });
  }
});

test("pruefeZugang: ohne Variablen oder ohne Token kein Zugang", async () => {
  const anfrage = new Request("https://www.example.com/verwaltung/");
  assert.deepEqual(await pruefeZugang(anfrage, umgebung()), {
    ok: false,
    grund: "Anmeldung nicht eingerichtet",
  });
  assert.deepEqual(
    await pruefeZugang(anfrage, umgebung({ STRATUS_ACCESS_TEAM: "muster", STRATUS_ACCESS_AUD: AUD })),
    { ok: false, grund: "Nicht angemeldet" },
  );
});

test("pruefeZugang: mit gültigem Header-Token Zugang", async () => {
  const team = await testTeam("kopf.cloudflareaccess.com");
  const token = await team.signieren(gueltigerInhalt(team, AUD));
  const anfrage = new Request("https://www.example.com/verwaltung/", {
    headers: { "Cf-Access-Jwt-Assertion": token },
  });
  const env = umgebung({ STRATUS_ACCESS_TEAM: "kopf", STRATUS_ACCESS_AUD: AUD });
  assert.equal((await pruefeZugang(anfrage, env)).ok, true);
});

test("pruefeZugang: lokale Ausnahme gilt nur für localhost", async () => {
  const env = umgebung({ STRATUS_LOKAL_OHNE_ANMELDUNG: "ja" });
  for (const adresse of ["http://localhost:8788/verwaltung", "http://127.0.0.1:8788/verwaltung"]) {
    assert.equal((await pruefeZugang(new Request(adresse), env)).ok, true, adresse);
  }
  for (const adresse of [
    "https://muster.pages.dev/verwaltung",
    "http://192.168.0.10:8788/verwaltung",
    "https://localhost.example.com/verwaltung",
  ]) {
    assert.equal((await pruefeZugang(new Request(adresse), env)).ok, false, adresse);
  }
  const ohneVariable = umgebung({ STRATUS_LOKAL_OHNE_ANMELDUNG: "nein" });
  assert.equal((await pruefeZugang(new Request("http://localhost/verwaltung"), ohneVariable)).ok, false);
});
