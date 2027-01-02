import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";

import { chromium } from "playwright";
import { unzipSync } from "fflate";
import { packageRayenExtension } from "./package-extension.mjs";
import {
  verifyCompactOperationsBar,
  verifyCenterPanel,
  verifyHeaderAccountReplacement,
  verifyLabWorkspace,
  verifyReleaseNotice,
} from "./smoke-center-workspace.mjs";
import { verifyHistoryNavigation, verifyLabActionLayout, verifyPrescriptionFormats } from "./smoke-extension-visual.mjs";
import { verifyDashboard } from "./smoke-dashboard.mjs";
import { verifyChartPrinter, verifyNativeFicha } from "./smoke-native-ficha.mjs";
import { verifyClinicalChecklists } from "./smoke-clinical-checklists.mjs";
import { nativeWorklistFixture, verifyNativeWorklists } from "./smoke-native-worklists.mjs";
import { verifyDirectWorkflows } from "./smoke-direct-workflows.mjs";

const packageDirectory = await mkdtemp(
  path.join(os.tmpdir(), "hhr-extension-runtime-"),
);
const extensionPath = path.join(packageDirectory, "extension");
const artifact = packageRayenExtension(process.cwd());
const files = unzipSync(artifact.zip);
// The handoff runtime captures fetch when the MV3 worker starts.
const workerFile = JSON.parse(Buffer.from(files['manifest.json']).toString('utf8')).background.service_worker;
const mockHandoff = () => {
  const network = self.fetch;
  self.fetch = (input, init) => {
    const url = new URL(input);
    if (url.origin !== 'https://hhr-hospitalizados.app' || !url.pathname.startsWith('/api/entrega-turno')) {
      return network(input, init);
    }
    if (url.pathname !== '/api/entrega-turno-equipo') throw new Error('Unexpected handoff route');
    const { data } = JSON.parse(init.body);
    if (!self.__worklistHandoffFixture || data.professionalRun !== '22222222-2' || !data.deviceId || !data.proof) {
      throw new Error('Unexpected request to the handoff fixture');
    }
    const fixture = self.__worklistHandoffFixture;
    const slot = { date:'2026-11-21', shift:'night' };
    const episodes = ['901001','901002'];
    const byEpisode = episode => ({
      ...slot, version: (fixture.saved[episode] === 'Actualización remota sintética' ? '2' : fixture.saved[episode] ? '1' : '0').repeat(64),
      text: fixture.saved[episode] ?? 'Nota sintética en HHR',
      comparison: { shift:'day', text:'Nota sintética diurna' },
    });
    if (data.action === 'status') return Promise.resolve(Response.json({ result:{ authorized:true } }));
    if (data.action === 'read-batch') {
      if (!data.patients.every(visit => episodes.includes(visit.episode) && visit.patientRun)) {
        throw new Error('Unexpected patients in the handoff fixture');
      }
      fixture.batches.push(data.patients.length);
      return Promise.resolve(Response.json({ result:{
        slot, results:data.patients.map(visit => byEpisode(visit.episode)),
      } }));
    }
    if (data.action === 'save-batch') {
      const results = data.patients.map(({episode,text}) => {
        if (!episodes.includes(episode)) throw new Error('Unexpected episode in the handoff fixture');
        fixture.writes.push(episode);
        if (episode === '901002' && fixture.rejectSecond) {
          const code = fixture.rejectSecond;
          fixture.rejectSecond = false;
          if (code === 'ABORTED') fixture.saved[episode] = 'Actualización remota sintética';
          return {episode, code, error:'Entrega sin confirmar'};
        }
        fixture.saved[episode] = text;
        return {episode, ...byEpisode(episode), confirmed:true};
      });
      return Promise.resolve(Response.json({result:{results}}));
    }
    if (!episodes.includes(data.episode)) throw new Error('Unexpected episode in the handoff fixture');
    if (data.action === 'read') {
      fixture.singles++;
      if (data.since) return new Promise(resolve => setTimeout(() => resolve(Response.json({ result: byEpisode(data.episode) })), 120));
      return Promise.resolve(Response.json({ result: byEpisode(data.episode) }));
    }
    throw new Error('Unexpected operation in the handoff fixture');
  };
};
files[workerFile] = Buffer.concat([Buffer.from("'use strict';\n(" + mockHandoff.toString() + ')();\n'), files[workerFile]]);
assert.equal(Object.keys(files).some(name => name.endsWith("fichamedico-manual-patient-copy.js")), false);
for (const [name, bytes] of Object.entries(files)) {
  const file = path.join(extensionPath, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
}
const manifest = JSON.parse(
  await readFile(path.join(extensionPath, "manifest.json"), "utf8"),
);
const fixtureUrl =
  "https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/141121";
const gestionCamasFixtureUrl = "https://hospitalizado.rayensalud.cl/#/bed";
const hhrFixtureUrl = "http://localhost:3001/census";
const syntheticSession = {
  ok: true,
  session: {
    token: "fixture",
    facilityId: "1",
    healthCarePractitionerId: "2",
    healthCarePractitionerRoleId: "3",
    role: "Enfermera",
    fullName: "Profesional de prueba",
    user: "22222222-2",
  },
};
const fixtureHtml = `<!doctype html>
<html lang="es">
  <head><meta charset="utf-8"><title>Ficha clinica sintetica</title></head>
  <body><main><h2>Farmacos</h2><button id="native-validate">VALIDAR TRATAMIENTO</button><button id="native-print">Imprimir nativo</button></main></body>
</html>`;
const minimalFixtureHtml = (title) => `<!doctype html>
<html lang="es">
  <head><meta charset="utf-8"><title>${title}</title></head>
  <body><main><h1>${title}</h1></main></body>
</html>`;

const requestRuntimeContext = (statusPage) =>
  statusPage.evaluate(
    () =>
      new Promise((resolve, reject) => {
        chrome.runtime.sendMessage(
          { type: "RAYEN_EXTENSION_RUNTIME_CONTEXT_REQUEST" },
          (response) => {
            if (chrome.runtime.lastError) {
              reject(new Error(chrome.runtime.lastError.message));
              return;
            }
            resolve(response);
          },
        );
      }),
  );

const diagnoseFichaReader = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const reqId = `reader-diagnostic-${Date.now()}`;
        const details = {
          readerPresent:
            typeof window.__rayenBridgeInjected?.reactivate === "function",
          probePresent:
            typeof window.__hhrFichaMainPingListenerV1 === "function",
          bridgeGeneration: String(
            window.__hhrExtensionRuntimeGenerationV1__ || "",
          ),
        };
        const onMessage = (event) => {
          if (
            event.source !== window ||
            event.origin !== window.location.origin ||
            event.data?.type !== "RAYEN_FM_BRIDGE_PONG" ||
            event.data?.reqId !== reqId
          )
            return;
          clearTimeout(timeout);
          window.removeEventListener("message", onMessage);
          resolve({ ...details, directReply: event.data?.mainReady === true });
        };
        const timeout = setTimeout(() => {
          window.removeEventListener("message", onMessage);
          resolve({ ...details, directReply: false });
        }, 2_500);
        window.addEventListener("message", onMessage);
        window.postMessage(
          { type: "RAYEN_FM_BRIDGE_PING", reqId },
          window.location.origin,
        );
      }),
  );

const readRelayHealth = (statusPage) =>
  statusPage.evaluate(async () => {
    const runtimeContext = await chrome.runtime.sendMessage({
      type: "RAYEN_EXTENSION_RUNTIME_CONTEXT_REQUEST",
    });
    const findTab = async (url) => (await chrome.tabs.query({ url }))[0];
    const [fichaTab, gestionCamasTab, hhrTab] = await Promise.all([
      findTab("https://fichamedico.rayensalud.cl/*"),
      findTab("https://hospitalizado.rayensalud.cl/*"),
      findTab("http://localhost:3001/*"),
    ]);
    const send = async (tab, type) => {
      if (!Number.isInteger(tab?.id)) return { error: "missing_tab" };
      try {
        return await chrome.tabs.sendMessage(tab.id, {
          type,
          runtimeGeneration: runtimeContext.runtimeGeneration,
        });
      } catch (error) {
        return { error: String(error) };
      }
    };
    const [fichaMedico, gestionCamas, hhr] = await Promise.all([
      send(fichaTab, "RAYEN_EXTENSION_HEALTH_PING"),
      send(gestionCamasTab, "RAYEN_EXTENSION_HEALTH_PING"),
      send(hhrTab, "RAYEN_EXTENSION_HHR_HEALTH_PING"),
    ]);
    return { runtimeContext, fichaMedico, gestionCamas, hhr };
  });

const requestHhrHealth = (page, { verifySessions = false } = {}) =>
  page.evaluate(
    (verifySessions) =>
      new Promise((resolve, reject) => {
        const reqId = `update-e2e-${Date.now()}-${Math.random()}`;
        const timeout = setTimeout(() => {
          window.removeEventListener("message", onMessage);
          reject(
            new Error("HHR did not receive extension health after reload"),
          );
        }, 15_000);
        const onMessage = (event) => {
          if (
            event.source !== window ||
            event.origin !== window.location.origin ||
            event.data?.type !== "HHR_RAYEN_EXTENSION_HEALTH_RESULT" ||
            event.data?.reqId !== reqId
          )
            return;
          clearTimeout(timeout);
          window.removeEventListener("message", onMessage);
          resolve(event.data);
        };
        window.addEventListener("message", onMessage);
        window.postMessage(
          { type: "HHR_RAYEN_EXTENSION_HEALTH_REQUEST", reqId, verifySessions },
          window.location.origin,
        );
      }),
    verifySessions,
  );

const requestInvalidPatientFlow = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const reqId = `patient-flow-e2e-${Date.now()}-${Math.random()}`;
        const timeout = setTimeout(() => {
          window.removeEventListener("message", onMessage);
          reject(
            new Error("HHR patient-flow helper did not answer after reload"),
          );
        }, 5_000);
        const onMessage = (event) => {
          if (
            event.source !== window ||
            event.origin !== window.location.origin ||
            event.data?.type !== "HHR_RAYEN_PATIENT_FLOW_RESULT" ||
            event.data?.reqId !== reqId
          )
            return;
          clearTimeout(timeout);
          window.removeEventListener("message", onMessage);
          resolve(event.data);
        };
        window.addEventListener("message", onMessage);
        window.postMessage(
          { type: "HHR_RAYEN_PATIENT_FLOW_REQUEST", reqId, encId: "invalid" },
          window.location.origin,
        );
      }),
  );

