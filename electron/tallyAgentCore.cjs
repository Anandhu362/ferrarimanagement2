// frontend/electron/tallyAgentCore.cjs
// -----------------------------------------------------------------------------
// Ferrari Foods Tally Connector Agent (local executor).
// Runs inside the Electron app on a BRANCH PC. It opens an OUTBOUND WebSocket to
// the central server, registers as this branch's connector, and on command reads
// THIS PC's local TallyPrime (localhost:9000) and sends the raw result back.
//
// It only ever READS from Tally (Export requests) and only talks to the server
// you configure. No inbound ports are opened on the branch PC.
//
// Usage (from Electron main or a standalone node runner):
//   const { startAgent } = require('./tallyAgentCore.cjs');
//   const agent = startAgent({ serverUrl, branchId, branchName, connectorKey, tallyUrl });
//   // later: agent.updateBranch({ branchId, branchName }) or agent.stop();
// -----------------------------------------------------------------------------

const http = require('http');
const https = require('https');
const { URL } = require('url');
const WebSocket = require('ws');

function httpToWs(serverUrl, path) {
  const u = new URL(serverUrl);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = path;
  u.search = '';
  return u.toString();
}

// POST raw XML to the LOCAL Tally gateway, return the raw response string.
function postToLocalTally(xml, tallyUrl) {
  return new Promise((resolve, reject) => {
    let target;
    try { target = new URL(tallyUrl); } catch { return reject(new Error(`Invalid tallyUrl: ${tallyUrl}`)); }
    const lib = target.protocol === 'https:' ? https : http;
    const req = lib.request({
      hostname: target.hostname,
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      path: target.pathname || '/',
      method: 'POST',
      headers: { 'Content-Type': 'text/xml;charset=utf-8', 'Content-Length': Buffer.byteLength(xml, 'utf8') },
      timeout: 30000,
    }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve(data));
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('Local Tally timed out')); });
    req.on('error', (e) => {
      if (e.code === 'ECONNREFUSED') reject(new Error('Local TallyPrime is not reachable on this PC (open Tally, enable port 9000).'));
      else reject(e);
    });
    req.write(xml);
    req.end();
  });
}

function startAgent(config) {
  const state = {
    serverUrl: config.serverUrl,
    branchId: config.branchId || null,
    branchName: config.branchName || null,
    connectorKey: config.connectorKey,
    tallyUrl: config.tallyUrl || 'http://localhost:9000',
    ws: null,
    stopped: false,
    reconnectTimer: null,
  };

  function log(...a) { console.log('[tallyAgent]', ...a); }

  function connect() {
    if (state.stopped || !state.branchName) return;
    const wsUrl = httpToWs(state.serverUrl, '/tally-agent');
    let ws;
    try { ws = new WebSocket(wsUrl); } catch (e) { return scheduleReconnect(); }
    state.ws = ws;

    ws.on('open', () => {
      log(`connected to ${wsUrl}, registering as "${state.branchName}"`);
      ws.send(JSON.stringify({
        t: 'register',
        branch: state.branchName,
        branchId: state.branchId,
        key: state.connectorKey,
        meta: { tallyUrl: state.tallyUrl, agent: 'electron' },
      }));
    });

    ws.on('message', async (buf) => {
      let msg;
      try { msg = JSON.parse(buf.toString()); } catch { return; }

      if (msg.t === 'ping') { try { ws.send(JSON.stringify({ t: 'pong' })); } catch (_) {} return; }
      if (msg.t === 'registered') { log('registered OK'); return; }
      if (msg.t === 'error') { log('server error:', msg.error); return; }

      if (msg.t === 'command') {
        try {
          let data;
          if (msg.action === 'tallyXml') {
            const raw = await postToLocalTally(msg.params?.xml || '', state.tallyUrl);
            data = { raw };
          } else {
            throw new Error(`Unknown action: ${msg.action}`);
          }
          ws.send(JSON.stringify({ t: 'response', id: msg.id, ok: true, data }));
        } catch (e) {
          ws.send(JSON.stringify({ t: 'response', id: msg.id, ok: false, error: e.message }));
        }
      }
    });

    ws.on('close', () => { state.ws = null; scheduleReconnect(); });
    ws.on('error', () => { try { ws.close(); } catch (_) {} });
  }

  function scheduleReconnect() {
    if (state.stopped || state.reconnectTimer) return;
    state.reconnectTimer = setTimeout(() => {
      state.reconnectTimer = null;
      connect();
    }, 5000);
  }

  function updateBranch({ branchId, branchName, tallyUrl } = {}) {
    if (branchName) state.branchName = branchName;
    if (branchId) state.branchId = branchId;
    if (tallyUrl) state.tallyUrl = tallyUrl;
    // Reconnect to register under the (possibly new) branch.
    try { if (state.ws) state.ws.close(); } catch (_) {}
    if (!state.ws) connect();
  }

  function stop() {
    state.stopped = true;
    if (state.reconnectTimer) clearTimeout(state.reconnectTimer);
    try { if (state.ws) state.ws.close(); } catch (_) {}
  }

  connect();
  return { updateBranch, stop, _state: state };
}

module.exports = { startAgent, postToLocalTally };
