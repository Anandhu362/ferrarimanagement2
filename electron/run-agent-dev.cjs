// frontend/electron/run-agent-dev.cjs
// -----------------------------------------------------------------------------
// DEV helper: run a Tally connector agent for one branch WITHOUT Electron.
// Use it to test the relay from a developer machine. In production the agent
// runs automatically inside the Electron app (see main.js) — this script is not
// shipped to users.
//
//   node electron/run-agent-dev.cjs "<branchName>" [branchId]
//
// Env overrides:
//   FF_TALLY_SERVER   (default http://localhost:8080)
//   FF_CONNECTOR_KEY  (default ffm_tally_connector_dev_key)
//   FF_TALLY_URL      (default http://localhost:9000)
// -----------------------------------------------------------------------------

const { startAgent } = require('./tallyAgentCore.cjs');

const branchName = process.argv[2];
const branchId = process.argv[3] || null;

if (!branchName) {
  console.error('Usage: node electron/run-agent-dev.cjs "<branchName>" [branchId]');
  process.exit(1);
}

startAgent({
  serverUrl: process.env.FF_TALLY_SERVER || 'http://localhost:8080',
  branchId,
  branchName,
  connectorKey: process.env.FF_CONNECTOR_KEY || 'ffm_tally_connector_dev_key',
  tallyUrl: process.env.FF_TALLY_URL || 'http://localhost:9000',
});

console.log(`[dev-agent] running for "${branchName}" -> ${process.env.FF_TALLY_URL || 'http://localhost:9000'}`);
console.log('[dev-agent] press Ctrl+C to stop.');
setInterval(() => {}, 1 << 30);
