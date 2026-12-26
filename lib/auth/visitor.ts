import { BlockList, isIP } from "node:net";
import type { Pool } from "mysql2/promise";
import { hashVisitor } from "./tokens.ts";

const KEPT_HOURS = 24;

// Addresses of a server or a local network, never of a visitor on the Internet
const internal = new BlockList();
internal.addSubnet("127.0.0.0", 8);
internal.addSubnet("10.0.0.0", 8);
internal.addSubnet("172.16.0.0", 12);
internal.addSubnet("192.168.0.0", 16);
internal.addSubnet("169.254.0.0", 16);
internal.addAddress("::1", "ipv6");
internal.addSubnet("fc00::", 7, "ipv6");
internal.addSubnet("fe80::", 10, "ipv6");

/**
 * Keep the network part of an IPv6 address, because one visitor owns a whole /64 network.
 *
 * Args :
 * address (string): valid IPv6 address.
 *
 * Return :
 * The first 4 groups (string)
 */
function readNetwork(address: string): string {
  const [start, end] = address.split("::");
  const left: string[] = start ? start.split(":") : [];
  const right: string[] = end ? end.split(":") : [];
  // "::" stands for as many zero groups as needed to reach 8
  const zeros: string[] = end === undefined ? [] : Array(Math.max(0, 8 - left.length - right.length)).fill("0");
  return [...left, ...zeros, ...right].slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":");
}

/**
 * Identify a visitor by their network address, without storing the address itself.
 *
 * Args :
 * forwardedFor (string | null): X-Forwarded-For header.
 *
 * Return :
 * The keyed hash, or null when the address is unknown or internal (string | null)
 */
export function identifyVisitor(forwardedFor: string | null): string | null {
  // The hosting proxy adds the real address last. A visitor can forge the ones before
  const last: string = forwardedFor?.split(",").at(-1)?.trim().toLowerCase() ?? "";
  const address: string = last.replace(/^::ffff:(?=\d+\.)/, "");
  const version: number = isIP(address);
  // Everyone would share an internal address, so one visitor could block all the others
  if (version === 0 || internal.check(address, version === 6 ? "ipv6" : "ipv4")) return null;
  return hashVisitor(version === 6 ? readNetwork(address) : address);
}

/**
 * Erase the visitor hashes that no limit needs anymore.
 *
 * Args :
 * pool (Pool): database pool.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function forgetVisitors(pool: Pool, now: Date = new Date()): Promise<void> {
  const limit = new Date(now.getTime() - KEPT_HOURS * 3_600_000);
  for (const table of ["reservations", "login_codes"]) {
    await pool.query(`UPDATE ${table} SET visitor_hash = NULL WHERE visitor_hash IS NOT NULL AND created_at < ?`, [limit]);
  }
}
