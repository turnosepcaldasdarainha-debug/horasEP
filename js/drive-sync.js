/* Horas EP — Sincronização Supabase (Drop-in para drive-sync.js) */
(function (global) {
  'use strict';

  const SUPABASE_URL = 'https://zauzqdnppzayqwngpaog.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_gX5hkGh8Ny3tnL2FBDJ-XA_sezNpsM7';

  const CFG_KEY = 'horas_ep_apps_script_cfg_v1';
  const LOCAL_HOURS_KEY = 'horas_ep_overrides_v1';
  const LOCAL_TURNOS_CACHE_KEY = 'horas_ep_turnos_cache_v1';

  const db = (typeof window !== 'undefined' && window.supabase)
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

  function loadCfg() {
    return {
      execUrl: SUPABASE_URL,
      secret: 'supabase-active',
      lastSyncAt: ''
    };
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
        if (Number.isFinite(idNum) && idNum > 0 && ['08-16', '08-17', '08-18', '08-19', '09-17'].includes(v)) {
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

  async function fetchTurnosAndHoursFromDrive() {
    if (!db) {
      throw new Error('Biblioteca do Supabase não carregada no index.html.');
    }

    const [
      resEl,
      resGuests,
      resSch,
      resSwaps,
      resManual,
      resHoursMeta
    ] = await Promise.all([
      db.from('elements').select('id, name, category, scale_num, scale_name, usual_name, srh, email, level, gender'),
      db.from('guests').select('id, name, email, notes, level, host_element_id, preferred_element_id, created_by_level'),
      db.from('schedules').select('*'),
      db.from('swap_rules').select('*'),
      db.from('manual_overrides').select('*'),
      db.from('app_meta').select('*').eq('key', 'horas_ep_data').maybeSingle()
    ]);

    for (const r of [resEl, resGuests, resSch, resSwaps, resManual, resHoursMeta]) {
      if (r.error) throw r.error;
    }

    const elements = (resEl.data || []).map((r) => ({
      id: Number(r.id),
      name: r.name || '',
      category: r.category || 'Guarda',
      scaleNum: r.scale_num || '',
      scaleName: r.scale_name || '',
      usualName: r.usual_name || '',
      srh: r.srh || '',
      email: r.email || '',
      level: r.level || '3',
      password: '',
      gender: r.gender || ''
    }));

    const guests = (resGuests.data || []).map((g) => ({
      id: Number(g.id),
      name: g.name || '',
      email: g.email || '',
      notes: g.notes || '',
      password: '',
      level: g.level || '4',
      hostElementId: g.host_element_id ? Number(g.host_element_id) : null,
      preferredElementId: g.preferred_element_id ? Number(g.preferred_element_id) : null,
      createdByLevel: g.created_by_level || '3'
    }));

    const schedules = (resSch.data || []).map((s) => ({
      id: Number(s.id),
      elementId: Number(s.element_id),
      startDate: s.start_date,
      endDate: s.end_date,
      startCycleIndex: /^\d+$/.test(String(s.start_cycle_index)) ? Number(s.start_cycle_index) : s.start_cycle_index,
      autoRolling: Boolean(s.auto_rolling)
    }));

    const swapRules = (resSwaps.data || []).map((r) => r.data).filter(Boolean);

    const manualOverrides = {};
    (resManual.data || []).forEach((m) => {
      manualOverrides[m.override_key] = Array.isArray(m.items) ? m.items : [];
    });

    const turnosState = {
      elements,
      guests,
      schedules,
      swapRules,
      manualOverrides,
      shiftSchemaVersion: 3
    };
    saveCachedTurnosState(turnosState);

    const remoteHours = (resHoursMeta.data && resHoursMeta.data.value)
      ? normalizeHoursPayload(resHoursMeta.data.value)
      : null;

    return { turnosState, remoteHours };
  }

  async function pushHoursToDrive(hoursState) {
    if (!db) {
      return { ok: false, remoteSaved: false, error: 'Biblioteca Supabase não carregada' };
    }

    const clean = normalizeHoursPayload(hoursState);
    const clientTs = Number(clean._updatedAt) || Date.now();
    const payload = {
      ...clean,
      _updatedAt: clientTs
    };

    try {
      const { error } = await db
        .from('app_meta')
        .upsert([{
          key: 'horas_ep_data',
          value: payload,
          updated_at: new Date().toISOString()
        }], { onConflict: 'key' });

      if (error) throw error;

      return {
        ok: true,
        remoteSaved: true,
        updatedAt: clientTs,
        hoursData: payload
      };
    } catch (e) {
      return { ok: false, remoteSaved: false, error: e.message || String(e) };
    }
  }


  async function rpcLogin(email, password) {
    if (!db) return { ok: false, error: 'Ligação ao Supabase indisponível.' };
    try {
      const { data, error } = await db.rpc('rpc_login', {
        p_email: String(email || '').trim().toLowerCase(),
        p_password: String(password || '')
      });
      if (error) return { ok: false, error: error.message || 'Erro ao validar credenciais no servidor.' };
      return data || { ok: false, error: 'Resposta inválida do servidor.' };
    } catch (e) {
      return { ok: false, error: 'Falha de rede ao contactar o servidor.' };
    }
  }

  let realtimeChannel = null;
  let realtimeDebounce = null;

  function subscribeRealtime(onRemoteChange) {
    if (!db || realtimeChannel) return;
    const trigger = () => {
      clearTimeout(realtimeDebounce);
      realtimeDebounce = setTimeout(() => {
        if (typeof onRemoteChange === 'function') onRemoteChange();
      }, 600);
    };
    realtimeChannel = db.channel('horas-ep-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'swap_rules' }, trigger)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'manual_overrides' }, trigger)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'schedules' }, trigger)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_meta' }, trigger)
      .subscribe();
  }

  global.HorasEPDriveSync = {
    DEFAULT_APPS_SCRIPT_URL: SUPABASE_URL,
    DEFAULT_SECRET: 'supabase-active',
    loadCfg,
    saveCfg,
    loadLocalHoursState,
    saveLocalHoursState,
    loadCachedTurnosState,
    fetchTurnosAndHoursFromDrive,
    pushHoursToDrive,
    rpcLogin,
    subscribeRealtime
  };
})(window);