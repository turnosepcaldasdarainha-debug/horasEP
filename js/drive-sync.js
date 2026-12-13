/* Horas EP — Sincronização com Google Apps Script (v1.2.1) */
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
        return { execUrl: DEFAULT_APPS_SCRIPT_URL, secret: DEFAULT_SECRET, lastSyncAt: '' };
      }
      const p = JSON.parse(raw);
      return {
        execUrl: String(p.execUrl || DEFAULT_APPS_SCRIPT_URL).trim() || DEFAULT_APPS_SCRIPT_URL,
        secret: String(p.secret || DEFAULT_SECRET).trim() || DEFAULT_SECRET,
        lastSyncAt: String(p.lastSyncAt || '')
      };
    } catch (e) {
      return { execUrl: DEFAULT_APPS_SCRIPT_URL, secret: DEFAULT_SECRET, lastSyncAt: '' };
    }
  }

  function saveCfg(cfg) {
    try {
      localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    } catch (e) {}
  }

  function normalizeHoursPayload(p) {
    const src = (p && typeof p === 'object') ? p : {};
    const cleanDiurno = {};
    if (src.diurnoSchedules && typeof src.diurnoSchedules === 'object') {
      Object.keys(src.diurnoSchedules).forEach((k) => {
        const v = String(src.diurnoSchedules[k] || '');
        const idNum = Number(k);
        if (Number.isFinite(idNum) && idNum > 0 && ['08-16', '08-18', '08-19', '09-17'].includes(v)) {
          cleanDiurno[idNum] = v;
        }
      });
    }

    const chefiaSet = new Set(
      (Array.isArray(src.chefiaIds) ? src.chefiaIds : [])
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0)
    );

    const graduadosSet = new Set(
      (Array.isArray(src.graduadosIds) ? src.graduadosIds : [])
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0 && !chefiaSet.has(n))
    );

    return {
      overrides: (src.overrides && typeof src.overrides === 'object') ? src.overrides : {},
      graduadosIds: Array.from(graduadosSet),
      chefiaIds: Array.from(chefiaSet),
      diurnoSchedules: cleanDiurno,
      _updatedAt: Number(src._updatedAt) || 0
    };
  }

  function loadLocalHoursState() {
    try {
      const raw = localStorage.getItem(LOCAL_HOURS_KEY);
      if (!raw) return normalizeHoursPayload({});
      return normalizeHoursPayload(JSON.parse(raw));
    } catch (e) {
      return normalizeHoursPayload({});
    }
  }

  function saveLocalHoursState(hoursState) {
    try {
      localStorage.setItem(LOCAL_HOURS_KEY, JSON.stringify(normalizeHoursPayload(hoursState)));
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

    let remoteHours = null;
    try {
      const hoursUrl = `${cfg.execUrl}${sep}action=getHours&key=${encodeURIComponent(cfg.secret)}&_t=${Date.now()}`;
      const resHours = await fetch(hoursUrl, { method: 'GET', cache: 'no-store' });
      const rawHoursText = await resHours.text();
      const jsonHours = JSON.parse(rawHoursText);
      if (jsonHours && jsonHours.ok && jsonHours.hoursData && typeof jsonHours.hoursData === 'object') {
        const mergedRemote = {
          ...jsonHours.hoursData,
          _updatedAt: Number(jsonHours._updatedAt || jsonHours.hoursData._updatedAt || 0) || 0
        };
        remoteHours = normalizeHoursPayload(mergedRemote);
      }
    } catch (e) {
      if (jsonTurnos && jsonTurnos.hoursData && typeof jsonTurnos.hoursData === 'object') {
        remoteHours = normalizeHoursPayload(jsonTurnos.hoursData);
      }
    }

    cfg.lastSyncAt = new Date().toLocaleString('pt-PT');
    saveCfg(cfg);

    return { turnosState, remoteHours };
  }

  async function pushHoursToDrive(hoursState) {
    const cfg = loadCfg();
    const clean = normalizeHoursPayload(hoursState);
    const clientTs = Number(clean._updatedAt) || Date.now();
    const payload = {
      key: cfg.secret,
      secret: cfg.secret,
      action: 'saveHours',
      hoursData: {
        ...clean,
        _updatedAt: clientTs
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
        const serverTs = Math.max(clientTs, Number(json._updatedAt || 0) || 0);
        return {
          ok: true,
          remoteSaved: true,
          updatedAt: serverTs,
          hoursData: json.hoursData ? normalizeHoursPayload(json.hoursData) : null
        };
      }
      return {
        ok: true,
        remoteSaved: false,
        error: (json && json.error) || 'Apps Script não devolveu hoursSaved: true'
      };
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
