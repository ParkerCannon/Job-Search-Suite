"use strict";

// Main-process side of career discovery. Kept in its own module so the IPC
// contract can be reused by smoke tests without starting the whole app.

const path = require("node:path");
const { ipcMain } = require("electron");

const DISCOVERY_CORE = path.resolve(__dirname, "..", "lib", "titles", "careerDiscoveryCore.js");

let discoveryCore = null;
function loadDiscoveryCore() {
  if (!discoveryCore) discoveryCore = require(DISCOVERY_CORE);
  return discoveryCore;
}

function registerCareerDiscovery(allowedUrl) {
  ipcMain.handle("careers:discover", async (event, rawUrl) => {
    const checkedAt = new Date().toISOString();
    const fail = (error) => ({ checkedAt, links: [], error });

    // Only the app's own local page may ask for a scan.
    if (event.sender.getURL() !== allowedUrl) {
      return fail("This window cannot scan company sites.");
    }
    if (typeof rawUrl !== "string" || !rawUrl.trim() || rawUrl.length > 500) {
      return fail("Send a company website URL to scan.");
    }

    try {
      return await loadDiscoveryCore().discoverCareerLinks(rawUrl);
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Could not scan that site.");
    }
  });
}

module.exports = { registerCareerDiscovery };
