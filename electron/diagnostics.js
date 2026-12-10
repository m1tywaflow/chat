/* eslint-disable @typescript-eslint/no-require-imports -- Electron loads this module from its CommonJS main process. */
const { appendFileSync, mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const WINDOW_SAMPLE = `({
  readyState: document.readyState,
  hasSection: Boolean(document.querySelector('section')),
  hasFatalOverlay: Boolean(document.getElementById('__fatal_error_overlay')),
  bodyChildren: document.body?.childElementCount ?? 0,
  viewport: [innerWidth, innerHeight]
})`;

function safeMessage(message) {
  return String(message)
    .replace(/(https?:\/\/[^\s"'?#]+)[?#][^\s"']*/g, "$1")
    .slice(0, 1500);
}

function createDiagnostics(app, directory) {
  const logPath = join(directory, "Nexo-diagnostics.log");
  try {
    mkdirSync(directory, { recursive: true });
    writeFileSync(logPath, "");
  } catch (error) {
    console.error("Could not initialize Nexo diagnostics", error);
  }

  function record(event, details = {}) {
    try {
      appendFileSync(logPath, `${new Date().toISOString()} ${event} ${JSON.stringify(details)}\n`);
    } catch (error) {
      console.error("Could not write Nexo diagnostics", error);
    }
  }

  record("startup", {
    app: app.getVersion(),
    electron: process.versions.electron,
    chromium: process.versions.chrome,
    system: process.getSystemVersion?.(),
    architecture: process.arch,
  });
  app.on("child-process-gone", (_event, { type, reason, exitCode }) => {
    record("child-process-gone", { type, reason, exitCode });
  });

  function watch(contents) {
    for (const event of ["did-finish-load", "unresponsive", "responsive"]) {
      contents.on(event, () => record(event));
    }
    contents.on("did-fail-load", (_event, code, description, _url, isMainFrame) => {
      record("did-fail-load", { code, description, isMainFrame });
    });
    contents.on("render-process-gone", (_event, { reason, exitCode }) => {
      record("render-process-gone", { reason, exitCode });
    });
    contents.on("preload-error", (_event, _path, error) => {
      record("preload-error", { message: safeMessage(error.message) });
    });
    contents.on("console-message", ({ level, message, lineNumber }) => {
      if (level !== "error" && level !== "warning") return;
      record("console-message", { level, message: safeMessage(message), lineNumber });
    });
  }

  async function sample(contents) {
    record("sample-requested");
    if (!contents || contents.isDestroyed()) {
      record("renderer-unavailable");
      return;
    }
    let timer;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("No renderer response after 3 seconds")), 3000);
      });
      const state = await Promise.race([contents.executeJavaScript(WINDOW_SAMPLE), timeout]);
      record("renderer-sample", state);
    } catch (error) {
      record("renderer-sample-failed", { message: safeMessage(error.message) });
    } finally {
      clearTimeout(timer);
    }
  }

  return { logPath, watch, sample };
}

module.exports = { createDiagnostics };
