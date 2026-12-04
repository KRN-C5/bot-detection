import "dotenv/config";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { prisma } from "@clipx/database";
import { decryptSecret, encryptSecret } from "@clipx/integrations";

/**
 * Replaces ENCRYPTION_KEY_BASE64 and re-encrypts everything stored under the old key:
 * connected-channel tokens, pending OAuth verifiers and payout account details.
 *
 *   pnpm exec tsx scripts/rotate-encryption-key.ts
 *
 * Stop the API and the worker first, start them again afterwards. The key is never printed.
 * The new key is parked in .env as ENCRYPTION_KEY_BASE64_NEXT before any row changes, so a
 * crash at any point leaves both keys on disk and the script can simply be run again.
 */

const ENV_FILE = ".env";
const line = (name: string, text: string): string | null => new RegExp(`^${name}=(.*)$`, "m").exec(text)?.[1]?.trim().replace(/^"|"$/g, "") ?? null;

async function main(): Promise<void> {
  let text = readFileSync(ENV_FILE, "utf8");
  const current = line("ENCRYPTION_KEY_BASE64", text);
  if (!current || Buffer.from(current, "base64").length !== 32) throw new Error("ENCRYPTION_KEY_BASE64 is missing or not 32 bytes");

  let next = line("ENCRYPTION_KEY_BASE64_NEXT", text);
  if (!next) {
    next = randomBytes(32).toString("base64");
    text = `${text.replace(/\s*$/, "")}\nENCRYPTION_KEY_BASE64_NEXT=${next}\n`;
    writeFileSync(ENV_FILE, text);
  }
  const fresh = next;

  // A row already under the new key (an earlier, interrupted run) is left as it is.
  const turn = (payload: string): string => {
    try {
      return encryptSecret(decryptSecret(payload, current), fresh);
    } catch {
      decryptSecret(payload, fresh);
      return payload;
    }
  };
  const bytes = (value: Uint8Array): Uint8Array<ArrayBuffer> => Uint8Array.from(Buffer.from(turn(Buffer.from(value).toString("utf8")), "utf8"));

  const counts = await prisma.$transaction(async (tx) => {
    const credentials = await tx.socialCredential.findMany();
    for (const row of credentials) {
      await tx.socialCredential.update({
        where: { socialAccountId: row.socialAccountId },
        data: { accessTokenEnc: bytes(row.accessTokenEnc), refreshTokenEnc: row.refreshTokenEnc ? bytes(row.refreshTokenEnc) : null },
      });
    }
    const payouts = await tx.payoutAccount.findMany({ select: { id: true, accountNumberEnc: true, ifscEnc: true } });
    for (const row of payouts) {
      await tx.payoutAccount.update({ where: { id: row.id }, data: { accountNumberEnc: bytes(row.accountNumberEnc), ifscEnc: bytes(row.ifscEnc) } });
    }
    const states = await tx.oAuthState.findMany({ where: { consumedAt: null, expiresAt: { gt: new Date() }, codeVerifier: { not: null } }, select: { id: true, codeVerifier: true } });
    for (const row of states) await tx.oAuthState.update({ where: { id: row.id }, data: { codeVerifier: turn(row.codeVerifier!) } });
    return { credentials: credentials.length, payoutAccounts: payouts.length, oauthStates: states.length };
  }, { timeout: 120_000 });

  // Every row must open with the new key before the old one is dropped.
  for (const row of await prisma.socialCredential.findMany()) {
    decryptSecret(Buffer.from(row.accessTokenEnc).toString("utf8"), fresh);
    if (row.refreshTokenEnc) decryptSecret(Buffer.from(row.refreshTokenEnc).toString("utf8"), fresh);
  }
  for (const row of await prisma.payoutAccount.findMany({ select: { accountNumberEnc: true, ifscEnc: true } })) {
    decryptSecret(Buffer.from(row.accountNumberEnc).toString("utf8"), fresh);
    decryptSecret(Buffer.from(row.ifscEnc).toString("utf8"), fresh);
  }

  text = text.replace(/^ENCRYPTION_KEY_BASE64=.*$/m, `ENCRYPTION_KEY_BASE64=${fresh}`).replace(/^ENCRYPTION_KEY_BASE64_NEXT=.*\r?\n?/m, "");
  writeFileSync(ENV_FILE, text);
  console.log(`Encryption key replaced. Re-encrypted: ${JSON.stringify(counts)}. Restart the API and the worker.`);
}

main()
  .catch((error) => {
    console.error(`Rotation stopped: ${error instanceof Error ? error.message : "unknown error"}. Nothing was lost; run it again.`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
