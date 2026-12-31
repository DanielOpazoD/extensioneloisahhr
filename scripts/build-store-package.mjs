import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { packageRayenExtension } from "./package-extension.mjs";

const stripKey = process.argv.includes("--strip-key");
const artifact = packageRayenExtension(process.cwd(), { store: true, stripKey });
const outDir = path.resolve("dist");
const fileName = `eloisa-hhr-store-${artifact.version}${stripKey ? "-first-upload" : ""}.zip`;
const outPath = path.join(outDir, fileName);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outPath, artifact.zip);
console.log(
  JSON.stringify({
    file: path.relative(process.cwd(), outPath),
    version: artifact.version,
    buildId: artifact.buildId,
    sha256: createHash("sha256").update(artifact.zip).digest("hex"),
    stripKey,
  }),
);
