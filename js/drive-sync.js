/* Horas EP — Sincronização com Google Apps Script (Leitura Turnos EP + Gravação Horas EP) (v1.0.0) */
(function (global) {
  'use strict';

  const CFG_KEY = 'horas_ep_apps_script_cfg_v1';
  const LOCAL_HOURS_KEY = 'horas_ep_overrides_v1';
  const LOCAL_TURNOS_CACHE_KEY = 'horas_ep_turnos_cache_v1';

  const DEFAULT_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyhES5vW4NKia7WdY8czF-CadZiViqZSixm0RKBe46JwwqKgPQoWurJjHHX2GfEov4pUA/exec';
  const DEFAULT_SECRET = 'k9mP2vL8xQ4nR7zT1wY6jH3';

  function loadCfg() {
    try {
      const raw = localStorage.getItem(CFG_KEY);
      if (!raw) {
        return {
          execUrl: DEFAULT_APPS_SCRIPT_URL,
          secret: DEFAULT_SECRET,
          lastSyncAt: ''
        };
      }
      const p = JSON.parse(raw);
      return {
        execUrl: String(p.execUrl || DEFAULT_APPS_SCRIPT_URL).trim() || DEFAULT_APPS_SCRIPT_URL,
        secret: String(p.secret || DEFAULT_SECRET).trim() || DEFAULT_SECRET,
        lastSyncAt: String(p.lastSyncAt || '')
      };
    } catch (e) {
      return {
        execUrl: DEFAULT_APPS_SCRIPT_URL,
        secret: DEFAULT_SECRET,
        lastSyncAt: ''
      };
    }
  }

  function saveCfg(cfg) {
    try {
      localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    } catch (e) {}
  }

  function loadLocalHoursState() {
    try {
      const raw = localStorage.getItem(LOCAL_HOURS_KEY);
      if (!raw) {
        return {
          overrides: {},     // { "YYYY-MM-DD|elementId": { "T1_0": { customStart, customEnd, diurnoMode, disableMealBonus, note } } }
          graduadosIds: [],  // [elementId, ...] — definido pelo Administrador (Nível 1) para Nível 2 (Graduados de Serviço)
          _updatedAt: 0
        };
      }
      const p = JSON.parse(raw);
      return {
        overrides: (p.overrides && typeof p.overrides === 'object') ? p.overrides : {},
        graduadosIds: Array.isArray(p.graduadosIds) ? p.graduadosIds.map(Number).filter((n) => n > 0) : [],
        _updatedAt: Number(p._updatedAt) || 0
      };
    } catch (e) {
      return { overrides: {}, graduadosIds: [], _updatedAt: 0 };
    }
  }

  function saveLocalHoursState(hoursState) {
    try {
      localStorage.setItem(LOCAL_HOURS_KEY, JSON.stringify(hoursState));
    } catch (e) {}
  }

  function loadCachedTurnosState() {
    try {
      const raw = localStorage.getItem(LOCAL_TURNOS_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveCachedTurnosState(turnosState) {
    try {
      localStorage.setItem(LOCAL_TURNOS_CACHE_KEY, JSON.stringify(turnosState));
    } catch (e) {}
  }

  function extractTurnosStateFromResponse(json) {
    const data = json && json.data ? json.data : null;
    if (!data || typeof data !== 'object') return null;

    if (data.extra && data.extra.turnosEpState && typeof data.extra.turnosEpState === 'object') {
      const inner = data.extra.turnosEpState;
      return {
        ...inner,
        elements: (Array.isArray(inner.elements) && inner.elements.length > 0)
          ? inner.elements
          : (Array.isArray(data.team) ? data.team : []),
        schedules: (Array.isArray(inner.schedules) && inner.schedules.length > 0)
          ? inner.schedules
          : (Array.isArray(data.schedules) ? data.schedules : []),
        swapRules: (Array.isArray(inner.swapRules) && inner.swapRules.length > 0)
          ? inner.swapRules
          : (Array.isArray(data.swaps) ? data.swaps : [])
      };
    }

    if (Array.isArray(data.elements)) return data;

    return {
      elements: Array.isArray(data.team) ? data.team : [],
      schedules: Array.isArray(data.schedules) ? data.schedules : [],
      swapRules: Array.isArray(data.swaps) ? data.swaps : [],
      manualOverrides: {},
      guests: []
    };
  }

  async function fetchTurnosAndHoursFromDrive() {
    const cfg = loadCfg();
    const sep = cfg.execUrl.includes('?') ? '&' : '?';

    // 1. Ler escalas_drive_data.json (Turnos EP — apenas leitura)
    const turnosUrl = `${cfg.execUrl}${sep}key=${encodeURIComponent(cfg.secret)}&_t=${Date.now()}`;
    const resTurnos = await fetch(turnosUrl, { method: 'GET', cache: 'no-store' });
    const rawTurnosText = await resTurnos.text();
    let jsonTurnos = null;
    try {
      jsonTurnos = JSON.parse(rawTurnosText);
    } catch (e) {
      throw new Error(`Resposta inválida do Apps Script (HTTP ${resTurnos.status})`);
    }
    if (!resTurnos.ok || !jsonTurnos || jsonTurnos.ok === false) {
      throw new Error((jsonTurnos && jsonTurnos.error) || `Erro HTTP ${resTurnos.status}`);
    }

    const turnosState = extractTurnosStateFromResponse(jsonTurnos);
    if (turnosState) {
      saveCachedTurnosState(turnosState);
    }

    // 2. Tentar ler horas_ep_data.json (caso o Apps Script já tenha o suporte adicionado)
    let remoteHours = null;
    try {
      const hoursUrl = `${cfg.execUrl}${sep}action=getHours&key=${encodeURIComponent(cfg.secret)}&_t=${Date.now()}`;
      const resHours = await fetch(hoursUrl, { method: 'GET', cache: 'no-store' });
      const rawHoursText = await resHours.text();
      const jsonHours = JSON.parse(rawHoursText);
      if (jsonHours && jsonHours.ok && jsonHours.hoursData && typeof jsonHours.hoursData === 'object') {
        remoteHours = {
          overrides: (jsonHours.hoursData.overrides && typeof jsonHours.hoursData.overrides === 'object') ? jsonHours.hoursData.overrides : {},
          graduadosIds: Array.isArray(jsonHours.hoursData.graduadosIds) ? jsonHours.hoursData.graduadosIds.map(Number) : [],
          _updatedAt: Number(jsonHours.hoursData._updatedAt) || 0
        };
      }
    } catch (e) {
      // Se o Apps Script ainda não tiver a ação getHours, mantém funcionamento normal com cache local
    }

    cfg.lastSyncAt = new Date().toLocaleString('pt-PT');
    saveCfg(cfg);

    return { turnosState, remoteHours };
  }

  async function pushHoursToDrive(hoursState) {
    const cfg = loadCfg();
    const payload = {
      key: cfg.secret,
      secret: cfg.secret,
      action: 'saveHours',
      hoursData: {
        overrides: hoursState.overrides || {},
        graduadosIds: Array.isArray(hoursState.graduadosIds) ? hoursState.graduadosIds : [],
        _updatedAt: Number(hoursState._updatedAt) || Date.now()
      }
    };

    try {
      const res = await fetch(cfg.execUrl, {
        method: 'POST',
        mode: 'cors',
        redirect: 'follow',
        cache: 'no-store',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      const txt = await res.text();
      const json = JSON.parse(txt);
      if (json && json.ok && json.hoursSaved) {
        cfg.lastSyncAt = new Date().toLocaleString('pt-PT');
        saveCfg(cfg);
        return { ok: true, remoteSaved: true };
      }
      return { ok: true, remoteSaved: false };
    } catch (e) {
      return { ok: false, remoteSaved: false, error: e.message || String(e) };
    }
  }

  global.HorasEPDriveSync = {
    DEFAULT_APPS_SCRIPT_URL,
    DEFAULT_SECRET,
    loadCfg,
    saveCfg,
    loadLocalHoursState,
    saveLocalHoursState,
    loadCachedTurnosState,
    fetchTurnosAndHoursFromDrive,
    pushHoursToDrive
  };
})(window);
