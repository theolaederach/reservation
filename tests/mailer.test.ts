import assert from "node:assert/strict";
import { test } from "node:test";
import { readMailConfig } from "../lib/mail/mailer.ts";

const SMTP: Record<string, string> = {
  SMTP_HOST: "smtp.example.com", SMTP_USER: "user", SMTP_PASSWORD: "secret", MAIL_FROM: "farm@example.com",
};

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