const requestClinicalBundle = (page, fecha, encId = "141121") =>
  page.evaluate(
    ({ encId, fecha }) =>
      new Promise((resolve, reject) => {
        const reqId = `clinical-bundle-e2e-${Date.now()}-${Math.random()}`;
        const timeout = setTimeout(() => {
          window.removeEventListener("message", onMessage);
          reject(
            new Error(
              "HHR did not receive the clinical bundle after extension reload",
            ),
          );
        }, 12_000);
        const onMessage = (event) => {
          if (
            event.source !== window ||
            event.origin !== window.location.origin ||
            event.data?.type !== "HHR_RAYEN_PATIENT_CLINICAL_BUNDLE_RESULT" ||
            event.data?.reqId !== reqId
          )
            return;
          clearTimeout(timeout);
          window.removeEventListener("message", onMessage);
          resolve(event.data);
        };
        window.addEventListener("message", onMessage);
        window.postMessage(
          {
            type: "HHR_RAYEN_PATIENT_CLINICAL_BUNDLE_REQUEST",
            reqId,
            encId,
            fecha,
            acceptEntries: true,
            lookbackDays: 7,
          },
          window.location.origin,
        );
      }),
    { encId, fecha },
  );

const requestFluidBalance = (page, fecha) =>
  page.evaluate(
    (fecha) =>
      new Promise((resolve, reject) => {
        const reqId = `fluid-balance-e2e-${Date.now()}-${Math.random()}`;
        const timeout = setTimeout(
          () => reject(new Error("HHR did not receive the fluid balance")),
          12_000,
        );
        const onMessage = (event) => {
          if (
            event.source !== window ||
            event.data?.type !== "HHR_RAYEN_FLUID_BALANCE_RESULT" ||
            event.data?.reqId !== reqId
          )
            return;
          clearTimeout(timeout);
          window.removeEventListener("message", onMessage);
          resolve(event.data);
        };
        window.addEventListener("message", onMessage);
        window.postMessage(
          {
            type: "HHR_RAYEN_FLUID_BALANCE_REQUEST",
            reqId,
            encId: "141121",
            fecha,
            lookbackDays: 8,
          },
          window.location.origin,
        );
      }),
    fecha,
  );

