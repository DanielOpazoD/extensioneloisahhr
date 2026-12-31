// @vitest-environment node
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { unzipSync } from "fflate";
import { afterEach, describe, expect, it } from "vitest";
import { packageRayenExtension } from "../../../scripts/package-extension.mjs";

const root = process.cwd();
const tempDirs: string[] = [];

const makeTempDir = (prefix: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
};

afterEach(() => {
  while (tempDirs.length) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("distribución simple y empaquetado para Chrome Web Store (DEC-215)", () => {
  it("empaqueta una variante limpia para Chrome Web Store sin orígenes localhost ni netlify.app", () => {
    const standard = packageRayenExtension(root);
    const store = packageRayenExtension(root, { store: true });
    const firstUpload = packageRayenExtension(root, { store: true, stripKey: true });

    const parseManifest = (zip: Uint8Array) =>
      JSON.parse(Buffer.from(unzipSync(zip)["manifest.json"]).toString("utf8"));

    const stdManifest = parseManifest(standard.zip);
    const storeManifest = parseManifest(store.zip);
    const firstManifest = parseManifest(firstUpload.zip);

    expect(stdManifest.host_permissions.some((p: string) => p.includes("localhost"))).toBe(true);
    expect(stdManifest.host_permissions).toContain("https://*.netlify.app/*");
    expect(storeManifest.host_permissions.some((p: string) => /localhost|127\.0\.0\.1|\*\.netlify\.app/.test(p))).toBe(false);
    expect(
      storeManifest.content_scripts.flatMap((cs: { matches?: string[] }) => cs.matches || [])
        .some((p: string) => /localhost|127\.0\.0\.1|\*\.netlify\.app/.test(p)),
    ).toBe(false);
    expect(storeManifest.host_permissions).toContain("https://hhr-entorno-prueba.netlify.app/*");

    // Orígenes clínicos productivos intactos.
    expect(storeManifest.host_permissions).toContain("https://fichamedico.rayensalud.cl/*");
    expect(storeManifest.host_permissions).toContain("https://hospitalizado.rayensalud.cl/*");
    expect(storeManifest.host_permissions).toContain("https://hhr-hospitalizados.app/*");
    expect(storeManifest.version).toBe(stdManifest.version);
    expect(storeManifest.version_name).toBe(`${store.version}+hhr1.${store.buildId}`);
    expect(storeManifest.key).toBe(stdManifest.key);
    expect(firstManifest.key).toBeUndefined();
  });

  it("publica los actualizadores de Windows y macOS en release.yml con sintaxis válida", () => {
    const shPath = path.join(root, "scripts/distribucion/actualizar-eloisa-hhr.sh");
    const ps1Path = path.join(root, "scripts/distribucion/actualizar-eloisa-hhr.ps1");
    const cmdPath = path.join(root, "scripts/distribucion/Actualizar-Eloisa-HHR.cmd");
    const workflow = fs.readFileSync(path.join(root, ".github/workflows/release.yml"), "utf8");

    expect(fs.existsSync(shPath)).toBe(true);
    expect(fs.existsSync(ps1Path)).toBe(true);
    expect(fs.existsSync(cmdPath)).toBe(true);

    // Sintaxis bash verificada en cualquier sistema (Linux CI y macOS).
    execFileSync("bash", ["-n", shPath]);

    const ps1 = fs.readFileSync(ps1Path, "utf8");
    expect(ps1).toContain("Get-FileHash");
    expect(ps1).toContain("InstallAutoUpdate");
    expect(ps1).toContain("UninstallAutoUpdate");
    expect(ps1).toContain("manifest.key");

    expect(workflow).toContain("scripts/distribucion/actualizar-eloisa-hhr.ps1");
    expect(workflow).toContain("scripts/distribucion/Actualizar-Eloisa-HHR.cmd");
    expect(workflow).toContain("scripts/distribucion/actualizar-eloisa-hhr.sh");
  });

  it.skipIf(process.platform !== "darwin")(
    "actualizar-eloisa-hhr.sh instala, re-ejecuta en idempotencia, actualiza preservando _metadata y rechaza manipulación",
    async () => {
      const shPath = path.join(root, "scripts/distribucion/actualizar-eloisa-hhr.sh");
      const pkg = packageRayenExtension(root);
      const zipBuf = Buffer.from(pkg.zip);
      const sha256 = createHash("sha256").update(zipBuf).digest("hex");
      let serveDescriptor = JSON.stringify({
        schemaVersion: 1,
        version: pkg.version,
        buildId: pkg.buildId,
        assetName: path.basename(pkg.fileName),
        sha256,
        sourceRepository: "DanielOpazoD/extensioneloisahhr",
      });
      let serveZip = zipBuf;

      const server = http.createServer((req, res) => {
        if (req.url === "/release.json") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(serveDescriptor);
          return;
        }
        if (req.url === "/eloisa-hhr.zip") {
          res.writeHead(200, { "content-type": "application/zip" });
          res.end(serveZip);
          return;
        }
        res.writeHead(404);
        res.end();
      });

      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${port}`;
      const sandbox = makeTempDir("hhr-dist-test-");
      const target = path.join(sandbox, "Extensión HHR Hospitalizados");

      const runSh = (extraArgs: string[] = []) =>
        new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve, reject) => {
          const child = spawn(
            "bash",
            [shPath, "--target", target, "--base-url", baseUrl, "--allow-insecure-base-url", ...extraArgs],
            { stdio: ["ignore", "pipe", "pipe"] },
          );
          let stdout = "";
          let stderr = "";
          child.stdout.on("data", chunk => { stdout += String(chunk); });
          child.stderr.on("data", chunk => { stderr += String(chunk); });
          child.on("error", reject);
          child.on("close", status => resolve({ status, stdout, stderr }));
        });

      try {
        // 1. Instalación limpia inicial.
        const first = await runSh();
        expect(first.status, first.stderr).toBe(0);
        const installedManifest = JSON.parse(fs.readFileSync(path.join(target, "manifest.json"), "utf8"));
        expect(installedManifest.version).toBe(pkg.version);
        expect(installedManifest.version_name).toBe(`${pkg.version}+hhr1.${pkg.buildId}`);

        // 2. Segunda ejecución idempotente (sin re-descargar ni crear respaldo).
        const second = await runSh();
        expect(second.status, second.stderr).toBe(0);
        expect(second.stdout).toContain("ya está al día");

        // 3. Actualización desde versión anterior preservando _metadata/.
        fs.mkdirSync(path.join(target, "_metadata"), { recursive: true });
        fs.writeFileSync(path.join(target, "_metadata", "keep.txt"), "ok");
        fs.writeFileSync(
          path.join(target, "manifest.json"),
          JSON.stringify({ ...installedManifest, version: "0.48.1", version_name: "0.48.1+hhr1.0000" }),
        );
        const upgrade = await runSh();
        expect(upgrade.status, upgrade.stderr).toBe(0);
        expect(fs.readFileSync(path.join(target, "_metadata", "keep.txt"), "utf8")).toBe("ok");
        expect(JSON.parse(fs.readFileSync(path.join(target, "manifest.json"), "utf8")).version).toBe(pkg.version);

        // 4. Rechaza descarga manipulada (SHA-256 inválido) sin dañar la carpeta instalada.
        fs.writeFileSync(
          path.join(target, "manifest.json"),
          JSON.stringify({ ...installedManifest, version: "0.48.1", version_name: "0.48.1+hhr1.0000" }),
        );
        serveZip = Buffer.concat([zipBuf, Buffer.from("tamper")]);
        const tampered = await runSh();
        expect(tampered.status).not.toBe(0);
        expect(tampered.stderr).toContain("SHA-256");
        expect(JSON.parse(fs.readFileSync(path.join(target, "manifest.json"), "utf8")).version).toBe("0.48.1");

        // 5. Rechaza cambio de manifest.key (identidad distinta).
        serveZip = zipBuf;
        fs.writeFileSync(
          path.join(target, "manifest.json"),
          JSON.stringify({ ...installedManifest, version: "0.48.1", key: "DIFFERENT_KEY" }),
        );
        const wrongKey = await runSh();
        expect(wrongKey.status).not.toBe(0);
        expect(wrongKey.stderr).toContain("manifest.key");
      } finally {
        server.close();
      }
    },
  );
});
