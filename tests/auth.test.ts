import assert from "node:assert/strict";
import { test } from "node:test";
import { normaliseContact, validateContact } from "../lib/booking/contact.ts";
import type { ContactFields } from "../lib/booking/contact.ts";
import { identifyVisitor } from "../lib/auth/visitor.ts";
import { createCode, createToken, hashCode, isSameHash } from "../lib/auth/tokens.ts";

const VALID: ContactFields = { name: "Marie Dupont", email: "marie@example.com", phone: "079 123 45 67", comment: "" };

test("contact details are cleaned and checked", () => {
  const cleaned: ContactFields = normaliseContact({ ...VALID, name: "  Marie   Dupont ", email: " Marie@Example.COM " });
  assert.deepEqual(cleaned, VALID);
  assert.deepEqual(validateContact(VALID), {});
  for (const email of ["", "marie", "marie@example", "a@b.ch,c@d.ch", "a@b.ch\nBcc: c@d.ch", "<a@b.ch>"]) {
    assert.ok(validateContact({ ...VALID, email }).email, email);
  }
  for (const phone of ["", "123", "abc 079 123 45 67", "+41 79 123 45 67 89 01 23"]) {
    assert.ok(validateContact({ ...VALID, phone }).phone, phone);
  }
  assert.ok(!validateContact({ ...VALID, phone: "+41 (0)79 123 45 67" }).phone);
  assert.ok(validateContact({ ...VALID, name: "M", comment: "x".repeat(1001) }).comment);
});

test("codes and hashes have the expected form", () => {
  assert.match(createCode(), /^\d{6}$/);
  assert.match(createToken(), /^[0-9a-f]{64}$/);
  assert.ok(isSameHash(hashCode("a@b.ch", "123456"), hashCode("a@b.ch", "123456")));
  assert.ok(!isSameHash(hashCode("a@b.ch", "123456"), hashCode("c@d.ch", "123456")));
});

test("a visitor is identified by the address that the proxy adds last", () => {
  const visitor: string | null = identifyVisitor("203.0.113.7");
  assert.match(visitor ?? "", /^[0-9a-f]{64}$/);
  assert.equal(identifyVisitor("198.51.100.1, 203.0.113.7"), visitor);
  assert.equal(identifyVisitor("::ffff:203.0.113.7"), visitor);
  assert.notEqual(identifyVisitor("203.0.113.8"), visitor);
});

test("one IPv6 network is one visitor", () => {
  const visitor: string | null = identifyVisitor("2001:db8:0:1::1");
  assert.ok(visitor);
  assert.equal(identifyVisitor("2001:0db8:0000:0001:aaaa:bbbb:cccc:dddd"), visitor);
  assert.notEqual(identifyVisitor("2001:db8:0:2::1"), visitor);
  assert.notEqual(identifyVisitor("2001:db8::1"), visitor);
});

test("unknown and internal addresses identify nobody", () => {
  for (const address of [null, "", "unknown", "127.0.0.1", "::1", "::ffff:127.0.0.1", "10.2.32.255", "192.168.1.20", "fe80::1"]) {
    assert.equal(identifyVisitor(address), null, String(address));
  }
});
