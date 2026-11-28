// frontend/main.js
import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

// ✅ ESM Helper: Define __dirname since it's not available in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ✅ Tally Connector Agent (local executor) — CommonJS module loaded via createRequire
const require = createRequire(import.meta.url);
const { startAgent } = require('./electron/tallyAgentCore.cjs');

// Default connector key / server; can be overridden by env or by the renderer.
const DEFAULT_CONNECTOR_KEY = process.env.FF_CONNECTOR_KEY || 'ffm_tally_connector_dev_key';
const DEFAULT_SERVER_URL = process.env.FF_TALLY_SERVER || 'http://localhost:8080';

let tallyAgent = null;

// The branch web app calls window.ffTallyAgent.bind(...) after login.
ipcMain.handle('tally-agent:bind', (_event, payload = {}) => {
  const cfg = {
    serverUrl: payload.serverUrl || DEFAULT_SERVER_URL,
    branchId: payload.branchId || null,
    branchName: payload.branchName || null,
    connectorKey: payload.connectorKey || DEFAULT_CONNECTOR_KEY,
    tallyUrl: payload.tallyUrl || 'http://localhost:9000',
  };
  if (!cfg.branchName) return { ok: false, error: 'branchName required' };
  if (tallyAgent) tallyAgent.updateBranch(cfg);
  else tallyAgent = startAgent(cfg);
  return { ok: true, branch: cfg.branchName };
});

ipcMain.handle('tally-agent:unbind', () => {
  if (tallyAgent) { tallyAgent.stop(); tallyAgent = null; }
  return { ok: true };
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: "Ferrari Foods",
    // ✅ Use the logo from your local assets folder as the app icon
    icon: path.join(__dirname, 'assets', 'icon.png'), 
    webPreferences: {
      // Security best practices for loading external production URLs
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'electron', 'preload.cjs'),
    },
  });

  // Load the management system. Override with FF_APP_URL for local development
  // (e.g. FF_APP_URL=http://localhost:5173/login).
  win.loadURL(process.env.FF_APP_URL || 'https://ferrarimanagement2.vercel.app/login');

  // ✅ Remove the default top menu bar for a clean software look
  win.setMenuBarVisibility(false);
}

// Initialization
app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    // On macOS it's common to re-create a window when the dock icon is clicked
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Quit when all windows are closed, except on macOS
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});