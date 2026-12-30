import assert from "node:assert/strict";
import { test } from "node:test";
import { isAddressRefused, readMailConfig } from "../lib/mail/mailer.ts";

const SMTP: Record<string, string> = {
  SMTP_HOST: "smtp.example.com", SMTP_USER: "user", SMTP_PASSWORD: "secret", MAIL_FROM: "farm@example.com",
};

test("only a refused address is blamed on the customer", () => {
  const refuse = (code: string, response?: string): Error => Object.assign(new Error("refused"), { code, response });
  assert.equal(isAddressRefused(refuse("EENVELOPE", "556 5.1.10 <a@example.com>: Recipient address rejected (nullMX)")), true);
  assert.equal(isAddressRefused(refuse("EENVELOPE", "550 5.7.1 Relaying denied")), false);
  assert.equal(isAddressRefused(refuse("EENVELOPE", "450 4.1.2 Try again later")), false);
  assert.equal(isAddressRefused(refuse("ECONNECTION")), false);
  assert.equal(isAddressRefused(null), false);
});

test("uses the fake server without SMTP settings", () => {
  for (const env of [{}, { SMTP_HOST: "" }]) {
    const config = readMailConfig(env);
    assert.deepEqual([config.host, config.port, config.isFake], ["127.0.0.1", 1025, true]);
  }
});

test("uses the SMTP server from the environment", () => {
  assert.deepEqual(readMailConfig({ ...SMTP, SMTP_PORT: "465" }), {
    host: "smtp.example.com", port: 465, from: "farm@example.com", auth: { user: "user", pass: "secret" }, isFake: false,
  });
  assert.equal(readMailConfig(SMTP).port, 587);
});

test("refuses incomplete SMTP settings", () => {
  for (const name of ["SMTP_HOST", "SMTP_PASSWORD", "MAIL_FROM"]) {
    assert.throws(() => readMailConfig({ ...SMTP, [name]: "" }));
  }
  assert.throws(() => readMailConfig({ ...SMTP, SMTP_PORT: "abc" }));
});
