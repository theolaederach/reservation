import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { findMissingBuildFiles } from "../lib/build-check.ts";

test("an incomplete build is found before anyone opens the page", async () => {
  const directory: string = await mkdtemp(path.join(tmpdir(), "build-"));
  const write = async (name: string, content: string): Promise<void> => {
    await mkdir(path.dirname(path.join(directory, name)), { recursive: true });
    await writeFile(path.join(directory, name), content);
  };
  try {
    assert.deepEqual(findMissingBuildFiles(directory), ["server/app-paths-manifest.json"]);
    await write("server/app-paths-manifest.json", JSON.stringify({ "/bons/[publicId]/page": "app/bons/[publicId]/page.js", "/api/cron/route": "app/api/cron/route.js" }));
    await write("server/app/bons/[publicId]/page.js", 'R.c("server/chunks/ssr/a.js")\nR.c("server/chunks/ssr/[b]._.js")');
    await write("server/app/api/cron/route.js", 'R.c("server/chunks/ssr/a.js")');
    await write("server/chunks/ssr/a.js", "a");
    const manifest = "server/app/bons/[publicId]/page_client-reference-manifest.js";
    await write(manifest, "");
    assert.deepEqual(findMissingBuildFiles(directory), [manifest, "server/chunks/ssr/[b]._.js"]);
    await write(manifest, "m");
    await write("server/chunks/ssr/[b]._.js", "b");
    assert.deepEqual(findMissingBuildFiles(directory), []);
  } finally {
    await rm(directory, { recursive: true });
  }
});
