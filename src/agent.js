import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { basename, dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ConfigStore, TEMPLATES, TEMPLATE_META } from './config.js';
import { AuthStore, isLoopback, safeEqual } from './auth.js';
import { runtimeFromEnv } from './runtime.js';
import { collectStats } from './stats.js';
import { findAction, runAction, runMedia } from './actions.js';
import { openUrlOnPc, OpenUrlRateLimit, SOLO_AGENTE_LOCAL } from './open-url.js';
import { WIDGETS } from './widgets.js';
import { ensureIcons } from './icons.js';
import { qrAscii, qrSvg } from './qr.js';
import { adbReverse, adbStatus, connectionUrls, primaryPairingUrl } from './connection.js';
import { startMdns } from './mdns.js';
import { AiStore, AI_ENV_VARS } from './ai.js';
import { AutomationStore, ruleView, AUTOMATION_ENV_VARS } from './automation.js';
import { MqttClient, MQTT_ENV_VARS } from './mqtt.js';
import { HomeAssistant, HA_ENV_VARS } from './homeassistant.js';
import { StatsHistory } from './history.js';
import { AutoUpdateScheduler, AutoUpdater, UpdateChecker, startDiskVersionWatch } from './update.js';
import { controlView, controlProcess, sendKeyCombo } from './control.js';
import { pingHost } from './ping.js';
import { ObsClient, ObsConfigStore, loadObsConfig, normalizeObsSettings,
  obsConfigFromSettings, OBS_ENV_VARS } from './obs.js';
import { audioStatus, audioAction } from './audio.js';
import { findPcAction, pcActionCatalog, runPcAction } from './pc-actions.js';
import { localAiSessions, LOCAL_AI_ENV_VARS } from './local-ai.js';
import { KnjStatus, KNJ_ENV_VARS } from './knj-status.js';
import { Slack, SLACK_ENV_VARS } from './slack.js';
import { loadAddons, addonWidgetDefs } from './addons.js';
import { activeWindow, matchActivePage } from './active-window.js';
import { AgentLog, BackupStore, check, installProcessGuards,
  listenWithFallback, recoverCorruptDataFiles, summarizeChecks } from './robustness.js';
import { CONNECTION_SECTIONS, ConnectionsStore, normalizeConnectionSection,
  resolveConnections } from './connections.js';
import { PcAccessStore, PC_LEVELS, SearchJobs, browseDir, elevationInfo, fileMeta,
  levelAllows, listRoots, mimeFor, previewFile, resolvePcPath,
  systemSection } from './pc-access.js';
import { LiveSampler, PC_LIVE_INTERVAL_MS, createPcLiveCollector }
  from './pc-live.js';
import { UninstallJobs, killProcess, listPrograms, openPathOnPc,
  openProgram, publicProgram } from './pc-control.js';

// Agente Deck KNJ: sirve el panel (PWA), el editor y la API.
// Sin dependencias. Dos modos:
// - Local (default): LAN/Tailscale, localhost es admin.
// - Público (DECK_PUBLIC=1, Coolify detrás de proxy HTTPS): loopback NO
//   da admin; editor/pairing/API exigen token. Ver README > Deploy.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');
export const VERSION = '0.28.0';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

export function lanUrls(port) {
  return connectionUrls(port).map((u) => u.url);
}

// Hosts que el proxy nunca debe tocar: la propia red del dueño.
export function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) return true;
  return false;
}

