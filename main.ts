// main.ts — entrypoint for the make.fun "Make the best flight game" bounty.
// Node 22. The grader runs `node /bot/main.ts` with the repo mounted read-only
// at /bot and writes the output to $MAKEFUN_OUTPUT_DIR.
//
// *** CONTRACT UNCONFIRMED ***
// This file was written WITHOUT the kit: the kit download was blocked in this
// session by a safety check, so vendor/makefun-game.ts is not present yet and
// the starter's main.ts (examples/reference/main.ts in the kit) could not be
// read. The parent MUST fetch the kit, copy starter/vendor/makefun-game.ts to
// vendor/ byte-for-byte, and confirm/fix the buildDossier call below (its exact
// argument shape) against the starter before running `makefun check`.
// What IS confirmed (from the bounty requirements API): main.ts imports
// buildDossier from ./vendor/makefun-game.ts and writes dossier.json with it
// once the entry files are copied to the output; the gate rebuilds the dossier
// with its own copy of the same library and compares byte for byte.
import { buildDossier } from "./vendor/makefun-game.ts";
import { cp, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? join(repoRoot, "out");

await mkdir(outDir, { recursive: true });

// Copy the entry files to the output first, then build the dossier from them.
await cp(join(repoRoot, "game"), join(outDir, "game"), { recursive: true });
await cp(join(repoRoot, "screenshots"), join(outDir, "screenshots"), {
  recursive: true,
});

const dossier = await buildDossier({ rootDir: repoRoot, outDir });
const text =
  typeof dossier === "string" ? dossier : JSON.stringify(dossier, null, 2);
await writeFile(join(outDir, "dossier.json"), text.endsWith("\n") ? text : text + "\n");

console.log("wrote", join(outDir, "dossier.json"));
