/**
 * Antigravity Atelier — 1-Click Remove & Stock Revert CLI Entrypoint
 *
 * Usage:
 *   npm run remove
 *   node src/cli/remove.mjs [--dry-run] [--json] [--port=N]
 */

import { parseCliFlags, runCliIfMain, uninstallAtelier } from '../runtime/uninstall.mjs';

export const parseRemoveArgs = (argv) =>
  parseCliFlags(argv, { dryRun: false, json: false, port: undefined, help: false });

const formatRemovedPath = (item) =>
  item?.removed ? `removed (${item.path})` : item?.wouldRemove ? `would remove (${item.path})` : 'not present';

export function formatUninstallSummary(report) {
  const title = report.dryRun
    ? 'Antigravity Atelier — Uninstall Dry Run (--dry-run)'
    : 'Antigravity Atelier — 100% Stock UI Restored';
  const watcher = report.watcher.stopped
    ? `stopped watcher daemon (PID ${report.watcher.pid})`
    : report.watcher.foundLock ? 'stale lock file cleaned' : 'not running';
  const live = report.liveWindows.connected
    ? `reverted ${report.liveWindows.revertedTargets} open window(s) live without restart`
    : 'no active CDP windows attached';
  const mac = report.macLauncherApp;
  const shortcuts = mac?.supported
    ? mac.removed
      ? `removed macOS launcher app (${mac.path})`
      : mac.wouldRemove ? `would remove macOS launcher app (${mac.path})` : 'macOS launcher app not present'
    : `cleaned ${report.shortcuts.revertedCount} of ${report.shortcuts.scanned} shortcut(s)`;

  return [
    title,
    `  1. Watcher:     ${watcher}`,
    `  2. Live UI:     ${live}`,
    `  3. Shortcuts:   ${shortcuts}`,
    `  4. Auto-start:  ${formatRemovedPath(report.startupAutoStart)}`,
    `  5. Config JSON: ${formatRemovedPath(report.configFile)}`,
    `  6. Plugin dir:  ${formatRemovedPath(report.pluginDir)}`,
    ''
  ].join('\n');
}

export async function runRemoveCli(argv = process.argv.slice(2)) {
  const args = parseRemoveArgs(argv);
  if (args.help) {
    process.stdout.write([
      'Antigravity Atelier — 1-Click Lossless Uninstaller', 'Usage:',
      '  npm run remove', '  node src/cli/remove.mjs [--dry-run] [--json] [--port=N]', ''
    ].join('\n'));
    return null;
  }
  const report = await uninstallAtelier({ dryRun: args.dryRun, port: args.port });
  process.stdout.write(args.json ? `${JSON.stringify(report, null, 2)}\n` : formatUninstallSummary(report));
  return report;
}

runCliIfMain(import.meta.url, runRemoveCli, '[Atelier] Uninstall error');