const installSyntheticClinicalBackend = (worker) =>
  worker.evaluate(() => {
    const originalFetch = globalThis.fetch;
    globalThis.__hhrSyntheticClinicalRequests = [];
    globalThis.__hhrSyntheticBackendMode = "ok";
    globalThis.fetch = (input, init) => {
      const url = String(input);
      if (!url.startsWith("https://fichamedicoback.rayensalud.cl/")) {
        return originalFetch(input, init);
      }
      globalThis.__hhrSyntheticClinicalRequests.push(new URL(url).pathname);
      if (globalThis.__hhrSyntheticBackendMode === "http-503") {
        return Promise.resolve(
          new Response("Service unavailable", { status: 503 }),
        );
      }
      if (url.includes("/invasiveDeviceEntry/")) {
        return Promise.resolve(
          new Response("[]", {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (url.includes("/inputOutputHydricBalanceEntry/")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: 1,
                regDatetime: "2026-01-01T12:00:00Z",
                hydBalName: "Oral",
                hydBalType: "IN",
                inputQuantity: 200,
                observation: "no debe salir de la extensión",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }
      if (
        url.includes("/getPatientEncounterHistoryReportServer/") ||
        url.includes("/encounterFormEntry/")
      ) {
        return Promise.resolve(
          new Response("[]", {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      throw new Error(
        `Unexpected synthetic clinical endpoint: ${new URL(url).pathname}`,
      );
    };
    return true;
  });

const removeMainBridgeListener = async (context, page, source) => {
  const session = await context.newCDPSession(page);
  try {
    const evaluation = await session.send("Runtime.evaluate", {
      expression: `(() => {
        const listeners = (getEventListeners(window).message || [])
          .filter(entry => entry.listener && entry.listener.name === 'onBridgeMessage');
        listeners.forEach(entry =>
          window.removeEventListener('message', entry.listener, entry.useCapture)
        );
        return listeners.length;
      })()`,
      includeCommandLineAPI: true,
      returnByValue: true,
    });
    assert.equal(
      evaluation.result.value,
      1,
      `${source} did not expose exactly one MAIN bridge listener before recovery`,
    );
  } finally {
    await session.detach();
  }
};

// Chrome's own extension testing guide closes the worker target to exercise a cold wake.
// Keep the three documents open so a passing health probe cannot hide a page reload.
const terminateWorker = async (context, page, extensionId) => {
  const session = await context.newCDPSession(page);
  try {
    const { targetInfos } = await session.send("Target.getTargets");
    const target = targetInfos.find(
      (info) =>
        info.type === "service_worker" &&
        info.url === `chrome-extension://${extensionId}/background.js`,
    );
    assert.ok(target, "MV3 worker target was missing before idle simulation");
    const result = await session.send("Target.closeTarget", {
      targetId: target.targetId,
    });
    assert.equal(
      result.success,
      true,
      "Chrome did not terminate the MV3 worker",
    );
  } finally {
    await session.detach();
  }
};

const idleDelayMs = Number(process.env.HHR_EXTENSION_IDLE_WAIT_MS || 0);
assert.ok(
  Number.isInteger(idleDelayMs) && idleDelayMs >= 0 && idleDelayMs <= 180_000,
  "HHR_EXTENSION_IDLE_WAIT_MS must be between 0 and 180000",
);

// Opened while the worker is still installing, a Ficha gets the copy Chrome injects from the manifest and
// the one the worker re-injects into open tabs. Only the last one stays: one bar, its own (28-11-2026).
const operationsBars = page => page.evaluate(() => ({
  bars: [...document.querySelectorAll("#hhr-clinical-operations-bar")].map(bar => bar.dataset.hhrUiInstance),
  active: document.documentElement.dataset.hhrUiActiveInstance,
}));
const settledOperationsBar = async (page, previous) => {
  await page.waitForFunction(previous => {
    const bars = document.querySelectorAll("#hhr-clinical-operations-bar");
    const active = document.documentElement.dataset.hhrUiActiveInstance;
    return active && active !== previous && bars.length === 1 && bars[0].dataset.hhrUiInstance === active;
  }, previous, { timeout: 20_000 });
  // An older copy answered late and put its bar back: that is what this looks for.
  await page.waitForTimeout(1_500);
  const state = await operationsBars(page);
  assert.deepEqual(state.bars, [state.active], "Two copies of the extension left their bars in the Ficha");
  return state.active;
};
const verifyInstallRace = async (context, worker) => {
  const pattern = "https://fichamedico.rayensalud.cl/**";
  const handler = route => route.fulfill(route.request().url().includes("/api/")
    ? { status: 401, contentType: "application/json", body: "{}" }
    : { status: 200, contentType: "text/html", body: minimalFixtureHtml("Ficha durante la instalacion") });
  await context.route(pattern, handler);
  const page = await context.newPage();
  try {
    await page.goto("https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/22");
    let active = await settledOperationsBar(page, null);
    // The worker re-injects while it installs: wait until no newer copy claims the page.
    for (let changed = true; changed;) {
      await page.waitForTimeout(1_500);
      const state = await operationsBars(page);
      changed = state.active !== active;
      if (changed) active = await settledOperationsBar(page, active);
    }
    // The installation scan can deliver document_end again while the first UI is in use.
    // Replaying that exact entry must preserve the active instance. A real reload below must replace it.
    await worker.evaluate(async url => {
      const tab = (await chrome.tabs.query({})).find(t => t.url === url);
      const entry = chrome.runtime.getManifest().content_scripts.find(item =>
        item.js?.includes('contenido/content-prescription-print.js'));
      await chrome.scripting.executeScript({target:{tabId:tab.id}, files:entry.js});
    }, page.url());
    assert.deepEqual(await operationsBars(page), {active, bars:[active]});
  } finally {
    await page.close();
    await context.unroute(pattern, handler);
  }
};

const runtimeErrors = [];
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  args: [
    `--disable-extensions-except=${extensionPath}`,
    `--load-extension=${extensionPath}`,
  ],
});

// Where the time goes: each phase says when it starts, so that a slow CI points at its phase.
const smokeStarted = Date.now();
const phase = name => console.info(`[tiempo] ${((Date.now() - smokeStarted) / 1000).toFixed(1)} s · ${name}`);
try {
  const serviceWorker =
    context.serviceWorkers()[0] ||
    (await context.waitForEvent("serviceworker", { timeout: 15_000 }));
  const extensionId = new URL(serviceWorker.url()).host;

  serviceWorker.on("console", (message) => {
    if (message.type() === "error")
      runtimeErrors.push(`service worker: ${message.text()}`);
  });

  assert.equal(
    new URL(serviceWorker.url()).pathname,
    `/${manifest.background.service_worker}`,
    "Chrome did not start the declared MV3 service worker",
  );

  const releaseApi = "https://api.github.com/repos/DanielOpazoD/extensioneloisahhr/releases/latest";
  const releaseFixture = (version) => ({
    tag_name: "v" + version, draft: false, prerelease: false,
    assets: [{ state: "uploaded", name: `eloisa-extension-${version}-${artifact.buildId.slice(0, 12)}.zip` }],
  });
  let published = manifest.version;
  let available = true;
  await context.route(releaseApi, route => route.fulfill({
    status: available ? 200 : 403, headers: { "access-control-allow-origin": "*" }, json: releaseFixture(published),
  }));
  await verifyInstallRace(context, serviceWorker);
  const statusPage = await context.newPage();
  statusPage.on("pageerror", (error) =>
    runtimeErrors.push(`status page: ${error.message}`),
  );
  await statusPage.goto(
    `chrome-extension://${extensionId}/extension-status.html`,
  );
  assert.equal(
    await statusPage.locator("#extension-version").textContent(),
    `v${manifest.version}`,
    "The loaded extension version differs from manifest.json",
  );
  await statusPage.getByText("Actualizada", { exact: true }).waitFor();
  assert.equal(await statusPage.locator("#update-download").isVisible(), false);
  published = "99.0.0";
  await statusPage.reload();
  await statusPage.getByText("Disponible v99.0.0").waitFor();
  assert.match(await statusPage.getByRole("link", { name: "Descargar" }).getAttribute("href"), /releases\/download\/v99\.0\.0\/eloisa-extension-99\.0\.0-/);
  available = false;
  await statusPage.reload();
  await statusPage.getByText("No se pudo comprobar").waitFor();
  assert.equal(await statusPage.locator("#update-download").isVisible(), false);
  await statusPage.getByRole("link", { name: "Guía de instalación" }).click();
  await statusPage.waitForURL(`chrome-extension://${extensionId}/installation.html`);
  assert.equal(await statusPage.locator("ol li").count(), 6);
  assert.equal(await statusPage.locator("img").evaluateAll(async images => {
    await Promise.all(images.map(image => image.decode()));
    return images.every(image => image.naturalWidth > 0 && new URL(image.src).origin === location.origin);
  }), true);
  await statusPage.getByRole("link", { name: "Volver al menú" }).click();
  await statusPage.getByText("No se pudo comprobar").waitFor();
  available = true;
  published = manifest.version;
  await statusPage.getByRole("button", { name: "Reintentar" }).click();
  await statusPage.getByText("Actualizada", { exact: true }).waitFor();
  const iconSizes = await statusPage.evaluate(async () => {
    const icons = chrome.runtime.getManifest().action.default_icon;
    return Promise.all(Object.values(icons).map(async path => {
      const image = new Image();
      image.src = chrome.runtime.getURL(path);
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }));
  });
  assert.deepEqual(iconSizes, [[16, 16], [32, 32], [48, 48], [128, 128]]);
  const [extensionDetails] = await Promise.all([
    context.waitForEvent("page"),
    statusPage.getByRole("button", { name: "Deshabilitar en Chrome" }).click(),
  ]);
  await extensionDetails.waitForURL(`chrome://extensions/?id=${extensionId}`);
  await extensionDetails.locator("extensions-detail-view #enableToggle").waitFor();
  await extensionDetails.close();
  const runtimeContext = await requestRuntimeContext(statusPage);
  const installedName = await statusPage.evaluate(
    () => chrome.runtime.getManifest().version_name,
  );
  assert.match(
    installedName,
    new RegExp(
      `^${manifest.version.replaceAll(".", "\\.")}\\+hhr1\\.[a-f0-9]{64}$`,
    ),
  );
  const installedBuildId = installedName.split("+hhr1.")[1];
  assert.equal(
    await statusPage.locator("#extension-build").textContent(),
    `Paquete ${installedBuildId.slice(0, 12)}`,
  );
  assert.equal(
    runtimeContext?.version,
    manifest.version,
    "The MV3 message router did not report the loaded version",
  );
  assert.match(
    runtimeContext?.runtimeGeneration || "",
    /^[a-f0-9-]{20,}$/i,
    "The MV3 background runtime did not initialize its generation",
  );
  assert.equal(
    Number.isFinite(runtimeContext?.runtimeStartedAt),
    true,
    "The MV3 background runtime did not report its start time",
  );
  await statusPage.close();

  let sessionExpired = false;
  await context.route("https://fichamedico.rayensalud.cl/**", (route) => {
    if (!route.request().url().includes("/api/auth/session")) {
      return route.fulfill({
        status: 200,
        contentType: "text/html",
        headers: { "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://fichamedicoback.rayensalud.cl https://formulariosclinicosback.rayensalud.cl; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'none'" },
        body: nativeWorklistFixture(new URL(route.request().url()).pathname) || fixtureHtml,
      });
    }
    const staleTab = route.request().frame().url().includes("stale-session=1");
    return sessionExpired || staleTab
      ? route.fulfill({
          status: 401,
          contentType: "application/json",
          body: '{"ok":false}',
        })
      : route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(syntheticSession),
        });
  });
  await context.route("https://hospitalizado.rayensalud.cl/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: minimalFixtureHtml("Gestion de Camas sintetica"),
    }),
  );
  // Fail closed if a clinical request escapes the service-worker fixture.
  await context.route("https://fichamedicoback.rayensalud.cl/**", (route) =>
    route.abort(),
  );
  await context.route("http://localhost:3001/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: minimalFixtureHtml("HHR sintetico"),
    }),
  );

  const page = await context.newPage();
  page.on("pageerror", (error) =>
    runtimeErrors.push(`Rayen fixture: ${error.stack || error.message}`),
  );
  page.on("console", (message) => {
    if (message.type() === "error")
      runtimeErrors.push(`Rayen fixture: ${message.text()}`);
  });
  await page.goto(fixtureUrl);
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.hhrPrescriptionPrintState === "ready",
  );
  // Fresh profile starts in OFF by default (DEC-225): standby floating bar, zero Eloísa theme, DNR preflight disabled.
  phase("arranque por defecto en OFF");
  const defaultOffState = await page.evaluate(() => {
    const bar = document.querySelector("#hhr-clinical-operations-bar");
    const toggle = bar?.shadowRoot?.querySelector(".hhr-ops-view-toggle");
    return {
      standby: bar?.dataset.hhrOpsStandby,
      slot: bar?.dataset.hhrOpsSlot ?? null,
      checked: toggle?.getAttribute("aria-checked"),
      label: toggle?.querySelector(".view-toggle-state")?.textContent,
      fichaTheme: document.documentElement.dataset.hhrFichaTheme ?? null,
      worklistPage: document.documentElement.hasAttribute("data-hhr-worklist-page"),
      originalFlag: localStorage.getItem("hhr-eloisa-original"),
    };
  });
  assert.deepEqual(defaultOffState, {
    standby: "off",
    slot: null,
    checked: "false",
    label: "OFF",
    fichaTheme: null,
    worklistPage: false,
    originalFlag: "1",
  });
  assert.deepEqual(
    await serviceWorker.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets()),
    [],
    "En instalación nueva (default OFF) el ruleset DNR eloisa-preflight debe iniciar desactivado (DEC-225)",
  );
  // Turn ON through the real main-bar switch (which reloads the page into Compacto + DNR enabled).
  await Promise.all([
    page.waitForEvent("load"),
    page.locator("#hhr-clinical-operations-bar .hhr-ops-view-toggle").click(),
  ]);
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.hhrPrescriptionPrintState === "ready" &&
      document.documentElement.dataset.hhrFichaTheme === "compact",
  );
  assert.deepEqual(
    await serviceWorker.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets()),
    ["eloisa-preflight"],
    "Al activar ON el ruleset DNR eloisa-preflight debe habilitarse",
  );
  // Leaves the installed version as the published one: the rest of the smoke runs without the notice.
  phase("aviso de versión y barra");
  await verifyReleaseNotice(page, serviceWorker, manifest.version);

  const initialRuntime = await page.evaluate(() => {
    const bar = document.querySelector("#hhr-clinical-operations-bar");
    return {
      extensionVersion:
        document.documentElement.dataset.hhrPrescriptionPrintScript,
      operationBars: document.querySelectorAll("#hhr-clinical-operations-bar")
        .length,
      prescriptionButtons: document.querySelectorAll(
        "#hhr-prescription-print-button",
      ).length,
      indicationsButtons: document.querySelectorAll("#hhr-indications-print-button").length,
      nativeActions: document.querySelectorAll("#native-validate, #native-print").length,
      encounterId: bar?.dataset.encounterId,
      expectedModulesReady: [".brand", ".hhr-ops-view-toggle", ".hhr-ops-session"].every(
        (selector) => bar?.shadowRoot?.querySelector(selector),
      ),
      retiredModulesAbsent: [
        ".hhr-ops-antecedents",
        ".hhr-ops-recipes",
        ".hhr-ops-exams",
        ".hhr-ops-handoff",
        ".hhr-ops-vitals",
        ".hhr-ops-scores",
        ".hhr-ops-speed",
      ].every((selector) => !bar?.shadowRoot?.querySelector(selector)),
    };
  });
  assert.deepEqual(initialRuntime, {
    extensionVersion: manifest.version,
    operationBars: 1,
    prescriptionButtons: 0,
    indicationsButtons: 0,
    nativeActions: 2,
    encounterId: "141121",
    expectedModulesReady: true,
    retiredModulesAbsent: true,
  });

  await verifyCompactOperationsBar(page);
  await verifyHeaderAccountReplacement(page);
  await verifyHistoryNavigation(page);
  phase("ficha nativa");
  await verifyNativeFicha(page, serviceWorker);
  phase("impresora en Fármacos");
  await verifyChartPrinter(context, new URL(fixtureUrl).origin, serviceWorker);
  phase("informes y menús");
  await serviceWorker.evaluate(() => {
    const prev = self.fetch;
    self.__dashboardPrevFetch = prev;
    self.fetch = (input, init) => {
      try { if (new URL(String(input)).hostname === "api.open-meteo.com") return Promise.resolve(new Response("", { status: 503 })); } catch {}
      return prev(input, init);
    };
  });
  try {
    await verifyDashboard(context, new URL(fixtureUrl).origin);
  } finally {
    await serviceWorker.evaluate(() => {
      if (self.__dashboardPrevFetch) { self.fetch = self.__dashboardPrevFetch; delete self.__dashboardPrevFetch; }
    });
  }
  phase("listas nativas");
  await verifyNativeWorklists(context, new URL(fixtureUrl).origin, serviceWorker);

  await page.locator("#hhr-clinical-operations-bar .brand").click();
  const home = page.locator("#hhr-prescription-print-modal");
  assert.deepEqual(
    await home
      .locator(".hhr-center-nav-button")
      .evaluateAll((buttons) => buttons.map((button) => button.dataset.module)),
    ["recipes", "lab", "imaging", "connection"],
  );
  assert.equal(await home.getAttribute('data-active-module'), 'recipes');
  assert.equal(await home.locator('.hhr-home-grid, .hhr-home-shortcut').count(), 0);
  assert.doesNotMatch(
    await home.innerText(),
    /Entrega de turno|Signos vitales|Scores|BRADEN/i,
  );
  assert.equal(
    await home.locator(".hhr-center-header").getByRole("link", { name: /Abrir HHR/ }).count(),
    0,
  );
  await serviceWorker.evaluate(() =>
    featurePolicyRuntime.syncFromHhr({ policy: self.HhrEloisaFeaturePolicy.DEFAULT_POLICY, adminSession: true, adminPilot: false })
  );
  await home.locator(".hhr-rx-close").click();
  await page.locator("#hhr-clinical-operations-bar .brand").click();
  await home.getByRole('button', {name:'Ajustes', exact:true}).click();
  const general = home.getByRole('tab', {name:'General', exact:true});
  const speedTab = home.getByRole('tab', {name:'Velocidad de Eloísa', exact:true});
  await home.getByRole('tabpanel', {name:'General'}).waitFor();
  assert.equal(await home.getByRole('heading', {name:'Última hora'}).isVisible(), false);
  await general.press('ArrowRight');
  assert.ok(await speedTab.evaluate(tab => tab === document.activeElement && tab.getAttribute('aria-selected') === 'true'), 'Pestaña interna de velocidad con teclado (DEC-057)');
  const speed = home.getByRole('tabpanel', {name:'Velocidad de Eloísa'});
  assert.equal(await speed.locator('svg rect').count(), 60);
  assert.match(await speed.locator('.speed-own').textContent(), /^Extensión:/);
  const settingsViewport = page.viewportSize();
  for (const size of [settingsViewport, {width:390, height:720}]) {
    await page.setViewportSize(size);
    const [tabsBox, panelBox] = await Promise.all([
      home.getByRole('tablist', {name:'Ajustes de Centro HHR'}).boundingBox(), speed.boundingBox(),
    ]);
    assert.ok(tabsBox.height >= 32 && tabsBox.height <= 80 && tabsBox.y + tabsBox.height <= panelBox.y + 1,
      'Los controles de Ajustes se sitúan en su propia fila antes del panel (DEC-057)');
  }
  await page.setViewportSize(settingsViewport);
  if (process.env.RUNNER_TEMP) await home.locator('.hhr-center-dialog').screenshot({path:process.env.RUNNER_TEMP + '/ajustes-velocidad.png'});
  await speedTab.press('Home');
  assert.ok(await home.getByRole('tabpanel', {name:'General'}).isVisible());
  await serviceWorker.evaluate(() => featurePolicyRuntime.clearAdminPilot());
  for (const [module, selector] of [
    ['recipes', '.hhr-recipes-toolbar'],
    ['lab', '.hhr-request-toolbar .hhr-labreq-print'],
    ['imaging', '.hhr-request-toolbar .hhr-imaging-print'],
    ['connection', '.hhr-connection-capabilities'],
  ]) {
    await home.locator(`.hhr-center-nav-button[data-module="${module}"]`).click();
    await home.locator(selector).waitFor();
    assert.equal(await home.getAttribute('data-active-module'), module);
  }
  await home.locator('.hhr-center-nav-button[data-module="recipes"]').click();
  phase("panel uniforme y recetas");
  await verifyCenterPanel(page);
  await home.locator(".hhr-rx-close").click();
  await verifyPrescriptionFormats(page, extensionPath);

  // Mutation-heavy React screens must not duplicate controls or destabilize reinjection.
  await page.evaluate(() => {
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < 500; index += 1) {
      const node = document.createElement("span");
      node.textContent = `actualizacion-${index}`;
      fragment.appendChild(node);
    }
    document.querySelector("main")?.appendChild(fragment);
  });
  await page.waitForTimeout(250);
  assert.equal(await page.locator("#hhr-clinical-operations-bar").count(), 1);
  assert.equal(await page.locator("#hhr-prescription-print-button").count(), 0);

  await page.locator("#hhr-clinical-operations-bar .brand").click();
  await page.locator('#hhr-prescription-print-modal .hhr-center-nav-button[data-module="lab"]').click();
  const reqFlow = page.locator('#hhr-prescription-print-modal .hhr-flow-tabs [data-flow="request"]');
  if (await reqFlow.isVisible()) await reqFlow.click();
  await page
    .locator("#hhr-prescription-print-modal .hhr-labreq-print")
    .waitFor();

  phase("laboratorio");
  await verifyLabActionLayout(page, serviceWorker);
  await verifyLabWorkspace(page, serviceWorker);
  phase("flujos directos (órdenes, imágenes)");
  await verifyDirectWorkflows(page, serviceWorker);
  phase("pautas clínicas");
  await verifyClinicalChecklists(context, page, serviceWorker);

  const manualPatient = page.locator(
    '#hhr-prescription-print-modal input[name="hhr-labreq-patient-source"][value="manual"]',
  );
  await manualPatient.check();

  const longUnicodeName = "Paciente limite Rapa Nui Ñ".padEnd(190, "ā");
  const nameInput = page.locator(
    '#hhr-prescription-print-modal [data-manual="name"]',
  );
  await nameInput.fill(longUnicodeName);
  assert.equal(
    (await nameInput.inputValue()).length,
    160,
    "Manual name maxlength was bypassed",
  );
  assert.equal(
    await page
      .locator("#hhr-prescription-print-modal .hhr-labreq-count")
      .textContent(),
    "0 exámenes",
  );
  assert.equal(
    await page
      .locator("#hhr-prescription-print-modal .hhr-labreq-print")
      .isEnabled(),
    true,
    "A blank laboratory order should be printable for a named manual patient",
  );

  phase("ruta y consulta en conflicto");
  // A conflicting route/query pair must clear all patient-specific actions.
  await page.evaluate(() => {
    history.pushState(
      {},
      "",
      "/dashboard/encounter-list-nurse/141121?encId=999999",
    );
  });
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.hhrPrescriptionPrintState ===
      "operations-ready",
  );
  assert.equal(await page.locator("#hhr-prescription-print-button").count(), 0);
  assert.equal(await page.locator("#hhr-prescription-print-modal").count(), 0);
  assert.equal(
    await page
      .locator("#hhr-clinical-operations-bar")
      .getAttribute("data-encounter-id"),
    "",
  );

  phase("actualización de la extensión con páginas abiertas");
  // Updating an unpacked MV3 extension invalidates the old ISOLATED worlds while the
  // source documents and their MAIN readers survive. The new worker must recover the
  // original generation and reconnect all three pages without navigating any of them.
  let gestionCamasPage = await context.newPage();
  const hhrPage = await context.newPage();
  for (const [fixturePage, label] of [
    [gestionCamasPage, "Gestion de Camas fixture"],
    [hhrPage, "HHR fixture"],
  ]) {
    fixturePage.on("pageerror", (error) =>
      runtimeErrors.push(`${label}: ${error.message}`),
    );
    fixturePage.on("console", (message) => {
      if (message.type() === "error")
        runtimeErrors.push(`${label}: ${message.text()}`);
    });
  }
  await gestionCamasPage.goto(gestionCamasFixtureUrl);
  await hhrPage.goto(hhrFixtureUrl);
  await Promise.all([
    page.waitForFunction(
      () => document.documentElement.dataset.rayenRelay === "1",
    ),
    gestionCamasPage.waitForFunction(
      () => document.documentElement.dataset.rayenGcRelay === "1",
    ),
  ]);
  const documentSentinel = `document-${Date.now()}-${Math.random()}`;
  await Promise.all(
    [page, gestionCamasPage, hhrPage].map((fixturePage) =>
      fixturePage.evaluate((value) => {
        window.__hhrExtensionUpdateDocumentSentinel = value;
      }, documentSentinel),
    ),
  );
  await removeMainBridgeListener(context, page, "Ficha Medico");
  await removeMainBridgeListener(context, gestionCamasPage, "Gestion de Camas");

  const barBeforeUpdate = (await operationsBars(page)).active;
  // Check the handoff itself, before the delayed refresh can repair a missing bar.
  await page.evaluate(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      const bars = document.querySelectorAll("#hhr-clinical-operations-bar");
      window.__hhrBarHandoff = bars.length === 1 && bars[0].dataset.hhrUiInstance === root.dataset.hhrUiActiveInstance;
      observer.disconnect();
    });
    observer.observe(root, { attributes: true, attributeFilter: ["data-hhr-ui-active-instance"] });
  });
  const extensionsPage = await context.newPage();
  await extensionsPage.goto("chrome://extensions/");
  const developerMode = extensionsPage.locator(
    "extensions-manager extensions-toolbar #devMode",
  );
  if ((await developerMode.getAttribute("aria-pressed")) !== "true") {
    await developerMode.click();
  }
  await extensionsPage
    .locator(`extensions-item#${extensionId} #dev-reload-button`)
    .click();

  const reloadedStatusPage = await context.newPage();
  reloadedStatusPage.on("pageerror", (error) =>
    runtimeErrors.push(`reloaded status page: ${error.message}`),
  );
  const statusUrl = `chrome-extension://${extensionId}/extension-status.html`;
  const statusDeadline = Date.now() + 10_000;
  while (true) {
    try {
      await reloadedStatusPage.goto(statusUrl);
      break;
    } catch (error) {
      if (Date.now() >= statusDeadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  let recoveredHealth = null;
  const recoveryDeadline = Date.now() + 25_000;
  while (Date.now() < recoveryDeadline) {
    try {
      recoveredHealth = await readRelayHealth(reloadedStatusPage);
    } catch (_error) {
      // The first message wakes the replacement worker after runtime.reload().
    }
    if (
      recoveredHealth?.hhr?.ready === true &&
      recoveredHealth?.gestionCamas?.ready === true &&
      recoveredHealth?.fichaMedico?.bridgeGeneration ===
        recoveredHealth?.runtimeContext?.runtimeGeneration
    )
      break;
    await reloadedStatusPage.waitForTimeout(200);
  }
  const reloadedWorker = context
    .serviceWorkers()
    .find(
      (worker) =>
        worker !== serviceWorker && worker.url() === serviceWorker.url(),
    );
  assert.ok(
    reloadedWorker,
    "Chrome did not start a replacement MV3 service worker",
  );
  reloadedWorker.on("console", (message) => {
    if (message.type() === "error")
      runtimeErrors.push(`reloaded service worker: ${message.text()}`);
  });

  assert.equal(
    recoveredHealth?.runtimeContext?.runtimeGeneration,
    runtimeContext.runtimeGeneration,
    "The reloaded worker did not recover the surviving MAIN generation",
  );
  for (const [source, health] of [
    ["HHR", recoveredHealth?.hhr],
    ["Gestion de Camas", recoveredHealth?.gestionCamas],
    ["Ficha Medico", recoveredHealth?.fichaMedico],
  ]) {
    assert.equal(
      health?.bridgeGeneration,
      runtimeContext.runtimeGeneration,
      `${source} did not reconnect to the recovered generation`,
    );
    assert.notEqual(
      health?.reason,
      "outdated_tab",
      `${source} remained on the stale relay`,
    );
    assert.equal(
      health?.error,
      undefined,
      `${source} relay did not answer after reload`,
    );
  }
  assert.equal(recoveredHealth.hhr.ready, true);
  assert.equal(recoveredHealth.gestionCamas.ready, true);
  assert.equal(
    recoveredHealth.fichaMedico.ready,
    true,
    "A verified Ficha session must recover",
  );

  // The reloaded copy runs in a new isolated world: the old one, which it cannot see, leaves on its claim.
  await settledOperationsBar(page, barBeforeUpdate);
  assert.equal(await page.evaluate(() => window.__hhrBarHandoff), true,
    "The new copy must replace the operations bar before the next paint");

  const survivingDocuments = await Promise.all(
    [page, gestionCamasPage, hhrPage].map((fixturePage) =>
      fixturePage.evaluate(() => window.__hhrExtensionUpdateDocumentSentinel),
    ),
  );
  assert.deepEqual(
    survivingDocuments,
    [documentSentinel, documentSentinel, documentSentinel],
    "A source document navigated while the extension was recovering",
  );

  let hhrHealthResult = null;
  const aggregateHealthDeadline = Date.now() + 5_000;
  while (Date.now() < aggregateHealthDeadline) {
    hhrHealthResult = await requestHhrHealth(hhrPage);
    if (
      hhrHealthResult?.report?.hhr?.status === "ready" &&
      hhrHealthResult?.report?.gestionCamas?.bridgeGeneration ===
        runtimeContext.runtimeGeneration
    )
      break;
    await hhrPage.waitForTimeout(250);
  }
  assert.equal(hhrHealthResult.error, undefined);
  assert.equal(hhrHealthResult.report.buildId, artifact.buildId);
  assert.equal(
    hhrHealthResult.report.runtimeGeneration,
    runtimeContext.runtimeGeneration,
  );
  assert.equal(hhrHealthResult.report.hhr.status, "ready");
  assert.equal(
    hhrHealthResult.report.gestionCamas.bridgeGeneration,
    runtimeContext.runtimeGeneration,
  );
  assert.notEqual(hhrHealthResult.report.gestionCamas.reason, "outdated_tab");
  assert.notEqual(hhrHealthResult.report.fichaMedico.reason, "outdated_tab");
  assert.equal(hhrHealthResult.report.fichaMedico.status, "ready");

  phase("lector MAIN anterior a 0.48.115");
  // A Ficha tab opened before 0.48.115 keeps its compatible MAIN reader across the update,
  // and that reader's health carries no facility. The Camas pairing must not depend on it.
  await page.evaluate(() => {
    const post = window.postMessage.bind(window);
    window.postMessage = (message, ...rest) => {
      if (message?.type === "RAYEN_FM_SESSION_STATUS_RESULT" && message.identity) {
        const { facilityId: _previousReaderOmitsIt, ...identity } = message.identity;
        message = { ...message, identity };
      }
      return post(message, ...rest);
    };
  });
  const previousReaderHealth = await requestHhrHealth(hhrPage, { verifySessions: true });
  assert.equal(previousReaderHealth.report.fichaMedico.status, "ready");
  assert.equal(previousReaderHealth.report.fichaMedico.identity.facilityId, undefined);

  phase("verificación previa de HHR");
  // Exercise the packaged HHR → ISOLATED → MV3 preflight contract with a fresh cached
  // green report. A revoked GC connection must bypass that report and its 15-minute lease.
  sessionExpired = true;
  const signedOutFixture = await requestHhrHealth(hhrPage, { verifySessions: true });
  assert.notEqual(signedOutFixture.report.fichaMedico.status, 'ready');
  const xlsxSandbox = {};
  vm.runInNewContext(await readFile(path.join(extensionPath, "vendor/xlsx.core.min.js"), "utf8"), xlsxSandbox);
  const fixtureWorkbook = xlsxSandbox.XLSX.utils.book_new();
  xlsxSandbox.XLSX.utils.book_append_sheet(fixtureWorkbook, xlsxSandbox.XLSX.utils.aoa_to_sheet([
    ['N° Ident.', 'Nombre paciente', 'Destino de alta'], ['10000000-8', 'Paciente sintético', 'Domicilio'],
  ]), 'Altas');
  const reportBytes = Array.from(new Uint8Array(xlsxSandbox.XLSX.write(fixtureWorkbook, { type: 'array', bookType: 'biff8' })));
  await reloadedWorker.evaluate(async rawReportBytes => {
    const [sourceTab] = await chrome.tabs.query({
      url: "https://hospitalizado.rayensalud.cl/*",
    });
    const record = HhrGestionCamasSession.buildSessionRecord({
      token: "test-token-placeholder",
      apiBase: "https://hospbackend.rayensalud.cl",
      facId: "1",
    });
    await chrome.storage.session.set({
      [HhrGestionCamasSession.SESSION_STORAGE_KEY]: {
        ...record,
        sourceTabId: sourceTab.id,
        lastVerifiedAt: Date.now(),
      },
    });
    globalThis.__hhrGcProbeRequests = 0;
    globalThis.__hhrGcReportRequests = 0;
    globalThis.__hhrGcProbeAvailable = true;
    const report = new Uint8Array(rawReportBytes);
    globalThis.__hhrGcOriginalFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      if (!String(input).startsWith("https://hospbackend.rayensalud.cl/"))
        return globalThis.__hhrGcOriginalFetch(input, init);
      if (globalThis.__hhrGcReject) return Promise.resolve(new Response(null, { status: 401 }));
      if (String(input).includes('/report/')) {
        globalThis.__hhrGcReportRequests += 1;
        return Promise.resolve(new Response(report));
      }
      globalThis.__hhrGcProbeRequests += 1;
      return Promise.resolve(
        new Response("[]", {
          status: globalThis.__hhrGcProbeAvailable ? 200 : 503,
        }),
      );
    };
  }, reportBytes);
  await context.route("https://hospbackend.rayensalud.cl/**", route =>
    route.fulfill({ body: "[]", headers: {
      "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization",
    } }));
  await gestionCamasPage.evaluate(() => {
    localStorage.setItem('FAC_ID', '1');
    window.envConfig = { environment: { api_app: 'https://hospbackend.rayensalud.cl' } };
    return fetch('https://hospbackend.rayensalud.cl/synthetic', {
      headers: { Authorization: 'test-token-placeholder' },
    }).then(response => {
      if (!response.ok) throw new Error('The GC fixture could not establish its session.');
    });
  });
  try {
    const requestReport = () => hhrPage.evaluate(() => new Promise((resolve, reject) => {
      const reqId = 'synthetic-background-egresos-' + crypto.randomUUID();
      const timeout = setTimeout(() => {
        window.removeEventListener('message', receive);
        reject(new Error('HHR did not receive the GC report'));
      }, 10000);
      const receive = event => {
        if (event.origin !== window.location.origin || event.data?.type !== 'HHR_RAYEN_EGRESO_REPORT_RESULT' ||
            event.data.reqId !== reqId) return;
        window.removeEventListener('message', receive);
        clearTimeout(timeout);
        resolve(event.data);
      };
      window.addEventListener('message', receive);
      window.postMessage({
        type:'HHR_RAYEN_EGRESO_REPORT_REQUEST', reqId, dateStart:'2026-07-24', dateEnd:'2026-07-25',
      }, location.origin);
    }));
    const signedOutFichaReport = await requestReport();
    assert.equal(signedOutFichaReport.ok, false);
    assert.equal(await reloadedWorker.evaluate(() => globalThis.__hhrGcReportRequests), 0);
    sessionExpired = false;
    syntheticSession.session.facilityId = '9';
    const differentFacility = await requestHhrHealth(hhrPage, { verifySessions: true });
    assert.equal(differentFacility.report.gestionCamas.status, 'stale');
    assert.equal((await requestReport()).ok, false);
    assert.equal(await reloadedWorker.evaluate(() => globalThis.__hhrGcReportRequests), 0);
    await gestionCamasPage.goto('https://hospitalizado.rayensalud.cl/#/authenticate/login');
    assert.equal(await reloadedStatusPage.evaluate(async () => {
      const key = 'hhrGestionCamasSessionV1';
      return (await chrome.storage.session.get(key))[key]?.fichaScope;
    }), undefined, 'The original Camas session must be unbound before the first authenticated pairing');
    syntheticSession.session.facilityId = '1';
    assert.equal((await requestReport()).ok, false);
    assert.equal(await reloadedStatusPage.evaluate(async () => {
      const key = 'hhrGestionCamasSessionV1';
      return (await chrome.storage.session.get(key))[key]?.fichaScope;
    }), undefined);
    assert.equal(await reloadedWorker.evaluate(() => globalThis.__hhrGcReportRequests), 0);
    await gestionCamasPage.goto(gestionCamasFixtureUrl);
    // Health and the egresos download decide the pairing the same way: both ready, or neither.
    const pairedHealth = await requestHhrHealth(hhrPage, { verifySessions: true });
    assert.equal(pairedHealth.report.gestionCamas.status, "ready");
    const pairedReport = await requestReport();
    assert.equal(pairedReport.ok, true, "Health said Camas was ready but the egresos download refused it");
    assert.equal(await reloadedStatusPage.evaluate(async () => {
      const key = 'hhrGestionCamasSessionV1';
      return (await chrome.storage.session.get(key))[key]?.fichaScope;
    }), '1:2:3');
    const verifiedHealth = await requestHhrHealth(hhrPage, {
      verifySessions: true,
    });
    assert.equal(verifiedHealth.report.syncPreflight, true);
    assert.ok(
      verifiedHealth.report.capabilities.includes(
        "sync-preflight-verification",
      ),
    );
    assert.equal(verifiedHealth.report.fichaMedico.status, "ready");
    assert.equal(verifiedHealth.report.gestionCamas.status, "ready");
    const verifiedRequests = await reloadedWorker.evaluate(
      () => globalThis.__hhrGcProbeRequests,
    );
    assert.ok(
      verifiedRequests >= 1,
      "An action preflight did not verify GC remotely",
    );

    await reloadedWorker.evaluate(() => {
      globalThis.__hhrGcProbeAvailable = false;
    });
    const cachedGreen = await requestHhrHealth(hhrPage);
    assert.equal(cachedGreen.report.gestionCamas.status, "ready");
    assert.equal(
      cachedGreen.report.syncPreflight,
      false,
      "A passive reply reused the action acknowledgment",
    );
    assert.equal(
      await reloadedWorker.evaluate(() => globalThis.__hhrGcProbeRequests),
      verifiedRequests,
    );

    const rejectedPreflight = await requestHhrHealth(hhrPage, {
      verifySessions: true,
    });
    assert.equal(rejectedPreflight.report.syncPreflight, true);
    assert.equal(rejectedPreflight.report.fichaMedico.status, "ready");
    assert.equal(rejectedPreflight.report.gestionCamas.status, "stale");
    assert.ok(
      (await reloadedWorker.evaluate(() => globalThis.__hhrGcProbeRequests)) >
        verifiedRequests,
      "The action preflight trusted the cached green session instead of checking the backend",
    );
    const blockedPassive = await requestHhrHealth(hhrPage);
    assert.equal(blockedPassive.report.gestionCamas.status, "stale");
    assert.equal(blockedPassive.report.syncPreflight, false);

    const persistedVerification = await reloadedStatusPage.evaluate(
      async () => {
        const key = "hhrGestionCamasSessionV1";
        const record = (await chrome.storage.session.get(key))[key];
        return {
          lastVerifiedAt: record?.lastVerifiedAt,
          epoch: record?.verificationEpoch,
        };
      },
    );
    assert.equal(
      persistedVerification.lastVerifiedAt,
      null,
      "A failed action probe retained its green lease in canonical session storage",
    );
    assert.ok(
      Number.isSafeInteger(persistedVerification.epoch) &&
        persistedVerification.epoch > 0,
    );

    await reloadedWorker.evaluate(() => {
      globalThis.__hhrGcProbeAvailable = true;
    });
    const recoveredPreflight = await requestHhrHealth(hhrPage, {
      verifySessions: true,
    });
    assert.equal(recoveredPreflight.report.syncPreflight, true);
    assert.equal(recoveredPreflight.report.fichaMedico.status, "ready");
    assert.equal(recoveredPreflight.report.gestionCamas.status, "ready");
    syntheticSession.session.healthCarePractitionerId = '99';
    const differentProfessionalWhileOpen = await requestHhrHealth(hhrPage, { verifySessions: true });
    assert.equal(differentProfessionalWhileOpen.report.gestionCamas.status, 'stale');
    assert.equal((await requestReport()).ok, false);
    assert.equal(await reloadedWorker.evaluate(() => globalThis.__hhrGcReportRequests), 1);
    syntheticSession.session.healthCarePractitionerId = '2';

    await gestionCamasPage.close();
    const noCamas = await requestHhrHealth(hhrPage, { verifySessions: true });
    assert.equal(noCamas.report.gestionCamas.status, "ready", "A verified GC session must survive closing its tab");
    assert.equal(noCamas.report.gestionCamas.usingBackgroundSession, true);
    const signedOutCamas = await context.newPage();
    await signedOutCamas.goto('https://hospitalizado.rayensalud.cl/#/authenticate/login');
    const withUnrelatedCamas = await requestHhrHealth(hhrPage, { verifySessions: true });
    assert.equal(withUnrelatedCamas.report.gestionCamas.usingBackgroundSession, true);
    await signedOutCamas.close();

    const report = await requestReport();
    assert.equal(report.error, undefined);
    assert.equal(report.rows?.length, 1);
    assert.equal(report.rows[0].patientName, 'Paciente sintético');

    syntheticSession.session.healthCarePractitionerId = '99';
    const rejectedReport = await requestReport();
    assert.equal(rejectedReport.ok, false);
    assert.deepEqual(rejectedReport.rows, []);
    assert.equal(await reloadedWorker.evaluate(() => globalThis.__hhrGcReportRequests), 2);
    const differentProfessional = await requestHhrHealth(hhrPage, { verifySessions: true });
    assert.equal(differentProfessional.report.fichaMedico.identity.practitionerId, '99');
    assert.equal(differentProfessional.report.gestionCamas.status, "stale");
    syntheticSession.session.healthCarePractitionerId = '2';

    await reloadedWorker.evaluate(() => { globalThis.__hhrGcReject = true; });
    const revoked = await requestHhrHealth(hhrPage, { verifySessions: true });
    assert.equal(revoked.report.gestionCamas.reason, "session_expired");
    assert.equal(await reloadedStatusPage.evaluate(async () => {
      const key = 'hhrGestionCamasSessionV1';
      return Boolean((await chrome.storage.session.get(key))[key]);
    }), false);
    gestionCamasPage = await context.newPage();
    await gestionCamasPage.goto(gestionCamasFixtureUrl);
    await gestionCamasPage.evaluate(value => { window.__hhrExtensionUpdateDocumentSentinel = value; }, documentSentinel);
    console.log('[camas] lectura de egresos con la pestaña cerrada, cambio de profesional y rechazo HTTP 401 verificados');
    console.log(
      "[preflight] cached green bypassed, disconnected GC blocked, verified recovery ready",
    );
  } finally {
    await reloadedWorker.evaluate(async () => {
      await chrome.storage.session.remove(
        HhrGestionCamasSession.SESSION_STORAGE_KEY,
      );
      globalThis.fetch = globalThis.__hhrGcOriginalFetch;
      delete globalThis.__hhrGcOriginalFetch;
      delete globalThis.__hhrGcReject;
    });
  }

  // Published sites must receive the real manifest-declared content scripts too.
  // Fulfill all page traffic locally: never contact the deployed clinical application.
  for (const origin of [
    ...["localhost", "127.0.0.1"].flatMap((host) =>
      Array.from(
        { length: 21 },
        (_, index) => `http://${host}:${3000 + index}`,
      ),
    ),
    "https://hhr-hospitalizados.app",
    "https://testinghhr.netlify.app",
    "https://hhr-entorno-prueba.netlify.app",
    ...["testinghhr", "hhr-entorno-prueba"].flatMap((site) => [
      `https://deploy-preview-992--${site}.netlify.app`,
      `https://feature-origins--${site}.netlify.app`,
      `https://0123456789abcdef01234567--${site}.netlify.app`,
    ]),
  ]) {
    await context.route(`${origin}/**`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        body: minimalFixtureHtml("HHR publicado sintetico"),
      }),
    );
    const publishedPage = await context.newPage();
    try {
      await publishedPage.goto(`${origin}/census`);
      const health = await requestHhrHealth(publishedPage);
      assert.equal(
        health.error,
        undefined,
        `${origin} health bridge did not respond`,
      );
      assert.equal(health.report.version, manifest.version);
      assert.equal(health.report.hhr.status, "ready");
      const flow = await requestInvalidPatientFlow(publishedPage);
      assert.match(flow.error || "", /episodio clínico no es válido/);
    } finally {
      await publishedPage.close();
    }
  }

  for (const origin of [
    "http://localhost:2999",
    "http://localhost:3021",
    "http://127.0.0.1:3021",
    "https://unrelated.netlify.app",
    "https://deploy-preview-992--unrelated.netlify.app",
    "https://deploy-preview-992--testinghhr-evil.netlify.app",
  ]) {
    await context.route(`${origin}/**`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        body: minimalFixtureHtml("Origen no HHR"),
      }),
    );
    const unrelatedPage = await context.newPage();
    try {
      await unrelatedPage.goto(`${origin}/census`);
      const answered = await reloadedStatusPage.evaluate(async (url) => {
        const tab = (await chrome.tabs.query({})).find(
          (candidate) => candidate.url === url,
        );
        if (!Number.isInteger(tab?.id))
          throw new Error("Missing negative origin fixture tab");
        try {
          await chrome.tabs.sendMessage(tab.id, {
            type: "RAYEN_EXTENSION_RELAY_PING",
          });
          return true;
        } catch {
          return false;
        }
      }, `${origin}/census`);
      assert.equal(
        answered,
        false,
        `${origin} installed an unauthorized HHR relay`,
      );
    } finally {
      await unrelatedPage.close();
    }
  }
  console.log(
    "[origins] 51 approved HHR origins connected; six unrelated origins have no relay",
  );

  // A green relay is insufficient: exercise the entire data path through HHR's page bridge,
  // the replacement MV3 worker, the surviving Ficha session, and all three clinical readers.
  await installSyntheticClinicalBackend(reloadedWorker);
  const syntheticClinicalDate = await reloadedWorker.evaluate(() =>
    HhrClinicalDayRuntime.clinicalDayAt(new Date()),
  );
  assert.match(syntheticClinicalDate || "", /^20\d\d-\d\d-\d\d$/);
  const unauthorizedBundle = await requestClinicalBundle(
    hhrPage,
    syntheticClinicalDate,
  );
  assert.match(unauthorizedBundle.forms?.error || "", /no fueron autorizadas/);
  const unauthorizedBalance = await requestFluidBalance(
    hhrPage,
    syntheticClinicalDate,
  );
  assert.equal(unauthorizedBalance.errorCode, "episode_not_authorized");
  assert.equal(unauthorizedBalance.entries, undefined);
  assert.equal(
    await reloadedWorker.evaluate(() =>
      globalThis.__hhrSyntheticClinicalRequests.some((url) =>
        url.includes("/encounterFormEntry/"),
      ),
    ),
    false,
    "Unauthorized scales must not reach the clinical backend",
  );
  await reloadedWorker.evaluate(async (url) => {
    const [tab] = await chrome.tabs.query({ url });
    if (!tab) throw new Error("Synthetic HHR tab is unavailable");
    await patientFlowRuntime.authorizeSnapshotResponse(
      { tab, url, origin: new URL(url).origin },
      Promise.resolve({
        snapshot: { encounters: [{ encounterId: "141121" }] },
      }),
    );
  }, hhrFixtureUrl);
  const clinicalBundle = await requestClinicalBundle(
    hhrPage,
    syntheticClinicalDate,
  );
  assert.equal(clinicalBundle.error, undefined);
  for (const section of ["devices", "history", "forms"]) {
    assert.equal(
      clinicalBundle[section]?.error,
      undefined,
      `${section} was not readable`,
    );
  }
  assert.equal(clinicalBundle.devices?.source, "json");
  assert.ok(Array.isArray(clinicalBundle.devices?.entries));
  assert.ok(Array.isArray(clinicalBundle.history?.events));
  assert.ok(Array.isArray(clinicalBundle.forms?.forms));
  assert.equal(
    await reloadedWorker.evaluate(() =>
      globalThis.__hhrSyntheticClinicalRequests.some((url) =>
        url.includes("/inputOutputHydricBalanceEntry/"),
      ),
    ),
    false,
    "The four-section bridge must not issue a discarded fluid balance request",
  );
  const fluidBalance = await requestFluidBalance(hhrPage, syntheticClinicalDate);
  assert.equal(fluidBalance.error, undefined);
  assert.equal(fluidBalance.censusDate, syntheticClinicalDate);
  assert.deepEqual(fluidBalance.entries, [
    {
      id: 1,
      regDatetime: "2026-01-01T12:00:00Z",
      hydBalName: "Oral",
      hydBalType: "IN",
      inputQuantity: 200,
    },
  ]);
  const backendRequests = await reloadedWorker.evaluate(
    () => globalThis.__hhrSyntheticClinicalRequests || [],
  );
  assert.ok(
    backendRequests.some((url) => url.includes("/invasiveDeviceEntry/")),
  );
  assert.ok(
    backendRequests.some((url) =>
      url.includes("/getPatientEncounterHistoryReportServer/"),
    ),
  );
  assert.ok(
    backendRequests.some((url) => url.includes("/encounterFormEntry/")),
  );

  const dauPreflight = await reloadedWorker.evaluate(async (url) => {
    const [tab] = await chrome.tabs.query({ url });
    const sender = { tab, url, origin: new URL(url).origin };
    const before = globalThis.__hhrSyntheticClinicalRequests.length;
    const result = await runtimeMessageRoutes[
      RUNTIME_MESSAGES.CLINICAL_ANTECEDENTS_REQUEST
    ].handle(
      { encId: "141121", operation: "dau", entryId: "Primaria:8" },
      sender,
    );
    const unchanged =
      globalThis.__hhrSyntheticClinicalRequests.length === before;
    await urgencyAuth.revoke(sender);
    return {
      loginPrepared: Boolean(result?.auth?.flowId),
      noClinicalReads: unchanged,
      opened: result.opened === true,
    };
  }, hhrFixtureUrl);
  assert.deepEqual(dauPreflight, {
    loginPrepared: true,
    noClinicalReads: true,
    opened: false,
  });

  // Live MV3 Pabellón smoke: real chrome.runtime.sendMessage from Ficha + HHR tabs through createRuntimeRouter.
  const pabellonSmoke = await reloadedStatusPage.evaluate(async (hhrUrl) => {
    const [fichaTab] = await chrome.tabs.query({
      url: "https://fichamedico.rayensalud.cl/*",
    });
    const [hhrTab] = await chrome.tabs.query({ url: hhrUrl });
    if (!fichaTab?.id || !fichaTab?.url || !hhrTab?.id) {
      throw new Error("Missing Ficha/HHR tab for Pabellon smoke");
    }
    const encMatch = fichaTab.url.match(/\/encounter-list(?:-nurse)?\/(\d+)/);
    const encId = encMatch ? encMatch[1] : "141121";
    const sendFromTab = async (tabId, payload) => {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId, allFrames: false },
        world: "ISOLATED",
        args: [payload],
        func: (msg) => chrome.runtime.sendMessage(msg),
      });
      return result;
    };
    const msgType = "RAYEN_SURGICAL_PROTOCOL_REQUEST";
    const disconnected = await sendFromTab(fichaTab.id, { type: msgType, action: "list", encId });
    const deniedOtherEpisode = await sendFromTab(fichaTab.id, { type: msgType, action: "list", encId: "999999" });
    const deniedOtherDisconnect = await sendFromTab(fichaTab.id, { type: msgType, action: "disconnect", encId: "999999" });
    const deniedFromHhr = await sendFromTab(hhrTab.id, { type: msgType, action: "list", encId });
    const begun = await sendFromTab(fichaTab.id, { type: msgType, action: "begin-login", encId });
    const closed = await sendFromTab(fichaTab.id, { type: msgType, action: "disconnect", encId });
    return {
      disconnectedOk: disconnected?.ok === true && disconnected?.connected === false,
      deniedOtherEpisode: deniedOtherEpisode?.ok === false,
      deniedOtherDisconnect: deniedOtherDisconnect?.ok === false,
      deniedFromHhr: deniedFromHhr?.ok !== true && deniedFromHhr?.code === "SOURCE_NOT_ALLOWED",
      loginUrlValid: Boolean(begun?.ok && String(begun?.url || "").includes("pabellon-login.html?flow=")),
      closedOk: closed?.ok === true && closed?.connected === false,
    };
  }, hhrFixtureUrl);
  assert.deepEqual(pabellonSmoke, {
    disconnectedOk: true,
    deniedOtherEpisode: true,
    deniedOtherDisconnect: true,
    deniedFromHhr: true,
    loginUrlValid: true,
    closedOk: true,
  });
  console.log("[pabellón] MV3 IPC router, exact chart episode guards, HHR source block and login flow verified");
  console.log(
    "[DAU] missing native session prompts for login before any HCC clinical read",
  );

  const revocation = await reloadedWorker.evaluate(async (url) => {
    const [tab] = await chrome.tabs.query({ url });
    const sender = { tab, url, origin: new URL(url).origin };
    await patientFlowRuntime.authorizationReady;
    patientFlowRuntime.authorizeVerifiedEncounter(sender, "141121");
    const before = patientFlowRuntime.isAuthorized(sender, "141121");
    const original = urgencyAuth.revoke;
    let failed = false;
    try {
      urgencyAuth.revoke = async () => {
        throw new Error("Synthetic native cleanup failure");
      };
      try {
        await runtimeMessageRoutes[RUNTIME_MESSAGES.HHR_SESSION_CHANGED].handle(
          {},
          sender,
        );
      } catch {
        failed = true;
      }
      return {
        before,
        after: patientFlowRuntime.isAuthorized(sender, "141121"),
        failed,
      };
    } finally {
      urgencyAuth.revoke = original;
      await patientFlowRuntime.authorizeSnapshotResponse(
        sender,
        Promise.resolve({
          snapshot: { encounters: [{ encounterId: "141121" }] },
        }),
      );
    }
  }, hhrFixtureUrl);
  assert.deepEqual(
    revocation,
    { before: true, after: false, failed: true },
    "Native cleanup failure must not prevent clinical authorization revocation",
  );

  // A tab with a closed session must not displace another usable Ficha tab.
  const staleFichaPage = await context.newPage();
  await staleFichaPage.goto(`${fixtureUrl}?stale-session=1`);
  await staleFichaPage.waitForFunction(
    () => document.documentElement.dataset.rayenRelay === "1",
  );
  const multiTabHealth = await readRelayHealth(reloadedStatusPage);
  assert.equal(multiTabHealth.fichaMedico.ready, true);
  const multiTabBundle = await requestClinicalBundle(
    hhrPage,
    syntheticClinicalDate,
  );
  assert.equal(multiTabBundle.devices?.error, undefined);
  assert.equal(multiTabBundle.history?.error, undefined);
  assert.equal(multiTabBundle.forms?.error, undefined);

  // A verified session alone cannot establish clinical availability. Model the observed
  // "green connection, no clinical data" failure, then recover without reloading tabs.
  await reloadedWorker.evaluate(() => {
    globalThis.__hhrSyntheticBackendMode = "http-503";
  });
  const unavailableBundle = await requestClinicalBundle(
    hhrPage,
    syntheticClinicalDate,
  );
  for (const section of ["devices", "history", "forms"]) {
    assert.ok(
      unavailableBundle[section]?.error,
      `${section} must fail explicitly on HTTP 503`,
    );
  }
  const greenDuringOutage = await readRelayHealth(reloadedStatusPage);
  assert.equal(greenDuringOutage.fichaMedico.ready, true);
  await reloadedWorker.evaluate(() => {
    globalThis.__hhrSyntheticBackendMode = "ok";
  });
  const recoveredBundle = await requestClinicalBundle(
    hhrPage,
    syntheticClinicalDate,
  );
  for (const section of ["devices", "history", "forms"]) {
    assert.equal(
      recoveredBundle[section]?.error,
      undefined,
      `${section} did not recover`,
    );
  }

  sessionExpired = true;
  const expiredHealth = await readRelayHealth(reloadedStatusPage);
  assert.equal(expiredHealth.fichaMedico.ready, false);
  const expiredPreflight = await requestHhrHealth(hhrPage, {
    verifySessions: true,
  });
  assert.equal(expiredPreflight.report.syncPreflight, true);
  assert.notEqual(expiredPreflight.report.fichaMedico.status, "ready");
  const expiredBundle = await requestClinicalBundle(
    hhrPage,
    syntheticClinicalDate,
  );
  for (const section of ["devices", "history", "forms"]) {
    assert.ok(
      expiredBundle[section]?.error,
      `${section} must reject an expired session`,
    );
  }
  sessionExpired = false;
  const renewedHealth = await readRelayHealth(reloadedStatusPage);
  assert.equal(renewedHealth.fichaMedico.ready, true);
  const renewedBundle = await requestClinicalBundle(
    hhrPage,
    syntheticClinicalDate,
  );
  for (const section of ["devices", "history", "forms"]) {
    assert.equal(
      renewedBundle[section]?.error,
      undefined,
      `${section} did not read after session renewal`,
    );
  }
  await staleFichaPage.close();

  // An already-open compatible MAIN reader may predate the new bridge probe. Re-injecting
  // the current MAIN entry must add that probe while retaining the existing reader/session.
  const removedMainProbe = await page.evaluate(() => {
    const key = "__hhrFichaMainPingListenerV1";
    const listener = window[key];
    if (typeof listener !== "function") return false;
    window.removeEventListener("message", listener);
    delete window[key];
    return true;
  });
  assert.equal(
    removedMainProbe,
    true,
    "Could not simulate a compatible pre-probe MAIN reader",
  );
  const fichaMainFiles = manifest.content_scripts.find(
    (entry) =>
      entry.world === "MAIN" && entry.js.includes("fichamedico/inject-fichamedico.js"),
  )?.js;
  assert.ok(fichaMainFiles, "Ficha MAIN manifest entry is missing");
  await reloadedStatusPage.evaluate(async (files) => {
    const [tab] = await chrome.tabs.query({
      url: "https://fichamedico.rayensalud.cl/*",
    });
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: "MAIN",
      files,
    });
  }, fichaMainFiles);
  const upgradedMain = await readRelayHealth(reloadedStatusPage);
  assert.equal(
    upgradedMain.fichaMedico.ready,
    true,
    "A compatible older MAIN reader did not gain the probe after reinjection",
  );

  // Repeat the idle → resumed-tab path. The optional delay supports a real multi-minute
  // local soak without adding four minutes to every CI run.
  for (let cycle = 1; cycle <= 2; cycle += 1) {
    if (cycle === 2) {
      // A live ISOLATED listener can mask a missing MAIN listener. The next tab activation
      // must discover and restore that inner reader rather than trusting the outer relay.
      await removeMainBridgeListener(context, page, "Ficha Medico after idle");
    }
    await terminateWorker(context, reloadedStatusPage, extensionId);
    if (idleDelayMs)
      await new Promise((resolve) => setTimeout(resolve, idleDelayMs));
    // Resume actual tab use after the pause, rather than waking the worker only from its
    // extension page. These activations exercise the restored-tab repair listener too.
    await page.bringToFront();
    await gestionCamasPage.bringToFront();
    await hhrPage.bringToFront();
    let resumedHealth;
    let lastResumeError;
    // Match HHR's bounded pre-sync health budget under a busy test runner.
    const resumeStartedAt = Date.now();
    const resumeDeadline = resumeStartedAt + 25_000;
    while (Date.now() < resumeDeadline) {
      try {
        resumedHealth = await readRelayHealth(reloadedStatusPage);
        if (
          resumedHealth?.fichaMedico?.ready &&
          resumedHealth?.gestionCamas?.ready &&
          resumedHealth?.hhr?.ready
        )
          break;
      } catch (error) {
        // Chrome may still be registering the replacement worker.
        lastResumeError = String(error);
      }
      await reloadedStatusPage.waitForTimeout(150);
    }
    const resumeDiagnostic = JSON.stringify({
      runtimeGeneration: resumedHealth?.runtimeContext?.runtimeGeneration,
      fichaMedico: resumedHealth?.fichaMedico,
      gestionCamas: resumedHealth?.gestionCamas,
      hhr: resumedHealth?.hhr,
      lastResumeError,
    });
    if (resumedHealth?.fichaMedico?.ready !== true) {
      const directReader = await diagnoseFichaReader(page).catch((error) => ({
        error: String(error),
      }));
      console.error(
        `[idle] cycle ${cycle} MAIN diagnostic: ${JSON.stringify(directReader)}`,
      );
    }
    assert.equal(
      resumedHealth?.fichaMedico?.ready,
      true,
      `Ficha did not resume in cycle ${cycle}: ${resumeDiagnostic}`,
    );
    assert.equal(
      resumedHealth?.gestionCamas?.ready,
      true,
      `Camas did not resume in cycle ${cycle}`,
    );
    assert.equal(
      resumedHealth?.hhr?.ready,
      true,
      `HHR did not resume in cycle ${cycle}`,
    );
    assert.equal(
      resumedHealth.runtimeContext.runtimeGeneration,
      runtimeContext.runtimeGeneration,
    );
    console.log(
      `[idle] cycle ${cycle}: three relays ready in ${Date.now() - resumeStartedAt} ms`,
    );
    assert.equal(
      await page.locator("#hhr-clinical-operations-bar").count(),
      1,
      `Ficha controls duplicated after idle cycle ${cycle}`,
    );
    // A runtime-context answer proves the worker woke; Playwright versions before its
    // MV3 target-reuse fix retain a stale Worker handle after CDP terminates that target.
    const resumedPageHealth = await requestHhrHealth(hhrPage);
    assert.equal(resumedPageHealth.report?.hhr?.status, "ready");
    const resumedPageRoute = await requestInvalidPatientFlow(hhrPage);
    assert.match(resumedPageRoute.error || "", /episodio clínico no es válido/);
    assert.deepEqual(
      await Promise.all(
        [page, gestionCamasPage, hhrPage].map((fixturePage) =>
          fixturePage.evaluate(
            () => window.__hhrExtensionUpdateDocumentSentinel,
          ),
        ),
      ),
      [documentSentinel, documentSentinel, documentSentinel],
    );
  }

  // A lost probe listener is different from a retained reader that answered but could not
  // prove compatibility. Activation must reinstall the probe instead of failing closed.
  const removedFichaProbe = await page.evaluate(() => {
    const key = "__hhrFichaMainPingListenerV1";
    const listener = window[key];
    if (typeof listener !== "function") return false;
    window.removeEventListener("message", listener);
    delete window[key];
    return true;
  });
  assert.equal(
    removedFichaProbe,
    true,
    "Could not simulate a lost Ficha MAIN probe",
  );
  await page.bringToFront();
  let repairedFichaProbe;
  const probeDeadline = Date.now() + 15_000;
  while (Date.now() < probeDeadline) {
    repairedFichaProbe = await reloadedStatusPage.evaluate(async () => {
      const [tab] = await chrome.tabs.query({
        url: "https://fichamedico.rayensalud.cl/*",
      });
      return chrome.tabs.sendMessage(tab.id, {
        type: "RAYEN_EXTENSION_MAIN_PING",
      });
    });
    if (repairedFichaProbe?.mainReady === true) break;
    await reloadedStatusPage.waitForTimeout(250);
  }
  assert.equal(
    repairedFichaProbe?.mainReady,
    true,
    "Activation did not reinstall a missing Ficha MAIN probe",
  );
  assert.equal(
    await page.evaluate(() => window.__hhrExtensionUpdateDocumentSentinel),
    documentSentinel,
    "Ficha document reloaded while repairing its probe",
  );

  // Other listeners may survive in ISOLATED even when the GC health receiver disappears.
  // In that case tabs.sendMessage can resolve without a health response instead of throwing.
  const removedGcReceiver = await reloadedStatusPage.evaluate(async () => {
    const [tab] = await chrome.tabs.query({
      url: "https://hospitalizado.rayensalud.cl/*",
    });
    if (!Number.isInteger(tab?.id)) return false;
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const relay = globalThis.__hhrGestionCamasRelayInstalled;
        if (!relay?.runtimeListener) return false;
        chrome.runtime.onMessage.removeListener(relay.runtimeListener);
        return true;
      },
    });
    return results.some((result) => result.result === true);
  });
  assert.equal(
    removedGcReceiver,
    true,
    "Could not simulate an orphaned GC health receiver",
  );
  await reloadedStatusPage.waitForTimeout(3_100); // health cache TTL
  const repairedGcHealth = await reloadedStatusPage.evaluate(() =>
    chrome.runtime.sendMessage({ type: "RAYEN_EXTENSION_HEALTH_REQUEST" }),
  );
  assert.equal(
    repairedGcHealth.gestionCamas.bridgeGeneration,
    runtimeContext.runtimeGeneration,
    "GC did not repair its missing health receiver without foregrounding the tab",
  );
  const relayHealthAfterRepair = await readRelayHealth(reloadedStatusPage);
  assert.equal(relayHealthAfterRepair.gestionCamas.ready, true);
  const invalidPatientFlow = await requestInvalidPatientFlow(hhrPage);
  assert.equal(invalidPatientFlow.base64, "");
  assert.match(
    invalidPatientFlow.error,
    /episodio clínico no es válido/,
    "The reloaded HHR document did not recover its patient-flow helper",
  );
  // A new probe must not certify an incompatible retained MAIN reader merely because
  // that reader exposes a reactivation function.
  await removeMainBridgeListener(
    context,
    page,
    "incompatible Ficha MAIN reader",
  );
  await page.evaluate(() => {
    const incompatibleReader = (event) => {
      if (
        event.source !== window ||
        event.origin !== window.location.origin ||
        event.data?.type !== "RAYEN_FM_SESSION_STATUS_REQUEST"
      )
        return;
      window.postMessage(
        {
          type: "RAYEN_FM_SESSION_STATUS_RESULT",
          reqId: event.data.reqId,
          bridgeProtocolVersion: 0,
          bridgeGeneration: window.__hhrExtensionRuntimeGenerationV1__,
          ready: false,
        },
        window.location.origin,
      );
    };
    window.__rayenBridgeInjected = {
      reactivate: () => {
        window.removeEventListener("message", incompatibleReader);
        window.addEventListener("message", incompatibleReader);
      },
    };
    // A persistent marker from an older injection must not certify this reader.
    window.__hhrFichaMainReaderProtocolV1 = {
      reader: window.__rayenBridgeInjected,
      protocolVersion: 1,
    };
  });
  await reloadedStatusPage.evaluate(async (files) => {
    const [tab] = await chrome.tabs.query({
      url: "https://fichamedico.rayensalud.cl/*",
    });
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: "MAIN",
      files,
    });
  }, fichaMainFiles);
  const incompatibleProbe = await reloadedStatusPage.evaluate(async () => {
    const [tab] = await chrome.tabs.query({
      url: "https://fichamedico.rayensalud.cl/*",
    });
    return chrome.tabs.sendMessage(tab.id, {
      type: "RAYEN_EXTENSION_MAIN_PING",
    });
  });
  assert.equal(
    incompatibleProbe?.mainReady,
    false,
    "The new probe falsely certified an incompatible retained MAIN reader",
  );
  assert.equal(incompatibleProbe?.reason, "incompatible_reader");
  await reloadedStatusPage.close();
  await extensionsPage.close();

  const unexpectedRuntimeErrors = runtimeErrors.filter(
    (error) =>
      !error.endsWith(
        "Failed to load resource: the server responded with a status of 401 (Unauthorized)",
      ),
  );
  assert.deepEqual(
    unexpectedRuntimeErrors,
    [],
    `Unexpected runtime errors:\n${unexpectedRuntimeErrors.join("\n")}`,
  );
  console.log(
    `Rayen extension runtime smoke passed (MV3 v${manifest.version}, update recovery, live clinical bridge simulation, reinjection, limits, route isolation).`,
  );
} finally {
  await context.close();
  await rm(packageDirectory, { recursive: true, force: true });
}