export function createAgent({ dataDir = null, env = {}, publicMode = null, adminToken = undefined,
  updateFetch = null, updateSpawn = null, updateExec = null,
  updateRestart = null, updateExit = null,
  controlExec = null, processName = null,
  pingLookup = null, pingConnect = null, controlPlatform = process.platform,
  diagnosticsAudio = null, diagnosticsObs = null, demoMode = null,
  activeWindowExec = null, slackFetch = null,
  connectionsFetch = null, aiFetch = null, haFetch = null, knjFetch = null,
  mqttTestTimeoutMs = 3000, mdnsImpl = null, pcExec = null, pcPlatform = process.platform,
  pcLiveCollect = null, pcLiveIntervalMs = PC_LIVE_INTERVAL_MS,
  openUrlSpawn = null, pcSpawn = null, pcPingHost = null } = {}) {
  ensureIcons(PUBLIC);
  const fromEnv = runtimeFromEnv(env, { dataDir: dataDir || join(ROOT, 'data') });
  const dir = dataDir || fromEnv.dataDir;
  const log = new AgentLog(dir);
  const backups = new BackupStore(dir, { log });
  const recovered = recoverCorruptDataFiles(dir, { log });
  const store = new ConfigStore(dir, { publicMode: publicMode ?? fromEnv.publicMode });
  // PORT/HOST del entorno pisan data/config.json (Coolify manda).
  const runtime = runtimeFromEnv(env, {
    port: store.config.port, host: store.config.host, dataDir: dir,
  });
  if (publicMode !== null) runtime.publicMode = publicMode;
  if (adminToken !== undefined) runtime.adminToken = adminToken;
  const auth = new AuthStore(dir, { adminToken: runtime.adminToken });
  // Conexiones desde el panel (v0.22.0): entorno > panel > config
  // legacy > defecto, por campo. Los secretos nunca salen del agente.
  const connectionsStore = new ConnectionsStore(dir, { log });
  // Lectura total de la PC (v0.24.0): niveles por dispositivo +
  // auditoría. Solo agente local; en público/demo nunca se lee disco.
  const pcAccess = new PcAccessStore(dir);
  // Control de PC (v0.27.0): jobs de desinstalación + rate limit propio.
  const uninstallJobs = new UninstallJobs({ platform: pcPlatform,
    ...(pcExec ? { execImpl: pcExec } : {}) });
  const pcControlLimit = new OpenUrlRateLimit({ max: 30, windowMs: 60_000 });
  // v0.28.0: acciones de control en curso; la auto-actualización
  // espera a que terminen en vez de reiniciar en el medio.
  let controlBusy = 0;
  const withControlBusy = async (fn) => {
    controlBusy += 1;
    try { return await fn(); } finally { controlBusy -= 1; }
  };
  const controlInCourse = () => controlBusy > 0 || uninstallJobs.hasRunning();
  // Atajos web en la PC (v0.26.0): el teléfono pide, el agente local
  // abre en el navegador de la PC. Público/demo: no abre nada.
  const openUrlLimit = new OpenUrlRateLimit();
  const openShortcutOnPc = (rawUrl, { who = 'admin', source = 'atajo' } = {}) => {
    if (runtime.publicMode || demo) {
      log.warn('Atajo web rechazado: solo agente local', { who, source });
      return { ok: false, code: 'solo-agente-local', status: 403, error: SOLO_AGENTE_LOCAL };
    }
    if (!openUrlLimit.allow(who)) {
      log.warn('Atajo web rechazado: límite de aperturas', { who, source });
      return { ok: false, code: 'limite', status: 429,
        error: 'Demasiados atajos seguidos: esperá un minuto y probá de nuevo.' };
    }
    const opened = openUrlOnPc(rawUrl, { platform: controlPlatform,
      ...(openUrlSpawn ? { spawnImpl: openUrlSpawn } : {}) });
    if (opened.ok) log.info('Atajo web abierto en la PC', { who, source, host: opened.host });
    else log.warn('Atajo web no abierto', { who, source, error: opened.error });
    return { ...opened, status: opened.ok ? 200 : 400 };
  };
  const pcSearch = new SearchJobs();
  let pcElevationPromise = null;
  const pcElevation = () => {
    if (!pcElevationPromise) {
      pcElevationPromise = Promise.resolve(elevationInfo({
        platform: pcPlatform, ...(pcExec ? { execImpl: pcExec } : {}),
      })).catch((e) => ({ elevated: null, platform: pcPlatform,
        hint: `No se pudo detectar elevación: ${e.message}` }));
    }
    return pcElevationPromise;
  };
  const defaultMqttClientId = `deck-knj-${randomBytes(4).toString('hex')}`;
  let resolvedConnections = resolveConnections({
    env, legacy: store.config, panel: connectionsStore.sections,
    publicMode: runtime.publicMode, demoMode, defaultMqttClientId,
  });
  let demo = resolvedConnections.effective.system.demo;
  let localAiDirOverrides = { ...resolvedConnections.effective.system.dirs };
  runtime.mdns = resolvedConnections.effective.system.mdns && !runtime.publicMode;
  const fetchFor = (specific) => specific || connectionsFetch || undefined;
  const ai = new AiStore(dir, {
    providers: resolvedConnections.effective.ai.providers,
    ratePerMin: resolvedConnections.effective.ai.ratePerMin,
    fetchImpl: fetchFor(aiFetch),
  });
  // Histórico de stats (última hora) y aviso de actualización.
  const history = new StatsHistory(dir);
  history.start(() => collectStats());
  let autoUpdateScheduler = null;
  const updateChecker = new UpdateChecker({
    current: VERSION, fetchImpl: updateFetch,
    enabled: resolvedConnections.effective.update.enabled,
    intervalMs: resolvedConnections.effective.update.intervalMs,
    cacheMs: resolvedConnections.effective.update.intervalMs,
    onCheck: (info) => { autoUpdateScheduler?.maybeUpdate(info).catch(() => {}); },
  });
  const autoUpdater = new AutoUpdater({
    checker: updateChecker, current: VERSION,
    platform: controlPlatform, publicMode: runtime.publicMode,
    fetchImpl: updateFetch, downloadDir: join(dir, 'updates'),
    rootDir: ROOT, spawnImpl: updateSpawn, execImpl: updateExec,
    restartImpl: updateRestart, env,
    statePath: join(dir, 'updates', 'state.json'),
  });
  // v0.28.0: la app de PC se actualiza sola (default), sin tocar el
  // banner. Nunca en servidor/demo ni en medio de un control.
  autoUpdateScheduler = new AutoUpdateScheduler({
    checker: updateChecker, updater: autoUpdater,
    auto: resolvedConnections.effective.update.auto,
    publicMode: runtime.publicMode,
    isDemo: () => demo,
    isBusy: controlInCourse,
    log,
    onRestart: () => {
      setTimeout(() => {
        try { obs.close(); } catch { /* ya cerrado */ }
        server.close(() => {});
        (updateExit || (() => process.exit(0)))();
      }, 600).unref?.();
    },
  });
  // Paneles conectados por SSE: al guardar config se les avisa al instante.
  // Cada cliente guarda su identidad para dirigir el evento config solo a
  // los paneles afectados por el layout que cambió (v0.9.0).
  const eventClients = new Set(); // { res, role, deviceId, admin }
  const broadcast = (event, data, filter = null) => {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of eventClients) {
      if (filter && !filter(client)) continue;
      try { client.res.write(payload); } catch { eventClients.delete(client); }
    }
  };
  // layout 'shared': paneles que usan el compartido (sin layout propio)
  // más el admin/editor. layout 'device:<id>': ese teléfono más el admin.
  const broadcastConfig = (layout = 'shared', deviceId = null) => {
    const affected = layout === 'shared'
      ? (c) => c.admin || !store.hasOwnLayout(c.deviceId)
      : (c) => c.admin || c.deviceId === deviceId;
    broadcast('config', { version: store.version, layout, deviceId }, affected);
  };
  // Automatización / casa (v0.8.0): claves solo en el agente.
  const ha = new HomeAssistant(resolvedConnections.effective.homeAssistant,
    { fetchImpl: fetchFor(haFetch) });
  const mqtt = new MqttClient(resolvedConnections.effective.mqtt, {
    onMessage: (m) => broadcast('mqtt', m),
  });
  const automation = new AutomationStore(dir, {
    webhookHosts: resolvedConnections.effective.webhooks.hosts,
    isPrivateHost,
    statsProvider: async () => {
      const stats = await collectStats();
      history.record(stats);
      return stats;
    },
    aiUsageProvider: ({ providerId }) => ai.usageSummary({ providerId }),
    executors: {
      action: async (actionId) => findPcAction(actionId)
        ? runPcAction(actionId, { local: !runtime.publicMode,
          platform: controlPlatform,
          ...(controlExec ? { execImpl: controlExec } : {}) })
        : runAction(findAction(store.config, actionId),
          { local: !runtime.publicMode && !demo, platform: controlPlatform,
            ...(openUrlSpawn ? { spawnImpl: openUrlSpawn } : {}) }),
      notify: (n) => broadcast('notification', n),
      page: (n) => broadcast('page', n),
      mqtt: (topic, payload) => mqtt.publish(topic, payload),
      ha: (entityId, service, data) => ha.callService(entityId, service, data),
      proposeApproval: (payload) => ai.proposeApproval(payload, 'admin'),
    },
  });
  mqtt.start();
  automation.start();
  // Fase 7: OBS, audio local, sesiones IA locales y estado KNJ.
  const obsConfigStore = new ObsConfigStore(dir);
  const obs = new ObsClient(loadObsConfig(env, store.config.obs, obsConfigStore.settings));
  // Estado de la PC en vivo (v0.25.0): muestreador compartido, una
  // muestra por segundo para todos los SSE; sin suscriptores se apaga.
  const pcLive = new LiveSampler({
    intervalMs: pcLiveIntervalMs,
    collect: pcLiveCollect || createPcLiveCollector({
      platform: pcPlatform,
      ...(pcExec ? { execImpl: pcExec } : {}),
      obs,
      ...(pcPingHost ? { pingHost: pcPingHost } : {}),
      audioProvider: () => audioStatus({ local: true, platform: controlPlatform,
        ...(controlExec ? { execImpl: controlExec } : {}) }),
      activeWindowProvider: () => activeWindow({ local: true,
        platform: controlPlatform,
        execImpl: activeWindowExec || controlExec || undefined }),
    }),
  });
  const knjStatus = new KnjStatus(resolvedConnections.effective.knj,
    { fetchImpl: fetchFor(knjFetch) });
  const slack = new Slack(resolvedConnections.effective.slack,
    { fetchImpl: slackFetch || connectionsFetch || undefined });
  // Demo pública: mutable desde conexiones; health/config/stats y las
  // acciones leen esta variable en cada pedido.
  // Página automática por ventana activa: poll local cada 2 s.
  let activePageState = { window: null, pageIndex: null, error: null };
  let activePageTimer = null;
  const pollActivePage = async () => {
    const cfg = store.activePage();
    if (!cfg.enabled || runtime.publicMode || demo) return;
    const win = await activeWindow({ local: true, platform: controlPlatform,
      execImpl: activeWindowExec || controlExec || undefined });
    if (!win.ok) {
      activePageState = { window: null, pageIndex: null, error: win.error };
      return;
    }
    const match = matchActivePage(win, cfg.rules, store.config.pages);
    activePageState = { window: { app: win.app, title: win.title },
      pageIndex: match?.pageIndex ?? null, error: null };
    if (match && match.pageIndex !== pollActivePage.last) {
      pollActivePage.last = match.pageIndex;
      broadcast('page', { pageIndex: match.pageIndex,
        pageName: match.pageName, source: 'active-window', match: match.match });
    }
    if (!match) pollActivePage.last = null;
  };
  activePageTimer = setInterval(() => { pollActivePage().catch(() => {}); }, 2000);
  activePageTimer.unref?.();
  const startedAt = Date.now();
  try { backups.ensureFresh(); } catch (e) { log.warn('No se pudo crear el backup automático', { error: e.message }); }
  log.info('Agente Deck KNJ iniciado', { version: VERSION,
    mode: runtime.publicMode ? 'public' : 'local', recovered: recovered.length });
  const ownerOf = (req) => {
    const identity = identityOf(req);
    return identity?.role === 'device' ? identity.deviceId : 'admin';
  };
  const backupBeforeChange = (reason) => {
    try { backups.create(reason); }
    catch (e) { log.warn('Backup previo no creado', { reason, error: e.message }); }
  };

  const json = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  const readBody = (req) => new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1_000_000) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { resolve(null); } });
    req.on('error', () => resolve(null));
  });
  const tokenOf = (req) => (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || null;
  const roleOf = (req) => auth.roleFor(tokenOf(req));
  // Identidad del pedido: token de dispositivo/admin, o admin por
  // loopback en el agente local (editor en la propia PC, sin token).
  const identityOf = (req) => {
    const identity = auth.identityFor(tokenOf(req));
    if (identity) return identity;
    if (!runtime.publicMode && isLoopback(req)) return { role: 'admin', deviceId: null };
    return null;
  };
  // En modo público nadie es admin por IP: detrás del proxy de Coolify
  // todo llega desde loopback/red interna. Solo vale el token admin.
  // Un token de dispositivo tampoco hereda admin por loopback: el panel
  // de un teléfono es dispositivo aunque llegue desde la propia PC.
  const isAdmin = (req) => {
    const identity = identityOf(req);
    if (identity?.role === 'device') return false;
    return (!runtime.publicMode && isLoopback(req)) || identity?.role === 'admin';
  };
  const isDeviceOrAdmin = (req) => isAdmin(req) || roleOf(req) === 'device';
  // Layout pedido por query/body: 'shared' | 'device:<id>' | null.
  // Devuelve { layout, deviceId } o { error, status } si no existe.
  const resolveLayoutParam = (raw) => {
    if (raw === undefined || raw === null || raw === '' || raw === 'shared') {
      return { layout: 'shared', deviceId: null };
    }
    const m = String(raw).match(/^device:([a-zA-Z0-9_-]+)$/);
    if (!m) return { error: `Layout desconocido: ${raw}`, status: 400 };
    if (!auth.hasDevice(m[1])) {
      return { error: 'Ese dispositivo no existe (¿fue revocado?).', status: 404 };
    }
    return { layout: `device:${m[1]}`, deviceId: m[1] };
  };

  // --- Conexiones desde el panel (v0.22.0) ---
  let mdnsHandle = null;
  let mdnsSyncEnabled = false;
  const syncMdns = ({ explicit = false } = {}) => {
    if (explicit) mdnsSyncEnabled = true;
    const shouldRun = mdnsSyncEnabled && !runtime.publicMode
      && resolvedConnections.effective.system.mdns && server.listening;
    if (shouldRun && !mdnsHandle) {
      try {
        mdnsHandle = (mdnsImpl || startMdns)({
          port: server.address()?.port || runtime.port,
          log: (message) => log.info(message),
        });
      } catch (e) {
        mdnsHandle = null;
        log.warn('mDNS no disponible', { error: e.message });
      }
    } else if (!shouldRun && mdnsHandle) {
      try { (mdnsHandle.stop || mdnsHandle.close)?.call(mdnsHandle); } catch { /* ya cerrado */ }
      mdnsHandle = null;
    }
    return {
      active: Boolean(mdnsHandle),
      host: mdnsHandle?.host || null,
      service: mdnsHandle?.service || '_deck-knj._tcp.local',
    };
  };
  const refreshResolvedConnections = () => {
    resolvedConnections = resolveConnections({
      env, legacy: store.config, panel: connectionsStore.sections,
      publicMode: runtime.publicMode, demoMode, defaultMqttClientId,
    });
    return resolvedConnections;
  };
  const connectionStatuses = (resolved = resolvedConnections) => {
    const mqttStatus = mqtt.status();
    delete mqttStatus.values;
    const dirs = resolved.effective.system.dirs;
    return {
      ai: { ...ai.status(),
        ...(resolved.configErrors.ai
          ? { configError: resolved.configErrors.ai } : {}) },
      homeAssistant: { ...ha.status(), url: resolved.connections.homeAssistant.url,
        ...(resolved.configErrors.homeAssistant
          ? { configError: resolved.configErrors.homeAssistant } : {}) },
      mqtt: { ...mqttStatus,
        url: resolved.connections.mqtt.url,
        username: resolved.connections.mqtt.username,
        clientId: resolved.connections.mqtt.clientId,
        topics: [...resolved.connections.mqtt.topics],
        ...(resolved.configErrors.mqtt
          ? { configError: resolved.configErrors.mqtt } : {}) },
      slack: slack.status(),
      knj: { ...knjStatus.status(), url: resolved.connections.knj.url,
        ...(resolved.configErrors.knj
          ? { configError: resolved.configErrors.knj } : {}) },
      webhooks: { configured: automation.webhookHosts.length > 0,
        hosts: [...automation.webhookHosts],
        ...(resolved.configErrors.webhooks
          ? { configError: resolved.configErrors.webhooks } : {}) },
      update: { ...updateChecker.statusSnapshot(), auto: autoUpdateScheduler.auto,
        autoStatus: autoUpdateScheduler.status(), lastResult: autoUpdater.lastResult },
      system: {
        demo,
        mdns: resolved.effective.system.mdns,
        mdnsActive: Boolean(mdnsHandle),
        mdnsAvailable: !runtime.publicMode,
        local: !runtime.publicMode,
        dirs: { ...dirs },
        dirsFound: Object.fromEntries(Object.entries(dirs)
          .map(([key, dirPath]) => [key, Boolean(dirPath && existsSync(dirPath))])),
      },
    };
  };
  const connectionsPayload = (resolved = resolvedConnections) => ({
    ok: true,
    connections: {
      ai: resolved.connections.ai,
      homeAssistant: resolved.connections.homeAssistant,
      mqtt: { ...resolved.connections.mqtt,
        configured: Boolean(mqtt.config), connected: mqtt.connected },
      slack: resolved.connections.slack,
      knj: resolved.connections.knj,
      webhooks: resolved.connections.webhooks,
      update: { ...resolved.connections.update,
        autoStatus: autoUpdateScheduler.status(),
        lastResult: autoUpdater.lastResult,
        androidNote: 'La app Android no se actualiza en silencio: Android pide tu confirmación para instalar el APK nuevo.' },
      system: resolved.connections.system,
    },
    sources: resolved.sources,
    envOverrides: resolved.envOverrides,
    envOverridesBySection: resolved.envOverridesBySection,
    publicMode: runtime.publicMode,
    statuses: connectionStatuses(resolved),
  });
  const applyConnectionSection = (section, resolved = resolvedConnections, {
    explicitMdns = false, startUpdate = false,
  } = {}) => {
    const effective = resolved.effective;
    switch (section) {
      case 'ai':
        ai.setProviders(effective.ai.providers, effective.ai.ratePerMin);
        break;
      case 'homeAssistant':
        ha.setConfig(effective.homeAssistant);
        break;
      case 'mqtt':
        mqtt.setConfig(effective.mqtt, { start: true });
        break;
      case 'slack':
        slack.setConfig(effective.slack);
        break;
      case 'knj':
        knjStatus.setConfig(effective.knj);
        break;
      case 'webhooks':
        automation.setWebhookHosts(effective.webhooks.hosts);
        break;
      case 'update':
        updateChecker.configure({
          enabled: effective.update.enabled,
          intervalMs: effective.update.intervalMs,
          ...(startUpdate ? { start: true } : {}),
        });
        autoUpdateScheduler.configure({ auto: effective.update.auto });
        break;
      case 'system':
        demo = effective.system.demo;
        localAiDirOverrides = { ...effective.system.dirs };
        runtime.mdns = effective.system.mdns && !runtime.publicMode;
        syncMdns({ explicit: explicitMdns });
        break;
      default:
        break;
    }
    return connectionStatuses(resolved)[section];
  };
  const applyAllConnections = () => {
    for (const section of CONNECTION_SECTIONS) {
      applyConnectionSection(section, resolvedConnections);
    }
  };
  const testConnectionSection = async (section, resolved) => {
    const effective = resolved.effective;
    const checkedAt = new Date().toISOString();
    switch (section) {
      case 'ai': {
        const providers = await ai.testProviders(effective.ai.providers);
        const ok = providers.some((entry) => entry.ok);
        return {
          ok,
          code: ok
            ? (providers.every((entry) => entry.ok) ? 'ok' : 'parcial')
            : (providers[0]?.code || 'sin-configurar'),
          error: ok ? null
            : (resolved.configErrors.ai
              || providers.find((entry) => entry.error)?.error
              || 'Sin proveedores de IA configurados'),
          providers, checkedAt,
        };
      }
      case 'homeAssistant':
        return new HomeAssistant(effective.homeAssistant,
          { fetchImpl: fetchFor(haFetch) }).test();
      case 'mqtt':
        return mqtt.test(effective.mqtt, { timeoutMs: mqttTestTimeoutMs });
      case 'slack':
        return new Slack(effective.slack,
          { fetchImpl: slackFetch || connectionsFetch || undefined }).test();
      case 'knj':
        return new KnjStatus(effective.knj,
          { fetchImpl: fetchFor(knjFetch) }).test();
      case 'webhooks': {
        const error = resolved.configErrors.webhooks;
        return { ok: !error, code: error ? 'config' : 'ok', error,
          hosts: [...effective.webhooks.hosts],
          message: 'Hosts válidos; no se envió ningún webhook.', checkedAt };
      }
      case 'update': {
        if (!effective.update.enabled) {
          return { ok: true, code: 'desactivado', error: null,
            enabled: false, auto: effective.update.auto,
            intervalHours: effective.update.intervalHours,
            latest: null, updateAvailable: false, checkedAt };
        }
        const checker = new UpdateChecker({
          current: VERSION, fetchImpl: updateFetch, enabled: true,
          intervalMs: effective.update.intervalMs,
          cacheMs: effective.update.intervalMs,
        });
        const result = await checker.check({ force: true });
        return { ok: !result.error, code: result.error ? 'error' : 'ok',
          error: result.error, enabled: true, auto: effective.update.auto,
          intervalHours: effective.update.intervalHours,
          latest: result.latest, updateAvailable: result.updateAvailable,
          checkedAt: result.checkedAt || checkedAt };
      }
      case 'system': {
        const dirs = effective.system.dirs;
        const localAi = runtime.publicMode ? null : localAiSessions({
          env, local: true, dirs,
        });
        return { ok: true, code: 'ok', error: null,
          demo: effective.system.demo, mdns: effective.system.mdns,
          mdnsActive: Boolean(mdnsHandle),
          mdnsAvailable: !runtime.publicMode,
          dirs: { ...dirs },
          dirsFound: Object.fromEntries(Object.entries(dirs)
            .map(([key, dirPath]) => [key, Boolean(dirPath && existsSync(dirPath))])),
          localAi, checkedAt };
      }
      default:
        return { ok: false, code: 'seccion', error: 'Sección desconocida', checkedAt };
    }
  };
  const testAfterSave = async (section, resolved) => {
    if (section === 'mqtt') {
      return mqtt.config
        ? mqtt.waitConnected(mqttTestTimeoutMs)
        : { ok: false, configured: false, connected: false,
            code: 'sin-configurar', error: mqtt.status().error,
            latencyMs: null, checkedAt: new Date().toISOString() };
    }
    if (section === 'update') {
      const status = updateChecker.statusSnapshot();
      return { ok: true, code: 'aplicado', error: null,
        enabled: status.enabled, auto: autoUpdateScheduler.auto,
        intervalHours: status.intervalHours,
        running: status.running, checkedAt: new Date().toISOString() };
    }
    return testConnectionSection(section, resolved);
  };

  async function api(req, res, url) {
    const path = url.pathname;
    const method = req.method;

    // v0.27.2: health expone capacidades para que un editor más nuevo
    // que el agente (archivos actualizados, proceso viejo en memoria)
    // detecte qué soporta el proceso que corre y avise en vez de fallar.
    if (path === '/api/health') return json(res, 200, { ok: true, name: 'Deck KNJ',
      version: VERSION, demo, pcLevels: PC_LEVELS,
      capabilities: { pcLevels: PC_LEVELS, pcControl: PC_LEVELS.includes('control') } });

    // --- Lectura total de la PC (v0.24.0) ---
    // El agente local puede leer lo que el usuario del SO puede leer
    // (y más si corre elevado). Cada teléfono tiene su nivel
    // (none/read/download) que el dueño activa en el editor; todo
    // queda auditado. En modo público (Coolify) y en demo NUNCA se
    // lee el disco del servidor. Solo lectura: no hay borrar/editar.
    if (path === '/api/pc' || path.startsWith('/api/pc/')) {
      const identity = identityOf(req);
      const admin = isAdmin(req);
      const blocked = runtime.publicMode
        ? { code: 'publico', error: 'En modo público (servidor/Coolify) nunca hay acceso a archivos del servidor. Instalá el agente en tu PC para leer tu equipo.' }
        : demo
          ? { code: 'demo', error: 'En modo demo no se leen archivos reales. Desactivá la demo en el editor → Actualización y diagnóstico.' }
          : null;
      const level = admin ? 'admin'
        : identity?.role === 'device' ? pcAccess.levelFor(identity.deviceId) : 'none';
      const who = admin ? 'admin (dueño)'
        : identity?.role === 'device'
          ? (auth.device(identity.deviceId)?.name || identity.deviceId)
          : 'sin pairing';
      const audit = (action, target, ok, detail = null) => {
        try {
          pcAccess.record({ who, deviceId: identity?.deviceId || null,
            action, target: String(target ?? ''), ok: Boolean(ok), detail });
        } catch { /* la auditoría nunca rompe la lectura */ }
      };
      const pcStatus = async () => {
        const elev = blocked ? { elevated: null, hint: blocked.error }
          : await pcElevation();
        return { ok: true, publicMode: runtime.publicMode, demo,
          version: VERSION, agentVersion: VERSION, supportedLevels: PC_LEVELS,
          blocked: blocked?.code || null, platform: pcPlatform,
          elevated: elev.elevated ?? null,
          elevationHint: elev.hint || null, user: elev.user || null,
          level, canRead: !blocked && (admin || levelAllows(level, 'read')),
          canDownload: !blocked && (admin || levelAllows(level, 'download')),
          canControl: !blocked && (admin || levelAllows(level, 'control')) };
      };
      if (path === '/api/pc/status' && method === 'GET') {
        if (!admin && identity?.role !== 'device') {
          return json(res, 401, { ok: false, error: 'Falta pairing/token' });
        }
        return json(res, 200, await pcStatus());
      }
      if (path === '/api/pc/permissions' && method === 'GET') {
        if (!admin) return json(res, 403, { ok: false, error: 'Solo el dueño (admin) ve y cambia los permisos de la PC' });
        const status = await pcStatus();
        return json(res, 200, { ...status,
          showEnvValues: Boolean(pcAccess.showEnvValues),
          devices: auth.listDevices().map((d) => ({ ...d,
            level: pcAccess.levelFor(d.id) })),
          audit: pcAccess.audit(100) });
      }
      if (path === '/api/pc/permissions/settings' && method === 'PUT') {
        if (!admin) return json(res, 403, { ok: false, error: 'Solo admin' });
        if (blocked) return json(res, 403, { ok: false, ...blocked });
        const body = await readBody(req);
        if (!body || typeof body.showEnvValues !== 'boolean') {
          return json(res, 400, { ok: false, error: 'Falta showEnvValues (true/false)' });
        }
        pcAccess.setShowEnvValues(body.showEnvValues);
        audit('permisos-entorno', body.showEnvValues ? 'mostrar valores' : 'enmascarar valores', true);
        return json(res, 200, { ok: true, showEnvValues: pcAccess.showEnvValues });
      }
      const permMatch = path.match(/^\/api\/pc\/permissions\/([a-zA-Z0-9_-]+)$/);
      if (permMatch && method === 'PUT') {
        if (!admin) return json(res, 403, { ok: false, error: 'Solo admin' });
        if (blocked) return json(res, 403, { ok: false, ...blocked });
        if (!auth.hasDevice(permMatch[1])) {
          return json(res, 404, { ok: false, error: 'Ese dispositivo no existe (¿fue revocado?).' });
        }
        const body = await readBody(req);
        const result = pcAccess.setLevel(permMatch[1], body?.level);
        if (!result.ok) return json(res, 400, result);
        audit('permisos', `${auth.device(permMatch[1])?.name || permMatch[1]} → ${body.level}`, true);
        log.info('Permiso de lectura de PC cambiado', { deviceId: permMatch[1], level: body.level });
        return json(res, 200, { ok: true, deviceId: permMatch[1], level: body.level });
      }
      if (path === '/api/pc/audit' && method === 'GET') {
        if (!admin) return json(res, 403, { ok: false, error: 'Solo admin' });
        return json(res, 200, { ok: true, audit: pcAccess.audit(200) });
      }
      // De acá en adelante: lectura real. Bloqueos duros primero.
      if (blocked) {
        audit('bloqueado', path, false, blocked.code);
        return json(res, 403, { ok: false, ...blocked });
      }
      if (!admin && identity?.role !== 'device') {
        return json(res, 401, { ok: false, error: 'Falta pairing/token' });
      }
      const needLevel = (need, target) => {
        if (admin || levelAllows(level, need)) return null;
        const error = need === 'control'
          ? 'Este teléfono no tiene permiso de control de la PC (finalizar procesos, abrir y desinstalar programas). El dueño lo activa en el editor → Permisos de la PC → «Lectura + descarga + control».'
          : need === 'download'
            ? 'Este teléfono tiene solo lectura: la descarga está desactivada. El dueño la activa en el editor → Permisos de la PC.'
            : 'Este teléfono no tiene permiso de lectura de la PC. El dueño lo activa en el editor → Permisos de la PC.';
        audit(need === 'control' ? 'control-denegado'
          : need === 'download' ? 'descarga-denegada' : 'lectura-denegada', target, false);
        json(res, 403, { ok: false, code: 'sin-permiso-dispositivo', error,
          hint: 'Editor → paso «Permisos de la PC» → nivel del dispositivo.' });
        return true; // json() no devuelve valor: centinela de «ya respondí»
      };
      const resolvedPath = (raw) => resolvePcPath(raw, { platform: pcPlatform });
      // Estado en vivo (v0.25.0): SSE 1 muestra/s del muestreador
      // compartido. Mismo permiso que leer la PC; si el dueño revoca
      // el nivel, el stream se corta en la muestra siguiente.
      if (path === '/api/pc/live/status' && method === 'GET') {
        const denied = needLevel('read', 'estado en vivo'); if (denied) return denied;
        return json(res, 200, { ok: true, ...pcLive.status() });
      }
      if (path === '/api/pc/live/stream' && method === 'GET') {
        const denied = needLevel('read', 'estado en vivo'); if (denied) return denied;
        audit('estado-en-vivo', 'stream SSE 1/s', true);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        const send = (event, data) => {
          try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }
          catch { cleanup(); }
        };
        let unsubscribe = null;
        const cleanup = () => {
          if (unsubscribe) { unsubscribe(); unsubscribe = null; }
        };
        send('hello', { ok: true, intervalMs: pcLive.intervalMs,
          at: new Date().toISOString() });
        unsubscribe = pcLive.subscribe((sample, error) => {
          const stillAllowed = !runtime.publicMode && !demo
            && (admin || (identity?.role === 'device'
              && levelAllows(pcAccess.levelFor(identity.deviceId), 'read')));
          if (!stillAllowed) {
            audit('estado-en-vivo-cortado', 'permiso revocado o modo cambiado', false);
            send('error', { ok: false, code: 'sin-permiso-dispositivo',
              error: 'El permiso de lectura de la PC fue revocado.' });
            cleanup();
            try { res.end(); } catch { /* cerrado */ }
            return;
          }
          if (res.writableLength > 1_000_000) { // cliente lento: no acumular
            cleanup();
            try { res.destroy(); } catch { /* cerrado */ }
            return;
          }
          if (error) send('error', { ok: false, error: error.message });
          else send('sample', sample);
        });
        req.on('close', cleanup);
        res.on('close', cleanup);
        return;
      }
      if (path === '/api/pc/roots' && method === 'GET') {
        const denied = needLevel('read', 'raíces'); if (denied) return denied;
        return json(res, 200, { ok: true, roots: listRoots({ platform: pcPlatform }) });
      }
      if (path === '/api/pc/browse' && method === 'GET') {
        const denied = needLevel('read', url.searchParams.get('path')); if (denied) return denied;
        const target = resolvedPath(url.searchParams.get('path'));
        if (!target.ok) return json(res, target.status || 400, target);
        const result = await browseDir(target.path);
        audit('explorar', target.path, result.ok, result.error || null);
        const parent = dirname(target.path) === target.path ? null : dirname(target.path);
        return json(res, result.ok ? 200 : (result.status || 400),
          { ...result, parent });
      }
      if (path === '/api/pc/meta' && method === 'GET') {
        const denied = needLevel('read', url.searchParams.get('path')); if (denied) return denied;
        const target = resolvedPath(url.searchParams.get('path'));
        if (!target.ok) return json(res, target.status || 400, target);
        const result = await fileMeta(target.path);
        audit('metadatos', target.path, result.ok, result.error || null);
        return json(res, result.ok ? 200 : (result.status || 400), result);
      }
      if (path === '/api/pc/preview' && method === 'GET') {
        const denied = needLevel('read', url.searchParams.get('path')); if (denied) return denied;
        const target = resolvedPath(url.searchParams.get('path'));
        if (!target.ok) return json(res, target.status || 400, target);
        const result = await previewFile(target.path);
        audit('previsualizar', target.path, result.ok, result.error || null);
        return json(res, result.ok ? 200 : (result.status || 400), result);
      }
      if (path === '/api/pc/file' && method === 'GET') {
        const download = url.searchParams.get('download') === '1';
        const denied = needLevel(download ? 'download' : 'read',
          url.searchParams.get('path'));
        if (denied) return denied;
        const target = resolvedPath(url.searchParams.get('path'));
        if (!target.ok) return json(res, target.status || 400, target);
        let info;
        try { info = await stat(target.path); } catch (e) {
          const meta = await fileMeta(target.path);
          audit(download ? 'descargar' : 'abrir', target.path, false, e.code || e.message);
          return json(res, meta.status || 404, meta.ok
            ? { ok: false, error: e.message } : meta);
        }
        if (!info.isFile()) {
          audit(download ? 'descargar' : 'abrir', target.path, false, 'no es archivo');
          return json(res, 400, { ok: false, error: 'Eso no es un archivo (es una carpeta u otro tipo).' });
        }
        const name = basename(target.path);
        audit(download ? 'descargar' : 'abrir', target.path, true, `${info.size} bytes`);
        res.writeHead(200, {
          'Content-Type': mimeFor(target.path),
          'Content-Length': info.size,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name)}`,
        });
        const stream = createReadStream(target.path);
        stream.on('error', () => { try { res.destroy(); } catch { /* cerrado */ } });
        req.on('close', () => stream.destroy());
        stream.pipe(res);
        return;
      }
      if (path === '/api/pc/search' && method === 'POST') {
        const denied = needLevel('read', 'buscar'); if (denied) return denied;
        const body = await readBody(req);
        if (!body?.query || !String(body.query).trim()) {
          return json(res, 400, { ok: false, error: 'Falta el texto a buscar (query).' });
        }
        const target = resolvedPath(body.root);
        if (!target.ok) return json(res, target.status || 400, target);
        const job = pcSearch.start({ root: target.path, query: String(body.query) });
        if (!job.ok) {
          audit('buscar', `${body.query} en ${target.path}`, false, job.error || null);
          return json(res, job.status || 400, job);
        }
        audit('buscar', `${body.query} en ${target.path}`, true);
        return json(res, 200, { ok: true, job });
      }
      const searchMatch = path.match(/^\/api\/pc\/search\/([a-zA-Z0-9_-]+)(\/cancel)?$/);
      if (searchMatch && ((method === 'GET' && !searchMatch[2])
          || (method === 'POST' && searchMatch[2]))) {
        const denied = needLevel('read', 'buscar'); if (denied) return denied;
        const job = searchMatch[2] ? pcSearch.cancel(searchMatch[1])
          : pcSearch.get(searchMatch[1]);
        if (!job) return json(res, 404, { ok: false, error: 'Búsqueda desconocida o ya vencida.' });
        return json(res, 200, { ok: true, job });
      }
      // Control de PC (v0.27.0): finalizar procesos, abrir/desinstalar
      // programas y abrir rutas. Nivel «control» (o admin), confirmación
      // en el panel, rate limit y auditoría. Sin automatización ni IA.
      const pcControlOpts = { platform: pcPlatform,
        ...(pcExec ? { execImpl: pcExec } : {}),
        ...(pcSpawn || openUrlSpawn
          ? { spawnImpl: pcSpawn || openUrlSpawn } : {}) };
      const controlRate = (action) => {
        if (pcControlLimit.allow(who)) return null;
        audit(action, 'límite de acciones', false);
        json(res, 429, { ok: false, code: 'limite',
          error: 'Demasiadas acciones de control seguidas: esperá un minuto.' });
        return true;
      };
      if (path === '/api/pc/programs' && method === 'GET') {
        const denied = needLevel('read', 'programas'); if (denied) return denied;
        const catalog = await listPrograms(pcControlOpts);
        if (!catalog.ok) {
          audit('programas', 'catálogo', false, catalog.error);
          return json(res, 502, { ok: false, error: catalog.error,
            ...(catalog.hint ? { hint: catalog.hint } : {}) });
        }
        audit('programas', `${catalog.programs.length} programas`, true);
        return json(res, 200, { ok: true, platform: pcPlatform,
          canControl: admin || levelAllows(level, 'control'),
          note: catalog.note || null,
          items: catalog.programs.map((entry) =>
            publicProgram(entry, pcControlOpts)) });
      }
      if (path === '/api/pc/process/kill' && method === 'POST') {
        const denied = needLevel('control', 'finalizar proceso'); if (denied) return denied;
        const limited = controlRate('finalizar-proceso'); if (limited) return limited;
        const body = await readBody(req);
        if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
        const result = await withControlBusy(() => killProcess(body, pcControlOpts));
        audit('finalizar-proceso', `${body.name || '?'} (PID ${body.pid ?? '?'})${body.tree ? ' + árbol' : ''}`,
          result.ok, result.ok ? null : result.error);
        const { status, ...rest } = result;
        return json(res, status || 200, rest);
      }
      if (path === '/api/pc/programs/open' && method === 'POST') {
        const denied = needLevel('control', 'abrir programa'); if (denied) return denied;
        const limited = controlRate('abrir-programa'); if (limited) return limited;
        const body = await readBody(req);
        if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
        const result = await withControlBusy(() => openProgram(body, pcControlOpts));
        audit('abrir-programa', result.name || body.id || '?', result.ok,
          result.ok ? null : result.error);
        const { status, ...rest } = result;
        return json(res, status || 200, rest);
      }
      if (path === '/api/pc/programs/uninstall' && method === 'POST') {
        const denied = needLevel('control', 'desinstalar programa'); if (denied) return denied;
        const limited = controlRate('desinstalar-programa'); if (limited) return limited;
        const body = await readBody(req);
        if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
        const result = await uninstallJobs.start(body, pcControlOpts);
        audit('desinstalar-programa',
          result.job?.name || body.confirmName || body.id || '?',
          result.ok, result.ok
            ? (body.silent ? 'silencioso elegido por el usuario' : 'con ventana del desinstalador')
            : result.error);
        const { status, ...rest } = result;
        return json(res, status || 200, rest);
      }
      const jobMatch = path.match(/^\/api\/pc\/jobs\/([a-zA-Z0-9_-]+)$/);
      if (jobMatch && method === 'GET') {
        const denied = needLevel('control', 'estado de desinstalación'); if (denied) return denied;
        const job = uninstallJobs.get(jobMatch[1]);
        if (!job) return json(res, 404, { ok: false, error: 'Trabajo desconocido o vencido.' });
        if (job.status !== 'running' && !job.audited) {
          uninstallJobs.markAudited(jobMatch[1]);
          audit('desinstalar-programa-fin', job.name, job.ok, job.error);
        }
        return json(res, 200, { ok: true, job });
      }
      if (path === '/api/pc/open-path' && method === 'POST') {
        const denied = needLevel('control', 'abrir ruta'); if (denied) return denied;
        const limited = controlRate('abrir-ruta'); if (limited) return limited;
        const body = await readBody(req);
        if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
        const target = resolvedPath(body.path);
        if (!target.ok) return json(res, target.status || 400, target);
        const result = openPathOnPc({ ...body, path: target.path }, pcControlOpts);
        audit('abrir-ruta', target.path, result.ok,
          result.ok ? null : result.error);
        const { status, ...rest } = result;
        return json(res, status || 200, rest);
      }
      const systemMatch = path.match(/^\/api\/pc\/system\/([a-z]+)$/);
      if (systemMatch && method === 'GET') {
        const denied = needLevel('read', systemMatch[1]); if (denied) return denied;
        const result = await systemSection(systemMatch[1], {
          platform: pcPlatform,
          ...(pcExec ? { execImpl: pcExec } : {}),
          env: env && Object.keys(env).length ? env : process.env,
          showEnvValues: Boolean(pcAccess.showEnvValues),
          registryKey: url.searchParams.get('key') || undefined,
        });
        audit('sistema', systemMatch[1], result.ok, result.error || null);
        return json(res, 200, result);
      }
      return json(res, 404, { ok: false, error: 'Ruta de PC desconocida' });
    }


    // Conexiones desde el panel (v0.22.0): solo admin. En público sin
    // token admin y para dispositivos es 403 (no 401): la ruta existe,
    // pero configurar conexiones no es cosa del panel del teléfono.
    if (path === '/api/connections' || path.startsWith('/api/connections/')) {
      if (!isAdmin(req)) {
        const error = 'Solo admin puede ver o cambiar las conexiones';
        return json(res, 403, { ok: false, error, errors: [error] });
      }
      if (path === '/api/connections') {
        if (method !== 'GET') {
          const error = 'Método no permitido para /api/connections';
          return json(res, 405, { ok: false, error, errors: [error] });
        }
        return json(res, 200, connectionsPayload());
      }
      const match = path.match(/^\/api\/connections\/([a-zA-Z]+)(\/test)?$/);
      if (!match || !CONNECTION_SECTIONS.includes(match[1])) {
        const error = 'Sección de conexiones desconocida';
        return json(res, 404, { ok: false, error, errors: [error] });
      }
      const section = match[1];
      const isTest = Boolean(match[2]);
      if (!isTest && method === 'GET') {
        const payload = connectionsPayload();
        return json(res, 200, { ...payload, section,
          connection: payload.connections[section],
          status: payload.statuses[section] });
      }
      if (!isTest && method === 'PUT') {
        const body = await readBody(req);
        if (!body) {
          const errors = [`${section}: JSON inválido`];
          return json(res, 400, { ok: false, error: errors.join(' '), errors });
        }
        const normalized = normalizeConnectionSection(section, body,
          connectionsStore.get(section));
        if (!normalized.ok) {
          return json(res, 400, { ok: false,
            error: normalized.errors.join(' '), errors: normalized.errors });
        }
        connectionsStore.set(section, normalized.value);
        const resolved = refreshResolvedConnections();
        applyConnectionSection(section, resolved, {
          explicitMdns: section === 'system',
          startUpdate: section === 'update',
        });
        const test = await testAfterSave(section, resolved);
        log.info('Conexión configurada desde el panel', { section });
        const payload = connectionsPayload(resolved);
        return json(res, 200, { ...payload, saved: true, section,
          connection: payload.connections[section],
          status: payload.statuses[section], test });
      }
      if (isTest && method === 'POST') {
        const body = await readBody(req);
        if (!body) {
          const errors = [`${section}: JSON inválido`];
          return json(res, 400, { ok: false, error: errors.join(' '), errors });
        }
        const normalized = normalizeConnectionSection(section, body,
          connectionsStore.get(section));
        if (!normalized.ok) {
          return json(res, 400, { ok: false,
            error: normalized.errors.join(' '), errors: normalized.errors });
        }
        const candidate = resolveConnections({
          env, legacy: store.config,
          panel: { ...connectionsStore.sections, [section]: normalized.value },
          publicMode: runtime.publicMode, demoMode, defaultMqttClientId,
        });
        const test = await testConnectionSection(section, candidate);
        const payload = connectionsPayload(resolvedConnections);
        const candidateConnections = {
          ai: candidate.connections.ai,
          homeAssistant: candidate.connections.homeAssistant,
          mqtt: { ...candidate.connections.mqtt,
            connected: section === 'mqtt' ? Boolean(test.connected) : mqtt.connected },
          slack: candidate.connections.slack,
          knj: candidate.connections.knj,
          webhooks: candidate.connections.webhooks,
          update: candidate.connections.update,
          system: candidate.connections.system,
        };
        return json(res, 200, {
          ok: Boolean(test.ok), saved: false, section,
          connection: candidateConnections[section],
          connections: candidateConnections,
          sources: candidate.sources,
          envOverrides: candidate.envOverrides,
          envOverridesBySection: candidate.envOverridesBySection,
          publicMode: runtime.publicMode,
          status: payload.statuses[section],
          statuses: payload.statuses,
          test,
        });
      }
      if (!isTest && method === 'DELETE') {
        const deleted = connectionsStore.delete(section);
        const resolved = refreshResolvedConnections();
        applyConnectionSection(section, resolved, {
          explicitMdns: section === 'system',
          startUpdate: section === 'update',
        });
        log.info('Configuración de conexión del panel borrada', { section, deleted });
        const payload = connectionsPayload(resolved);
        return json(res, 200, { ...payload, deleted, section,
          connection: payload.connections[section],
          status: payload.statuses[section], test: null });
      }
      const error = 'Método no permitido para esta sección de conexiones';
      return json(res, 405, { ok: false, error, errors: [error] });
    }

    if (path === '/api/pair' && method === 'POST') {
      const body = await readBody(req);
      if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
      const result = auth.pair(body.code, body.name);
      if (result.ok) {
        // Cada persona/teléfono arranca con su layout propio (copia
        // inicial del compartido, ids nuevos) y después independiente.
        store.ensureDeviceLayout(result.deviceId);
        log.info('Teléfono emparejado con layout propio', { deviceId: result.deviceId });
        broadcastConfig(`device:${result.deviceId}`, result.deviceId);
      } else {
        log.warn('Intento de pairing rechazado');
      }
      return json(res, result.ok ? 200 : 401, result);
    }

    // Webhook entrante: secreto propio si está configurado; si no, token.
    const webhookMatch = path.match(/^\/api\/webhook\/([a-zA-Z0-9_-]{1,40})$/);
    if (webhookMatch && method === 'POST') {
      const name = webhookMatch[1];
      const secret = store.config.webhookSecrets?.[name];
      const ok = secret
        ? safeEqual(req.headers['x-deck-secret'], secret)
        : isDeviceOrAdmin(req);
      if (!ok) return json(res, 401, { ok: false, error: 'No autorizado' });
      const body = await readBody(req);
      const value = body && 'value' in body ? body.value : body;
      auth.setWebhookValue(name, value);
      return json(res, 200, { ok: true, name });
    }

    // Webhook entrante de una regla: secreto propio por regla,
    // comparación en tiempo constante. Sin secreto válido, 401.
    const ruleHook = path.match(/^\/api\/automation\/webhook\/([a-zA-Z0-9_-]+)$/);
    if (ruleHook && method === 'POST') {
      const rule = automation.rule(ruleHook[1]);
      if (!rule || rule.trigger.type !== 'webhook'
          || !safeEqual(req.headers['x-deck-secret'], rule.trigger.secret)) {
        return json(res, 401, { ok: false, error: 'No autorizado' });
      }
      if (!rule.enabled) return json(res, 200, { ok: true, skipped: 'regla pausada' });
      const body = await readBody(req);
      const result = await automation.fire(rule, 'webhook entrante',
        { body: body && typeof body === 'object' ? body : {} });
      return json(res, 200, { ok: true, fired: !result.skipped,
        pendingApproval: Boolean(result.pendingApproval) });
    }

    // --- Solo admin / localhost ---
    if (path === '/api/pairing' && method === 'GET') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo desde la PC o con token admin' });
      const connections = runtime.publicMode
        ? (runtime.publicUrl ? [{ url: runtime.publicUrl, kind: 'public' }] : [])
        : connectionUrls(runtime.port);
      const base = runtime.publicMode
        ? runtime.publicUrl
        : primaryPairingUrl(runtime.port, runtime.publicUrl);
      const pairUrl = base ? `${base}/?pair=${auth.pairCode}` : null;
      return json(res, 200, {
        ok: true, code: auth.pairCode,
        urls: connections.map((u) => u.url), connections,
        pairUrl, qrSvg: pairUrl ? qrSvg(pairUrl) : null,
        mdns: runtime.mdns && !runtime.publicMode
          ? { service: '_deck-knj._tcp.local' } : null,
      });
    }
    if (path === '/api/connection' && method === 'GET') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      return json(res, 200, {
        ok: true, mode: runtime.publicMode ? 'public' : 'local',
        connections: runtime.publicMode ? [] : connectionUrls(runtime.port),
        publicUrl: runtime.publicUrl,
        adb: runtime.publicMode
          ? { present: false, devices: [], error: 'USB/adb solo aplica al agente local.' }
          : await adbStatus(),
      });
    }
    if (path === '/api/connection/adb-reverse' && method === 'POST') {
      if (!isAdmin(req) || runtime.publicMode) {
        return json(res, 401, { ok: false, error: 'Solo admin en el agente local' });
      }
      const result = await adbReverse(runtime.port);
      return json(res, result.ok ? 200 : 400, result);
    }
    if (path === '/api/pairing/regenerate' && method === 'POST') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      return json(res, 200, { ok: true, code: auth.regeneratePairCode() });
    }
    if (path === '/api/devices' && method === 'GET') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      return json(res, 200, { ok: true, devices: auth.listDevices().map((d) => ({ ...d, hasOwnLayout: store.hasOwnLayout(d.id) })) });
    }
    const deviceMatch = path.match(/^\/api\/devices\/([a-zA-Z0-9]+)$/);
    if (deviceMatch && method === 'PATCH') {
      const identity = identityOf(req);
      const own = identity?.role === 'device' && identity.deviceId === deviceMatch[1];
      if (!isAdmin(req) && !own) return json(res, 401, { ok: false, error: 'Solo admin o el propio dispositivo' });
      const body = await readBody(req);
      if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
      const profile = auth.updateDeviceProfile(deviceMatch[1], body);
      if (!profile) return json(res, 404, { ok: false, error: 'Dispositivo desconocido' });
      broadcastConfig(`device:${deviceMatch[1]}`, deviceMatch[1]);
      return json(res, 200, { ok: true, profile: { ...profile, hasOwnLayout: store.hasOwnLayout(profile.id) } });
    }
    if (deviceMatch && method === 'DELETE') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      backupBeforeChange('antes de borrar un dispositivo');
      const revoked = auth.revokeDevice(deviceMatch[1]);
      if (revoked) {
        // Borrar una persona no toca a las demás: layout, sesiones IA,
        // aprobaciones, reportes y leídos de ese dispositivo se van.
        store.deleteLayout(deviceMatch[1]);
        ai.deleteOwnerData(deviceMatch[1]);
        automation.forgetDevice(deviceMatch[1]);
        pcAccess.forgetDevice(deviceMatch[1]);
        log.warn('Dispositivo borrado con sus datos', { deviceId: deviceMatch[1] });
      }
      return json(res, 200, { ok: revoked });
    }

    // --- v0.20.0: primer uso, diagnóstico, logs, backup, export/import ---
    if (path === '/api/onboarding' && method === 'GET') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      const devices = auth.listDevices();
      const onboarding = store.onboarding();
      return json(res, 200, { ok: true, version: VERSION,
        mode: runtime.publicMode ? 'public' : 'local',
        onboarding,
        steps: [
          { id: 'agent', label: 'Agente instalado y en marcha', done: true,
            detail: `Deck KNJ v${VERSION} responde en este equipo.` },
          { id: 'pair', label: 'Emparejar tu teléfono con QR', done: devices.length > 0,
            detail: devices.length
              ? `${devices.length} teléfono(s) emparejado(s), cada uno con su layout.`
              : 'Abrí «Acceso y teléfono» y escaneá el QR con la app o la cámara.',
            fix: devices.length ? null : 'Misma Wi-Fi que la PC; si no conecta, probá USB (adb) o Tailscale.' },
          { id: 'template', label: 'Elegir una plantilla', done: Boolean(onboarding.templateId),
            detail: onboarding.templateId
              ? `Plantilla elegida: ${onboarding.templateId}.`
              : 'Elegí una plantilla y se agrega como página a tu layout.',
            fix: null },
          { id: 'ready', label: 'Probar todo y listo', done: Boolean(onboarding.completedAt),
            detail: onboarding.completedAt
              ? 'Primer uso completado. Podés repetir «Probar todo» cuando quieras.'
              : 'Tocá «Probar todo»: agente, pairing, red, OBS, audio y actualización.',
            fix: null },
        ],
        devices: devices.map((d) => ({ ...d, hasOwnLayout: store.hasOwnLayout(d.id) })),
      });
    }
    if (path === '/api/onboarding' && method === 'POST') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      const body = await readBody(req);
      if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
      return json(res, 200, { ok: true, onboarding: store.setOnboarding(body) });
    }
    if (path === '/api/diagnostics' && (method === 'GET' || method === 'POST')) {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      const deep = url.searchParams.get('deep') === '1' || method === 'POST';
      const devices = auth.listDevices();
      const checks = [];
      checks.push(check('agent', 'Agente', 'ok',
        `Deck KNJ v${VERSION} en marcha hace ${Math.max(0, Math.round((Date.now() - startedAt) / 1000))} s (${runtime.publicMode ? 'servidor/Coolify' : 'esta PC'}).`));
      checks.push(devices.length
        ? check('pairing', 'Pairing', 'ok',
          `${devices.length} teléfono(s); ${devices.filter((d) => store.hasOwnLayout(d.id)).length} con layout propio.`)
        : check('pairing', 'Pairing', 'warn', 'Ningún teléfono emparejado todavía.',
          'Escaneá el QR de «Acceso y teléfono» con la app Deck KNJ o la cámara.'));
      const urls = runtime.publicMode
        ? (runtime.publicUrl ? [runtime.publicUrl] : [])
        : connectionUrls(runtime.port).map((u) => u.url);
      checks.push(urls.length
        ? check('network', 'Red', 'ok', `Panel alcanzable en ${urls.join(' · ')}`)
        : check('network', 'Red', 'warn', 'Sin URL pública ni de red local detectada.',
          'En Coolify cargá DECK_PUBLIC_URL; en local revisá que la PC tenga Wi-Fi/LAN.'));
      // OBS: estado cacheado; con deep se prueba de verdad (una conexión).
      let obsState = obs.status();
      if (deep && obsState.configured && diagnosticsObs) {
        obsState = { ...obsState, ...(await diagnosticsObs()) };
      } else if (deep && obsState.configured) {
        const probe = await obs.probe();
        obsState = { ...obs.status(), connected: Boolean(probe.ok),
          currentScene: probe.currentScene || obsState.currentScene,
          lastError: probe.ok ? null : probe.error };
      }
      checks.push(!obsState.configured
        ? check('obs', 'OBS', 'info', 'Sin OBS configurado (opcional).',
          'Si transmitís, configuralo en el editor → OBS.')
        : obsState.connected
          ? check('obs', 'OBS', 'ok', `Conectado${obsState.currentScene ? ` · escena ${obsState.currentScene}` : ''}.`)
          : check('obs', 'OBS', 'warn',
            `Configurado pero sin conexión${obsState.lastError ? `: ${obsState.lastError}` : ''}.`,
            'Abrí OBS, activá obs-websocket y tocá «Probar conexión» en el editor.'));
      if (runtime.publicMode) {
        checks.push(check('audio', 'Audio de la PC', 'info',
          'En servidor no hay audio local; eso vive en el agente de tu PC.'));
      } else {
        const audio = diagnosticsAudio
          ? await diagnosticsAudio()
          : await audioStatus({ local: true, platform: controlPlatform,
            ...(controlExec ? { execImpl: controlExec } : {}) });
        checks.push(audio?.ok
          ? check('audio', 'Audio de la PC', 'ok',
            `Volumen ${audio.volume ?? '—'}%${Array.isArray(audio.apps) ? ` · ${audio.apps.length} app(s) sonando` : ''}.`)
          : check('audio', 'Audio de la PC', 'warn',
            audio?.error || 'No se pudo leer el audio de esta PC.',
            'Revisá que haya un dispositivo de salida activo; en Windows el control por app usa WASAPI.'));
      }
      const update = await autoUpdater.status({ admin: true }).catch(() => null);
      checks.push(update?.updateAvailable
        ? check('update', 'Actualización', 'warn',
          `Hay una versión nueva: v${update.latest} (tenés v${VERSION}).`,
          'Tocá «Actualizar ahora» en el banner o en Actualización.')
        : check('update', 'Actualización', update ? 'ok' : 'info',
          update ? `Estás en la última versión conocida (v${VERSION}).`
            : 'No se pudo consultar GitHub Releases ahora.',
          update ? null : 'Revisá internet; el chequeo se repite solo.'));
      const latestBackup = backups.latest();
      checks.push(latestBackup
        ? check('backup', 'Backup local', 'ok',
          `Último backup ${latestBackup.createdAt} (${latestBackup.files.length} archivo(s)).`)
        : check('backup', 'Backup local', 'warn', 'Todavía no hay backup.',
          'Tocá «Crear backup ahora» en Diagnóstico y backup.'));
      // Lectura de la PC (v0.24.0): nivel por teléfono y elevación.
      if (runtime.publicMode || demo) {
        checks.push(check('pc-access', 'Permisos de la PC', 'info',
          'Bloqueada en servidor/demo: nunca se leen archivos del servidor.'));
      } else {
        const elev = await pcElevation();
        const withAccess = devices.filter((d) => pcAccess.levelFor(d.id) !== 'none').length;
        checks.push(check('pc-access', 'Permisos de la PC', 'ok',
          `${withAccess}/${devices.length} teléfono(s) con lectura de la PC · agente ${elev.elevated ? 'elevado (lee también lo protegido)' : 'sin elevar (lee lo de tu usuario)'}.`,
          elev.elevated ? null : 'Para leer lo protegido del sistema: editor → Permisos de la PC, o iniciá el agente como administrador.'));
      }
      const errors24 = log.errorCount();
      checks.push(errors24
        ? check('logs', 'Errores recientes', 'warn',
          `${errors24} error(es) en las últimas 24 h. Mirá «Últimos errores» abajo.`)
        : check('logs', 'Errores recientes', 'ok', 'Sin errores en las últimas 24 h.'));
      const summary = summarizeChecks(checks);
      log.info('Diagnóstico ejecutado', { deep, overall: summary.overall });
      return json(res, 200, { ok: true, version: VERSION, deep, checks, summary,
        backups: backups.list(), logs: log.list(30) });
    }
    if (path === '/api/logs' && method === 'GET') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      return json(res, 200, { ok: true, logs: log.list(url.searchParams.get('limit') || 100) });
    }
    if (path === '/api/logs/clear' && method === 'POST') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      log.clear();
      log.info('Logs limpiados desde el editor');
      return json(res, 200, { ok: true, logs: log.list(30) });
    }
    if (path === '/api/backup' && method === 'GET') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      return json(res, 200, { ok: true, backups: backups.list() });
    }
    if (path === '/api/backup' && method === 'POST') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      const body = await readBody(req);
      const backup = backups.create(body?.reason || 'manual desde el editor');
      return json(res, 200, { ok: true, backup, backups: backups.list() });
    }
    if (path === '/api/backup/restore' && method === 'POST') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      const body = await readBody(req);
      if (!body?.id) return json(res, 400, { ok: false, error: 'Falta id del backup' });
      backupBeforeChange('antes de restaurar un backup');
      const result = backups.restore(body.id);
      if (!result.ok) return json(res, 400, result);
      // Recargar en caliente: config, dispositivos, IA, reglas y OBS.
      try {
        store.reload(); auth.reload(); ai.reload(); automation.reload();
        connectionsStore.reload(); pcAccess.reload();
        refreshResolvedConnections();
        applyAllConnections();
        obsConfigStore.reload();
        obs.setConfig(loadObsConfig(env, store.config.obs, obsConfigStore.settings));
      } catch (e) {
        log.error('Backup restaurado pero la recarga falló', { error: e.message });
        return json(res, 200, { ...result, restartRequired: true,
          error: 'Restaurado en disco; reiniciá el agente para aplicar todo.' });
      }
      broadcastConfig('shared');
      for (const d of auth.listDevices()) broadcastConfig(`device:${d.id}`, d.id);
      return json(res, 200, { ...result, restartRequired: false, backups: backups.list() });
    }
    if (path === '/api/export' && method === 'GET') {
      const identity = identityOf(req);
      const requested = url.searchParams.get('layout')
        || (identity?.role === 'device' ? `device:${identity.deviceId}` : 'shared');
      const target = resolveLayoutParam(requested);
      if (target.error) return json(res, target.status, { ok: false, error: target.error });
      const own = identity?.role === 'device' && target.deviceId === identity.deviceId;
      if (!isAdmin(req) && !own) {
        return json(res, 403, { ok: false, error: 'Solo podés exportar tu propia configuración.' });
      }
      const profile = target.deviceId ? auth.device(target.deviceId) : null;
      return json(res, 200, { ok: true,
        export: store.exportLayout(target.layout, profile) });
    }
    if (path === '/api/import' && method === 'POST') {
      const identity = identityOf(req);
      const body = await readBody(req);
      if (!body?.data) return json(res, 400, { ok: false, error: 'Falta el archivo exportado (data).' });
      const requested = body.layout
        || (identity?.role === 'device' ? `device:${identity.deviceId}` : 'shared');
      const target = resolveLayoutParam(requested);
      if (target.error) return json(res, target.status, { ok: false, error: target.error });
      const own = identity?.role === 'device' && target.deviceId === identity.deviceId;
      if (!isAdmin(req) && !own) {
        return json(res, 403, { ok: false, error: 'Solo podés importar en tu propia configuración.' });
      }
      backupBeforeChange('antes de importar configuración');
      const result = store.importLayout(target.layout, body.data);
      if (!result.ok) return json(res, 400, result);
      let profile = null;
      if (target.deviceId && body.data.profile) {
        profile = auth.updateDeviceProfile(target.deviceId, body.data.profile);
      }
      broadcastConfig(result.layout, result.deviceId);
      log.info('Configuración importada', { layout: result.layout });
      return json(res, 200, { ...result, profile });
    }
    if (path === '/api/config' && method === 'PUT') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin/localhost puede editar' });
      const body = await readBody(req);
      if (!body?.pages) return json(res, 400, { ok: false, error: 'Falta pages[]' });
      const target = resolveLayoutParam(body.layout);
      if (target.error) return json(res, target.status, { ok: false, error: target.error });
      const result = store.updateLayout(target.layout,
        { pages: body.pages, appearance: body.appearance });
      if (result.ok) broadcastConfig(result.layout, result.deviceId);
      return json(res, result.ok ? 200 : 400, result);
    }
    if (path === '/api/config/layout' && method === 'DELETE') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin/localhost puede editar' });
      const target = resolveLayoutParam(url.searchParams.get('layout'));
      if (target.error) return json(res, target.status, { ok: false, error: target.error });
      if (target.layout === 'shared') {
        return json(res, 400, { ok: false,
          error: 'El layout compartido no se borra; solo el propio de un dispositivo.' });
      }
      const deleted = store.deleteLayout(target.deviceId);
      if (deleted) broadcastConfig(target.layout, target.deviceId);
      return json(res, 200, { ok: true, deleted, layout: target.layout,
        deviceId: target.deviceId, version: store.version });
    }
    if (path === '/api/events' && method === 'GET') {
      if (!isDeviceOrAdmin(req)) return json(res, 401, { ok: false, error: 'Falta pairing/token' });
      const identity = identityOf(req);
      const client = {
        res,
        role: identity?.role || null,
        deviceId: identity?.deviceId || null,
        admin: isAdmin(req),
      };
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      const layout = client.deviceId && store.hasOwnLayout(client.deviceId)
        ? `device:${client.deviceId}` : 'shared';
      res.write(`event: config\ndata: ${JSON.stringify({
        version: store.version, layout, deviceId: client.deviceId,
      })}\n\n`);
      eventClients.add(client);
      const heartbeat = setInterval(() => {
        try { res.write(': latido\n\n'); } catch { clearInterval(heartbeat); }
      }, 25000);
      heartbeat.unref?.();
      req.on('close', () => { clearInterval(heartbeat); eventClients.delete(client); });
      return;
    }
    // --- Dispositivo emparejado o admin ---
    // Todo lo demás exige token: en modo público solo quedan abiertos
    // /api/health, los estáticos, /api/pair (con código) y webhooks
    // con su secreto.
    if (!isDeviceOrAdmin(req)) return json(res, 401, { ok: false, error: 'Falta pairing/token' });

    if (path === '/api/widgets' && method === 'GET') {
      const addons = loadAddons(dir);
      return json(res, 200, { ok: true,
        widgets: [...WIDGETS, ...addonWidgetDefs(addons.addons)],
        templates: TEMPLATE_META, addons: addons.addons });
    }
    const templateMatch = path.match(/^\/api\/templates\/([a-z-]+)$/);
    if (templateMatch && method === 'GET') {
      const make = TEMPLATES[templateMatch[1]];
      if (!make) return json(res, 404, { ok: false, error: 'Plantilla desconocida' });
      return json(res, 200, { ok: true, page: make() });
    }

    if (path === '/api/qr' && method === 'GET') {
      const text = (url.searchParams.get('text') || '').slice(0, 500);
      if (!text) return json(res, 400, { ok: false, error: 'Falta text' });
      try {
        return json(res, 200, { ok: true, svg: qrSvg(text) });
      } catch {
        return json(res, 400, { ok: false, error: 'Texto demasiado largo para un QR' });
      }
    }
    // Proxy de lectura para widgets web (RSS, estado de sitio): el
    // navegador no puede leer feeds por CORS. Solo http(s) público:
    // se bloquean localhost, .local y rangos privados (anti-SSRF).
    if (path === '/api/proxy' && method === 'GET') {
      const target = url.searchParams.get('url') || '';
      let parsed;
      try { parsed = new URL(target); } catch { parsed = null; }
      if (!parsed || !['http:', 'https:'].includes(parsed.protocol)
          || isPrivateHost(parsed.hostname)) {
        return json(res, 400, { ok: false, error: 'URL no permitida' });
      }
      const started = Date.now();
      try {
        const upstream = await fetch(parsed, {
          redirect: 'follow',
          signal: AbortSignal.timeout(8000),
          headers: { 'User-Agent': 'DeckKNJ/0.10 (+https://deck.knjpro.site)' },
        });
        const buf = Buffer.from(await upstream.arrayBuffer());
        const body = buf.subarray(0, 512 * 1024).toString('utf8');
        return json(res, 200, { ok: true, status: upstream.status,
          ms: Date.now() - started, body });
      } catch (e) {
        return json(res, 200, { ok: false, status: null,
          ms: Date.now() - started, error: 'No respondió' });
      }
    }
    if (path === '/api/config' && method === 'GET') {
      const identity = identityOf(req);
      const admin = isAdmin(req);
      const requested = url.searchParams.get('layout');
      let view;
      if (requested) {
        const target = resolveLayoutParam(requested);
        if (target.error) return json(res, target.status, { ok: false, error: target.error });
        const ownRequest = identity?.role === 'device'
          && target.deviceId === identity.deviceId;
        if (!admin && !ownRequest) {
          return json(res, 403, { ok: false,
            error: 'Solo admin puede pedir el layout de otro dispositivo.' });
        }
        view = store.publicView(target.layout);
      } else if (identity?.role === 'device') {
        // Su layout propio si existe; si no, el compartido. deviceId
        // siempre el propio, hasOwnLayout dice cuál recibió.
        const own = store.hasOwnLayout(identity.deviceId);
        view = store.publicView(own ? `device:${identity.deviceId}` : 'shared');
        view.deviceId = identity.deviceId;
        view.hasOwnLayout = own;
      } else {
        view = store.publicView('shared');
      }
      return json(res, 200, {
        ok: true, mode: runtime.publicMode ? 'public' : 'local', demo, ...view,
        // Solo admin/editor: lista para elegir layout por teléfono.
        ...(admin ? { devices: auth.listDevices().map((d) => ({ ...d, hasOwnLayout: store.hasOwnLayout(d.id) })),
          layouts: store.layoutIds() } : {}),
        ...(identity?.role === 'device' ? { profile: auth.device(identity.deviceId) } : {}),
      });
    }
    if (path === '/api/stats' && method === 'GET') {
      if (demo) {
        const t = Date.now() / 1000;
        return json(res, 200, { ok: true, mode: 'demo', demo: true,
          stats: { at: new Date().toISOString(), demo: true,
            cpu: { percent: Math.round(35 + 20 * Math.sin(t / 7)), cores: 8, model: 'CPU de demostración' },
            ram: { total: 16e9, free: 7e9, usedPercent: 56 },
            disk: { total: 512e9, free: 210e9, usedPercent: 59 },
            network: null, temperature: 52,
            system: { hostname: 'demo', platform: 'demo', uptimeSec: 3600, load: [0.4, 0.3, 0.2] },
            processes: [], gpu: null, pcBattery: null, extras: null },
          webhooks: {}, history: history.view() });
      }
      const stats = await collectStats();
      history.record(stats);
      return json(res, 200, { ok: true, mode: runtime.publicMode ? 'public' : 'local',
        stats, webhooks: auth.webhookValues(), history: history.view() });
    }
    if (path === '/api/update' && method === 'GET') {
      return json(res, 200, await autoUpdater.status({ admin: isAdmin(req) }));
    }
    if (path === '/api/update/check' && method === 'POST') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      await updateChecker.check({ force: true });
      return json(res, 200, await autoUpdater.status({ admin: true }));
    }
    // Actualizar desde la release: solo admin y nunca en público
    // (AutoUpdater devuelve 403 en servidor/Coolify: ahí manda deploy).
    if (path === '/api/update/apply' && method === 'POST') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin puede actualizar' });
      const result = await autoUpdater.apply();
      const { status, ...body } = result;
      json(res, status || 200, body);
      if (result.ok && result.restartAgent) {
        // Dar tiempo a que la respuesta llegue y salir: el instalador
        // (Windows) o el gestor de servicios/helper relanza el agente.
        setTimeout(() => {
          try { obs.close(); } catch { /* ya cerrado */ }
          server.close(() => {});
          (updateExit || (() => process.exit(0)))();
        }, 600).unref?.();
      }
      return;
    }
    if (path === '/api/ping' && method === 'GET') {
      const result = await pingHost(
        url.searchParams.get('host'), url.searchParams.get('port'),
        { lookupImpl: pingLookup || undefined, connectImpl: pingConnect || undefined });
      const { status, ...body } = result;
      return json(res, status || 200, body);
    }
    // Control de procesos/teclas: solo agente local (en público, 403).
    if (path === '/api/control/config' && method === 'GET') {
      return json(res, 200, { ok: true,
        ...controlView(store.config, { local: !runtime.publicMode }) });
    }
    if (path === '/api/process/control' && method === 'POST') {
      const body = await readBody(req);
      if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
      const result = await controlProcess(body, {
        local: !runtime.publicMode, config: store.config,
        platform: controlPlatform,
        ...(controlExec ? { execImpl: controlExec } : {}),
        ...(processName ? { nameResolver: processName } : {}),
      });
      const { status, ...rest } = result;
      return json(res, status || 200, rest);
    }
    if (path === '/api/keys' && method === 'POST') {
      const body = await readBody(req);
      if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
      const result = await sendKeyCombo(body, {
        local: !runtime.publicMode, config: store.config,
        platform: controlPlatform,
        ...(controlExec ? { execImpl: controlExec } : {}),
      });
      const { status, ...rest } = result;
      return json(res, status || 200, rest);
    }
    // Atajo web (v0.26.0): abre en la PC, nunca en el teléfono.
    // Exige pairing/admin (gate de arriba); público/demo: 403 claro.
    if (path === '/api/open-url' && method === 'POST') {
      const body = await readBody(req);
      if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
      const identity = identityOf(req);
      const who = isAdmin(req) ? 'admin'
        : (auth.device(identity?.deviceId)?.name || identity?.deviceId || 'dispositivo');
      const result = openShortcutOnPc(body.url,
        { who, source: String(body.source || 'atajo').slice(0, 40) });
      const { status, ...rest } = result;
      return json(res, status || 200, rest);
    }
    if (path === '/api/actions/catalog' && method === 'GET') {
      return json(res, 200, pcActionCatalog({
        platform: controlPlatform, local: !runtime.publicMode,
        config: store.config }));
    }
    const actionMatch = path.match(/^\/api\/actions\/([a-zA-Z0-9_-]+)$/);
    if (actionMatch && method === 'POST') {
      if (demo) return json(res, 403, { ok: false, error: 'Modo demo: no se controla nada real.' });
      const body = await readBody(req);
      if (findPcAction(actionMatch[1])) {
        const result = await withControlBusy(() => runPcAction(actionMatch[1], {
          local: !runtime.publicMode, confirm: body?.confirm === true,
          platform: controlPlatform,
          ...(controlExec ? { execImpl: controlExec } : {}) }));
        const { status, ...rest } = result;
        return json(res, status || 200, rest);
      }
      const result = runAction(findAction(store.config, actionMatch[1]),
        { local: !runtime.publicMode && !demo, platform: controlPlatform,
          ...(openUrlSpawn ? { spawnImpl: openUrlSpawn } : {}) });
      if (result.openedOnPc) {
        log.info('Acción URL abierta en la PC', { action: actionMatch[1], host: result.host });
      }
      return json(res, result.ok ? 200 : 403, result);
    }
    const mediaMatch = path.match(/^\/api\/media\/([a-z-]+)$/);
    if (mediaMatch && method === 'POST') {
      if (demo) return json(res, 403, { ok: false, error: 'Modo demo: no se controla nada real.' });
      const result = await runMedia(mediaMatch[1]);
      return json(res, result.ok ? 200 : 400, result);
    }

    // --- IA (v0.7.0): proxy del agente, clave nunca al panel ---
    if (path === '/api/ai/providers' && method === 'GET') {
      return json(res, 200, { ok: true, providers: ai.providersView(),
        configured: ai.providersView().some((p) => p.configured) });
    }
    if (path === '/api/ai/config-info' && method === 'GET') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      return json(res, 200, { ok: true, providers: ai.providersView(),
        envVars: AI_ENV_VARS.map(([name, description]) => ({ name, description })) });
    }
    if (path === '/api/ai/usage' && method === 'GET') {
      const q = url.searchParams;
      return json(res, 200, { ok: true, usage: ai.usageSummary({
        providerId: q.get('provider') || null, model: q.get('model') || null,
        monthlyTokenLimit: q.get('monthlyTokenLimit'),
        monthlyRequestLimit: q.get('monthlyRequestLimit'),
        priceInputPer1M: q.get('priceInputPer1M'),
        priceOutputPer1M: q.get('priceOutputPer1M'),
        currency: q.get('currency') || null,
      }) });
    }
    if (path === '/api/ai/health' && (method === 'GET' || method === 'POST')) {
      const body = method === 'POST' ? await readBody(req) : {};
      return json(res, 200, { ok: true, health: await ai.health(body?.providerId || url.searchParams.get('provider') || null) });
    }
    if (path === '/api/ai/chat' && method === 'POST') {
      const body = await readBody(req);
      if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
      const result = await ai.chat({ ...body, ownerId: ownerOf(req) });
      return json(res, result.ok ? 200 : 400, result);
    }
    if (path === '/api/ai/sessions' && method === 'GET') {
      return json(res, 200, { ok: true, sessions: ai.sessionsView(ownerOf(req)) });
    }
    const sessionMatch = path.match(/^\/api\/ai\/sessions\/([a-zA-Z0-9]+)$/);
    if (sessionMatch && method === 'GET') {
      const s = ai.getSession(sessionMatch[1], ownerOf(req));
      return s ? json(res, 200, { ok: true, session: s })
        : json(res, 404, { ok: false, error: 'Sesión desconocida' });
    }
    if (sessionMatch && method === 'DELETE') {
      return json(res, 200, { ok: ai.deleteSession(sessionMatch[1], ownerOf(req)) });
    }
    if (sessionMatch && method === 'PATCH') {
      const body = await readBody(req);
      return json(res, 200, { ok: ai.renameSession(sessionMatch[1], body?.name, ownerOf(req)) });
    }
    if (path === '/api/ai/approvals' && method === 'GET') {
      return json(res, 200, { ok: true, approvals: ai.approvalsView(ownerOf(req)) });
    }
    const approvalMatch = path.match(/^\/api\/ai\/approvals\/([a-zA-Z0-9]+)\/decide$/);
    if (approvalMatch && method === 'POST') {
      const body = await readBody(req);
      const result = await ai.decideApproval(approvalMatch[1], body?.decision, {
        // Abrir URL (v0.26.0): al aprobar se abre en la PC del agente
        // local; en público/demo no se abre nada ni va al teléfono.
        open_url: async (a) => {
          const { status, ...rest } = openShortcutOnPc(a.url,
            { who: ownerOf(req), source: 'aprobacion-ia' });
          return rest;
        },
        run_action: async (a) => runAction(findAction(store.config, a.actionId),
          { local: !runtime.publicMode && !demo, platform: controlPlatform,
            ...(openUrlSpawn ? { spawnImpl: openUrlSpawn } : {}) }),
        automation: async (a) => automation.executeApproved(a.ruleId, a.body?.context || {}),
        webhook: async (a) => {
          let parsed;
          try { parsed = new URL(a.url || ''); } catch { parsed = null; }
          const allowedHosts = automation.webhookHosts;
          if (!parsed || !['http:', 'https:'].includes(parsed.protocol)
              || (isPrivateHost(parsed.hostname) && !allowedHosts.includes(parsed.host))) {
            return { ok: false, error: 'Host de webhook no permitido.' };
          }
          const upstream = await fetch(parsed, { method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(a.body || {}),
            signal: AbortSignal.timeout(10000) });
          return upstream.ok
            ? { ok: true, label: `Webhook enviado (HTTP ${upstream.status}).` }
            : { ok: false, error: `El webhook respondió HTTP ${upstream.status}.` };
        },
      }, ownerOf(req));
      return json(res, result.ok ? 200 : 400, result);
    }
    // --- Automatización / MQTT / Home Assistant (v0.8.0) ---
    if (path === '/api/automation/status' && method === 'GET') {
      return json(res, 200, { ok: true, automation: automation.status(),
        mqtt: mqtt.status(), ha: ha.status() });
    }
    if (path === '/api/automation/config-info' && method === 'GET') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      return json(res, 200, { ok: true,
        mqtt: mqtt.status(), ha: ha.status(), webhookHosts: [...automation.webhookHosts],
        envVars: [...AUTOMATION_ENV_VARS, ...MQTT_ENV_VARS, ...HA_ENV_VARS]
          .map(([name, description]) => ({ name, description })) });
    }
    if (path === '/api/automation/rules' && method === 'GET') {
      const admin = isAdmin(req);
      return json(res, 200, { ok: true,
        rules: automation.rules().map((r) => ruleView(r, { admin })) });
    }
    if (path === '/api/automation/rules' && method === 'POST') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin puede crear reglas' });
      const body = await readBody(req);
      if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
      const result = automation.addRule(body);
      return json(res, result.ok ? 200 : 400,
        result.ok ? { ok: true, rule: ruleView(result.rule, { admin: true }) } : result);
    }
    const ruleMatch = path.match(/^\/api\/automation\/rules\/([a-zA-Z0-9_-]+)(\/run)?$/);
    if (ruleMatch && method === 'PUT' && !ruleMatch[2]) {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin puede editar reglas' });
      const body = await readBody(req);
      const result = automation.updateRule(ruleMatch[1], body || {});
      return json(res, result.ok ? 200 : 400,
        result.ok ? { ok: true, rule: ruleView(result.rule, { admin: true }) } : result);
    }
    if (ruleMatch && method === 'DELETE' && !ruleMatch[2]) {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin puede borrar reglas' });
      return json(res, 200, { ok: automation.deleteRule(ruleMatch[1]) });
    }
    if (ruleMatch && method === 'POST' && ruleMatch[2]) {
      const rule = automation.rule(ruleMatch[1]);
      if (!rule) return json(res, 404, { ok: false, error: 'Regla desconocida' });
      const result = await automation.fire(rule, 'manual desde el panel', {}, { force: true });
      return json(res, 200, result);
    }
    if (path === '/api/automation/history' && method === 'GET') {
      return json(res, 200, { ok: true, history: automation.history(50) });
    }
    if (path === '/api/automation/notifications' && method === 'GET') {
      return json(res, 200, { ok: true,
        notifications: automation.notifications(50, ownerOf(req)),
        unread: automation.unreadCount(ownerOf(req)) });
    }
    if (path === '/api/automation/notifications/read' && method === 'POST') {
      const body = await readBody(req);
      if (!body?.id) return json(res, 400, { ok: false, error: 'Falta id' });
      if (!automation.markNotificationRead(body.id, ownerOf(req))) {
        return json(res, 404, { ok: false, error: 'Notificación desconocida' });
      }
      const unread = automation.unreadCount(ownerOf(req));
      broadcast('notifications', { unread });
      return json(res, 200, { ok: true, unread });
    }
    if (path === '/api/automation/notifications/read-all' && method === 'POST') {
      const marked = automation.markAllNotificationsRead(ownerOf(req));
      broadcast('notifications', { unread: 0 }, (c) => c.admin || c.deviceId === ownerOf(req));
      return json(res, 200, { ok: true, marked, unread: 0 });
    }
    if (path === '/api/device/report' && method === 'POST') {
      const body = await readBody(req);
      return json(res, 200, { ok: true, report: automation.reportDevice(body || {}, ownerOf(req)) });
    }
    if (path === '/api/mqtt/status' && method === 'GET') {
      return json(res, 200, { ok: true, mqtt: mqtt.status() });
    }
    if (path === '/api/mqtt/value' && method === 'GET') {
      const topic = url.searchParams.get('topic') || '';
      // Suscribir al vuelo lo que el widget pide: el dueño lo puso en su panel.
      if (topic && mqtt.config) await mqtt.subscribe(topic);
      return json(res, 200, { ok: true, configured: Boolean(mqtt.config),
        connected: mqtt.connected, value: topic ? mqtt.value(topic) : null,
        error: mqtt.config ? mqtt.lastError : mqtt.status().error });
    }
    if (path === '/api/mqtt/publish' && method === 'POST') {
      const body = await readBody(req);
      const result = await mqtt.publish(body?.topic, body?.payload ?? '',
        { retain: Boolean(body?.retain) });
      return json(res, result.ok ? 200 : 400, result);
    }
    if (path === '/api/ha/dashboard' && method === 'GET') {
      const result = await ha.dashboard();
      return json(res, result.ok ? 200 : 400, result);
    }
    if (path === '/api/slack/status' && method === 'GET') {
      const result = await slack.summary({
        channel: url.searchParams.get('channel') || null });
      return json(res, 200, result);
    }
    if (path === '/api/slack/send' && method === 'POST') {
      if (demo) return json(res, 403, { ok: false, error: 'Modo demo: no se envía nada real.' });
      const body = await readBody(req);
      const result = await slack.send(body?.text, { channel: body?.channel });
      return json(res, result.ok ? 200 : 400, result);
    }
    if (path === '/api/addons' && method === 'GET') {
      const result = loadAddons(dir);
      return json(res, 200, { ok: true, addons: result.addons,
        errors: result.errors,
        hint: 'Manifiestos JSON declarativos en data/addons/ (sin código). Ver docs/ADDONS.md.' });
    }
    if (path === '/api/active-page' && method === 'GET') {
      return json(res, 200, { ok: true, activePage: store.activePage(),
        state: activePageState, local: !runtime.publicMode });
    }
    if (path === '/api/active-page' && method === 'POST') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      const body = await readBody(req);
      if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
      const saved = store.setActivePage(body);
      pollActivePage.last = null;
      pollActivePage().catch(() => {});
      return json(res, 200, { ok: true, activePage: saved, state: activePageState });
    }
    if (path === '/api/ha/status' && method === 'GET') {
      const health = ha.configured ? await ha.health() : ha.status();
      return json(res, 200, { ok: true, ha: health });
    }
    if (path === '/api/ha/entities' && method === 'GET') {
      const result = await ha.entities({
        domain: url.searchParams.get('domain') || null,
        refresh: url.searchParams.get('refresh') === '1',
      });
      return json(res, result.ok ? 200 : 400, result);
    }
    const haState = path.match(/^\/api\/ha\/state\/(.+)$/);
    if (haState && method === 'GET') {
      const result = await ha.state(decodeURIComponent(haState[1]));
      return json(res, result.ok ? 200 : 400, result);
    }
    if (path === '/api/ha/service' && method === 'POST') {
      if (demo) return json(res, 403, { ok: false, error: 'Modo demo: no se controla nada real.' });
      const body = await readBody(req);
      const result = await ha.callService(body?.entityId, body?.service, body || {});
      return json(res, result.ok ? 200 : 400, result);
    }
    // --- Fase 7: OBS / audio / sesiones locales / estado KNJ ---
    // Config OBS desde el editor (v0.15.1): solo admin (local o token
    // admin en modo público). La contraseña nunca se devuelve.
    if (path === '/api/obs/config' && method === 'GET') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      return json(res, 200, { ok: true, obs: obs.status() });
    }
    if ((path === '/api/obs/config' && method === 'PUT')
        || (path === '/api/obs/config/test' && method === 'POST')) {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      const body = await readBody(req);
      if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
      const sameTarget = obs.config
        && String(body.host || '').trim().replace(/^wss?:\/\//i, '').split('/')[0]
          .replace(/:\d+$/, '').replace(/^\[(.*)\]$/, '$1') === obs.config.hostname
        && Number(body.port || obs.config.port) === obs.config.port
        && Boolean(body.tls) === Boolean(obs.config.tls);
      const normalized = normalizeObsSettings(body, {
        existingPassword: body.password === undefined && sameTarget
          ? obs.config.password : null,
      });
      if (!normalized.ok) {
        return json(res, 400, { ok: false, errors: normalized.errors,
          error: normalized.errors.join(' ') });
      }
      const config = obsConfigFromSettings(normalized.settings, 'panel');
      if (path.endsWith('/test')) {
        const result = await obs.probe(config);
        return json(res, result.ok ? 200 : 400,
          { ...result, saved: false, obs: { ...obs.status(), ...result } });
      }
      obsConfigStore.save(normalized.settings);
      obs.setConfig(config);
      const result = await obs.probe();
      return json(res, 200, { ok: true, saved: true,
        connected: Boolean(result.ok), currentScene: result.currentScene || null,
        ...(result.ok ? {} : { error: result.error }),
        obs: obs.status() });
    }
    if (path === '/api/obs/config' && method === 'DELETE') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      obsConfigStore.clear();
      obs.setConfig(loadObsConfig(env, store.config.obs, null));
      return json(res, 200, { ok: true, saved: false, obs: obs.status() });
    }
    if (path === '/api/obs/status' && method === 'GET') {
      return json(res, 200, { ok: true, obs: obs.status() });
    }
    if (path === '/api/obs/state' && method === 'GET') {
      const state = await obs.state();
      return json(res, 200, { ok: state.ok, obs: state });
    }
    if (path === '/api/obs/action' && method === 'POST') {
      if (demo) return json(res, 403, { ok: false, error: 'Modo demo: no se controla nada real.' });
      const body = await readBody(req);
      if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
      const result = await obs.action(body);
      return json(res, result.ok ? 200 : 400, result);
    }
    if (path === '/api/audio/status' && method === 'GET') {
      const audio = await audioStatus({ local: !runtime.publicMode,
        platform: controlPlatform,
        ...(controlExec ? { execImpl: controlExec } : {}) });
      return json(res, 200, { ok: audio.ok, audio });
    }
    if (path === '/api/audio/action' && method === 'POST') {
      if (demo) return json(res, 403, { ok: false, error: 'Modo demo: no se controla nada real.' });
      const body = await readBody(req);
      if (!body) return json(res, 400, { ok: false, error: 'JSON inválido' });
      const result = await audioAction(body, { local: !runtime.publicMode,
        platform: controlPlatform,
        ...(controlExec ? { execImpl: controlExec } : {}) });
      const { status, ...rest } = result;
      return json(res, status || 200, rest);
    }
    if (path === '/api/ai/local-sessions' && method === 'GET') {
      const result = localAiSessions({ env, local: !runtime.publicMode,
        dirs: localAiDirOverrides });
      return json(res, 200, { ok: result.ok, localAi: result });
    }
    if (path === '/api/knj/status' && method === 'GET') {
      const state = await knjStatus.state({
        refresh: url.searchParams.get('refresh') === '1' });
      return json(res, 200, { ok: state.ok, knj: state });
    }
    if (path === '/api/phase7/config-info' && method === 'GET') {
      if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Solo admin' });
      return json(res, 200, { ok: true, obs: obs.status(),
        knj: knjStatus.status(),
        envVars: [...OBS_ENV_VARS, ...KNJ_ENV_VARS, ...LOCAL_AI_ENV_VARS, ...SLACK_ENV_VARS]
          .map(([name, description]) => ({ name, description })) });
    }
    return json(res, 404, { ok: false, error: 'Ruta desconocida' });
  }

  async function serveStatic(req, res, url) {
    let path = decodeURIComponent(url.pathname);
    if (path === '/') path = '/index.html';
    if (path === '/editor') path = '/editor.html';
    if (path === '/privacidad') path = '/privacidad.html';
    const file = normalize(join(PUBLIC, path));
    if (!file.startsWith(PUBLIC) || !existsSync(file)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('No encontrado');
    }
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[extname(file)] || 'application/octet-stream',
      // HTML/CSS/JS siempre revalidan: un teléfono con CSS viejo en caché
      // quedaba con la pantalla de pairing fija tras emparejar.
      'Cache-Control': ['.html', '.css', '.js', '.webmanifest'].includes(extname(file))
        ? 'no-cache' : 'public, max-age=86400',
    });
    res.end(body);
  }

  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const handler = url.pathname.startsWith('/api/') ? api : serveStatic;
    Promise.resolve(handler(req, res, url)).catch((e) => {
      log.error('Error atendiendo un pedido', { error: e.message, path: url.pathname });
      console.error('Error:', e);
      if (!res.headersSent) json(res, 500, { ok: false, error: 'Error interno' });
    });
  });

  server.on('listening', () => { if (mdnsSyncEnabled) syncMdns(); });
  server.on('close', () => {
    obs.close(); updateChecker.stop(); autoUpdateScheduler.stop();
    if (mdnsHandle) {
      try { (mdnsHandle.stop || mdnsHandle.close)?.call(mdnsHandle); } catch { /* ya cerrado */ }
      mdnsHandle = null;
    }
  });
  return { server, store, auth, runtime, broadcastConfig, broadcast, eventClients,
    ai, automation, mqtt, ha, history, updateChecker, autoUpdater, autoUpdateScheduler, obs, obsConfigStore, knjStatus,
    log, backups, slack, connectionsStore, pcAccess, pcLive, syncMdns,
    applyConnectionSection, testConnectionSection,
    get demo() { return demo; },
    get resolvedConnections() { return resolvedConnections; },
    activePageState: () => activePageState };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const agent = createAgent({ env: process.env });
  const { server, auth, runtime, updateChecker, log } = agent;
  installProcessGuards(log);
  updateChecker.start(); // chequeo al arrancar + periódico (GitHub Releases)
  if (!runtime.publicMode) {
    // v0.27.2: si el instalador reemplaza los archivos con este proceso
    // vivo (editor nuevo, API vieja), detectarlo y reiniciar solo con el
    // código nuevo. En servidor/Coolify manda el deploy, nunca esto.
    startDiskVersionWatch({ rootDir: ROOT, current: VERSION,
      onMismatch: ({ current, onDisk }) => {
        log.warn('Archivos actualizados bajo el agente en marcha; reiniciando', { current, onDisk });
        console.log(`Deck KNJ: los archivos son v${onDisk} y el agente v${current}; reiniciando solo…`);
        import('node:child_process').then(({ spawn }) => {
          const helper = 'const {spawn}=require("node:child_process");'
            + 'setTimeout(()=>{const c=spawn(process.execPath,["src/agent.js"],'
            + `{cwd:${JSON.stringify(ROOT)},detached:true,stdio:"ignore"});c.unref();},1500);`;
          const child = spawn(process.execPath, ['-e', helper],
            { detached: true, stdio: 'ignore' });
          child.unref();
          setTimeout(() => process.exit(0), 300).unref?.();
        }).catch(() => process.exit(0));
      } });
    // Pidfile propio: la bandeja y el instalador lo usan para cerrar
    // ESTE agente aunque no lo haya arrancado la bandeja.
    import('node:fs').then(({ mkdirSync, writeFileSync }) => {
      try {
        mkdirSync(runtime.dataDir, { recursive: true });
        writeFileSync(join(runtime.dataDir, 'agent.pid'), String(process.pid));
      } catch { /* sin pidfile igual funciona */ }
    }).catch(() => {});
  }
  listenWithFallback(server, { port: runtime.port, host: runtime.host,
    publicMode: runtime.publicMode, log }).then(({ port, changed }) => {
    runtime.port = port;
    if (changed) log.warn('Agente escuchando en puerto alternativo', { port });
    console.log(`Deck KNJ v${VERSION} — agente en marcha${runtime.publicMode ? ' (modo público)' : ''}`);
    if (runtime.publicMode) {
      console.log(`  Escuchando en ${runtime.host}:${runtime.port} (detrás del proxy)`);
      if (runtime.publicUrl) console.log(`  Panel: ${runtime.publicUrl}   Editor: ${runtime.publicUrl}/editor`);
    } else {
      for (const u of connectionUrls(runtime.port)) {
        const label = { lan: 'Wi-Fi', tailscale: 'Tailscale', local: 'Esta PC' }[u.kind] || u.kind;
        console.log(`  Panel/editor (${label}): ${u.url}   (editor: ${u.url}/editor)`);
      }
      if (runtime.mdns) {
        const mdns = agent.syncMdns({ explicit: true });
        if (mdns.active) {
          console.log(`  Descubrimiento: http://${mdns.host}:${runtime.port} (mDNS/Bonjour)`);
        }
      } else {
        agent.syncMdns({ explicit: true });
      }
    }
    console.log(`  Código de pairing (un solo uso): ${auth.pairCode}`);
    const pairBase = runtime.publicMode ? runtime.publicUrl
      : primaryPairingUrl(runtime.port, runtime.publicUrl);
    if (pairBase) {
      console.log(`  Escaneá con la cámara del teléfono o la app Deck KNJ:`);
      console.log(qrAscii(`${pairBase}/?pair=${auth.pairCode}`));
    }
    if (auth.adminFromEnv) {
      console.log('  Token admin: fijado por DECK_ADMIN_TOKEN.');
    } else if (auth.adminTokenOnce) {
      console.log(`  Token admin (guardalo, se muestra una sola vez): ${auth.adminTokenOnce}`);
      if (runtime.publicMode) {
        console.log('  AVISO: en modo público conviene fijar DECK_ADMIN_TOKEN en el entorno (Coolify).');
      }
    }
    console.log(runtime.publicMode
      ? '  En el teléfono: escaneá el QR o abrí la URL pública e instalá la PWA.'
      : '  En el teléfono: escaneá el QR (Wi-Fi), usá la app Android o conectá por USB con adb reverse.');
  }).catch((e) => {
    log.error('No se pudo arrancar el agente', { error: e.message });
    console.error(`Deck KNJ no pudo arrancar: ${e.message}`);
    process.exitCode = 1;
  });
}
