// Gets the official ZIP and refuses any file that is not exactly the one we reviewed.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const URL_V1 = "https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip";
export const SHA256_V1 = "c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f";

// Returns a reader for the files inside the ZIP.
export async function openDataset(path?: string): Promise<(name: string) => string> {
  const zip = path ?? "data/raw/twiggy_genie_v1.zip";
  if (!path && !existsSync(zip)) {
    mkdirSync("data/raw", { recursive: true });
    const reply = await fetch(URL_V1);
    if (!reply.ok) throw new Error(`Download failed: HTTP ${reply.status}`);
    writeFileSync(zip, Buffer.from(await reply.arrayBuffer()));
  }
  const sha = createHash("sha256").update(readFileSync(zip)).digest("hex");
  if (sha !== SHA256_V1) throw new Error(`Dataset changed. Expected ${SHA256_V1}, got ${sha}. Review it before use.`);
  return (name) => execFileSync("unzip", ["-p", zip, `twiggy_genie_v1/${name}`], { encoding: "utf8", maxBuffer: 20_000_000 });
}
