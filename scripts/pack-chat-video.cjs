/* eslint-disable @typescript-eslint/no-require-imports -- electron-builder loads this CommonJS hook. */
const { execFileSync } = require("node:child_process");
const { copyFile } = require("node:fs/promises");
const path = require("node:path");
const { Arch } = require("builder-util");

const targets = {
  [Arch.x64]: "x86_64-pc-windows-msvc",
  [Arch.arm64]: "aarch64-pc-windows-msvc",
  [Arch.ia32]: "i686-pc-windows-msvc",
};

module.exports = async function packChatVideo({ appOutDir, arch, electronPlatformName }) {
  if (electronPlatformName !== "win32") return;
  const target = targets[arch];
  if (!target) throw new Error("Unsupported Windows video helper architecture");

  const project = path.join(__dirname, "..");
  const buildDir = path.join(project, "build", "chat-video");
  execFileSync("cargo", [
    "build", "--release", "--locked", "--target", target,
    "--target-dir", buildDir,
    "--manifest-path", path.join(project, "rust", "chat-video", "Cargo.toml"),
  ], { cwd: project, stdio: "inherit", windowsHide: true });

  await copyFile(
    path.join(buildDir, target, "release", "chat-video.exe"),
    path.join(appOutDir, "resources", "chat-video.exe"),
  );
};
