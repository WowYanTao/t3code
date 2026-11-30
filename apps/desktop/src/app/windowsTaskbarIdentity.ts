// @effect-diagnostics nodeBuiltinImport:off -- Windows taskbar identity sync runs synchronously alongside Electron.shell.writeShortcutLink before BrowserWindow creation.

import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

import * as Electron from "electron";

import type * as DesktopEnvironment from "./DesktopEnvironment.ts";

let syncedRegistryIdentityKey: string | null = null;

function isConflictingElectronShortcut(
  electronShortcutPath: string,
  environment: DesktopEnvironment.DesktopEnvironment["Service"],
): boolean {
  if (typeof Electron.shell?.readShortcutLink === "function") {
    try {
      const existing = Electron.shell.readShortcutLink(electronShortcutPath);
      const matchesOurAumid = existing?.appUserModelId === environment.appUserModelId;
      const matchesBareElectronExe =
        typeof existing?.target === "string" &&
        existing.target.toLowerCase() === process.execPath.toLowerCase() &&
        (existing.args ?? "").trim().length === 0;
      if (matchesOurAumid || matchesBareElectronExe) {
        return true;
      }
    } catch {
      // Fall through to raw-byte AUMID check in case readShortcutLink fails.
    }
  }

  try {
    const raw = NodeFS.readFileSync(electronShortcutPath);
    return raw.includes(Buffer.from(environment.appUserModelId, "utf16le"));
  } catch {
    return false;
  }
}

function syncWindowsAppUserModelRegistry(
  icoPath: string,
  environment: DesktopEnvironment.DesktopEnvironment["Service"],
): void {
  if (
    environment.platform !== "win32" ||
    environment.isDevelopment ||
    environment.isPackaged ||
    !NodeFS.existsSync(icoPath)
  ) {
    return;
  }

  const identityKey = `${environment.appUserModelId}\u0000${icoPath}`;
  if (syncedRegistryIdentityKey === identityKey) {
    return;
  }

  const registryKey = `HKCU\\Software\\Classes\\AppUserModelId\\${environment.appUserModelId}`;
  try {
    NodeChildProcess.execFileSync(
      "reg.exe",
      ["add", registryKey, "/v", "DisplayName", "/t", "REG_SZ", "/d", "Tao Code", "/f"],
      { stdio: "ignore", windowsHide: true },
    );
    NodeChildProcess.execFileSync(
      "reg.exe",
      ["add", registryKey, "/v", "IconUri", "/t", "REG_SZ", "/d", icoPath, "/f"],
      { stdio: "ignore", windowsHide: true },
    );
    syncedRegistryIdentityKey = identityKey;
  } catch {
    // Best effort; Start Menu shortcut and BrowserWindow.setIcon still apply.
  }
}

export function syncUnpackagedWindowsTaskbarIdentity(
  icoPath: string,
  environment: DesktopEnvironment.DesktopEnvironment["Service"],
): void {
  if (environment.platform !== "win32" || environment.isPackaged) {
    return;
  }

  const startMenuProgramsDir = environment.path.join(
    environment.appDataDirectory,
    "Microsoft",
    "Windows",
    "Start Menu",
    "Programs",
  );
  const electronShortcutPath = environment.path.join(startMenuProgramsDir, "Electron.lnk");

  // Windows taskbar resolves an AUMID's icon from Start Menu shortcuts before BrowserWindow.setIcon.
  // Clear any Electron.lnk (which Windows notifications recreate with the default atom icon).
  if (isConflictingElectronShortcut(electronShortcutPath, environment)) {
    try {
      NodeFS.rmSync(electronShortcutPath, { force: true });
    } catch {
      // Ignore cleanup errors if the shortcut is locked or already gone.
    }
  }

  if (environment.isDevelopment) {
    return;
  }

  if (typeof Electron.shell?.writeShortcutLink === "function") {
    const mainEntryPath = environment.path.join(environment.dirname, "main.cjs");
    const shortcutPath = environment.path.join(startMenuProgramsDir, "Tao Code.lnk");
    try {
      // "create" maps to SHORTCUT_CREATE_ALWAYS (creates if missing, overwrites if existing).
      Electron.shell.writeShortcutLink(shortcutPath, "create", {
        target: process.execPath,
        args: `"${mainEntryPath}"`,
        cwd: environment.rootDir,
        description: "Tao Code",
        icon: icoPath,
        iconIndex: 0,
        appUserModelId: environment.appUserModelId,
      });
    } catch {
      // Best effort; BrowserWindow.setIcon and setAppDetails still run.
    }
  }

  syncWindowsAppUserModelRegistry(icoPath, environment);
}
