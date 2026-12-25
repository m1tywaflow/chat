/* eslint-disable @typescript-eslint/no-require-imports -- Electron's packaging tools use CommonJS. */
const path = require("node:path");
const { cp, mkdir, mkdtemp, rm, writeFile } = require("node:fs/promises");
const { build, Platform, Arch } = require("electron-builder");
const sharp = require("sharp");
const { build: desktopConfig, main: entry, name, version } = require("../package.json");

const root = path.join(__dirname, "..");
const qa = process.argv.includes("--qa");
const identityName = qa ? "Nexo.LocalQA" : process.env.NEXO_STORE_IDENTITY_NAME?.trim();
const publisher = qa ? "CN=Nexo Local QA" : process.env.NEXO_STORE_PUBLISHER?.trim();
const publisherDisplayName = qa ? "Nexo Local QA" : process.env.NEXO_STORE_PUBLISHER_DISPLAY_NAME?.trim();

function xmlText(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

async function main() {
  if (process.platform !== "win32") throw new Error("Build the Store package on Windows.");
  if (!identityName || !/^[a-z\d.-]{3,50}$/i.test(identityName) ||
      !publisher?.startsWith("CN=") || !publisherDisplayName) {
    throw new Error("Set NEXO_STORE_IDENTITY_NAME, NEXO_STORE_PUBLISHER and NEXO_STORE_PUBLISHER_DISPLAY_NAME from Microsoft Partner Center.");
  }

  const resources = path.join(root, "build", "store-assets");
  const tiles = path.join(resources, "appx");
  await mkdir(tiles, { recursive: true });
  const icon = path.join(root, "electron", "icons", "1024x1024.png");
  const tileSizes = [
    ["StoreLogo.png", 50, 50],
    ["Square44x44Logo.png", 44, 44],
    ["Square150x150Logo.png", 150, 150],
    ["Wide310x150Logo.png", 310, 150],
  ];
  await Promise.all(tileSizes.map(([name, width, height]) =>
    sharp(icon).resize(width, height, { fit: "contain", background: "#0d0b1700" }).png()
      .toFile(path.join(tiles, name))
  ));

  const stagePrefix = path.join(root, "build", "store-app-");
  const app = await mkdtemp(stagePrefix);
  try {
    await cp(path.join(root, "electron"), path.join(app, "electron"), { recursive: true });
    await writeFile(path.join(app, "package.json"), JSON.stringify({
      name,
      version,
      main: entry,
      productName: desktopConfig.productName,
      description: "Nexo desktop messaging and calls",
      author: { name: publisherDisplayName },
    }, null, 2));

    await build({
      projectDir: root,
      targets: Platform.WINDOWS.createTarget(["appx"], Arch.x64),
      publish: "never",
      config: {
        ...desktopConfig,
        publish: null,
        npmRebuild: false,
        directories: { app, buildResources: resources, output: qa ? "dist/store-qa" : "dist/store" },
        files: ["package.json", "electron/**/*", "!node_modules/**/*"],
        win: { ...desktopConfig.win, target: "appx", icon: path.join(root, "electron", "icons", "icon.ico") },
        appx: {
          identityName,
          applicationId: "Nexo",
          publisher: xmlText(publisher),
          publisherDisplayName: xmlText(publisherDisplayName),
          languages: ["en-US"],
          capabilities: ["internetClient", "microphone", "webcam"],
          artifactName: qa ? "Nexo-LocalQA-${version}-${arch}.${ext}" : "Nexo-Store-${version}-${arch}.${ext}",
        },
      },
    });
  } finally {
    if (path.resolve(app).startsWith(stagePrefix)) await rm(app, { recursive: true, force: true, maxRetries: 3 });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
