"use strict";

// Narrow bridge between the sandboxed renderer and the main process. The
// renderer never gets Node access; it can only ask the main process to scan a
// company site for careers links.

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("jobSearchSuite", {
  canDiscoverCareers: true,
  discoverCareers: (url) => ipcRenderer.invoke("careers:discover", url),
});
