/* Horas EP — Controlador Principal, Permissões (4 Níveis) e Interface (v1.4.7) */
(function (global) {
  'use strict';

  const SESSION_KEY = 'horas_ep_session_v1';
  const MONTH_NAMES = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  const SHIFT_BADGE_STYLES = {
    T0: { bg: '#7f1d1d', text: '#ffffff', border: '#991b1b' },
    T1: { bg: '#0f766e', text: '#ffffff', border: '#115e59' },
    T2: { bg: '#1d4ed8', text: '#ffffff', border: '#1e40af' },
    T3: { bg: '#1e293b', text: '#facc15', border: '#334155' },
    DIURNO: { bg: '#0284c7', text: '#ffffff', border: '#0369a1' },
    O: { bg: '#22c55e', text: '#052e16', border: '#16a34a' },
    'O +SE': { bg: '#15803d', text: '#fef08a', border: '#166534' },
    F: { bg: '#d97706', text: '#ffffff', border: '#b45309' },
    A: { bg: '#991b1b', text: '#ffffff', border: '#7f1d1d' },
    AS: { bg: '#7c3aed', text: '#ffffff', border: '#6d28d9' },
    DC: { bg: '#0891b2', text: '#ffffff', border: '#0e7490' },
    GF: { bg: '#059669', text: '#ffffff', border: '#047857' },
    GT: { bg: '#4f46e5', text: '#ffffff', border: '#4338ca' },
    PAT: { bg: '#b45309', text: '#ffffff', border: '#92400e' }
  };

  let turnosState = HorasEPDriveSync.loadCachedTurnosState();
  let turnosReader = turnosState ? HorasEPTurnosReader.createTurnosReader(turnosState) : null;
  let hoursState = HorasEPDriveSync.loadLocalHoursState();
  let currentUser = null; // roleLevel: '1' | '1a' | '2' | '3'

  const now = new Date();
  let selectedYear = now.getFullYear();
  let selectedMonth = now.getMonth();
  let activeTab = 'summary'; // 'summary' | 'element' | 'graduados' | 'rules'
  let selectedElementId = null;
  let searchQuery = '';
  let sortMode = 'scaleNum';
  let saveTimer = null;
  let inFlightSyncPromise = null;

  function showToast(msg) {
    const el = document.getElementById('toastMessage');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 3400);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function compareScaleNumbers(a, b) {
    const rawA = String(a.scaleNum || '').trim();
    const rawB = String(b.scaleNum || '').trim();
    if (!rawA && !rawB) return 0;
    if (!rawA) return 1;
    if (!rawB) return -1;
    const numA = Number(rawA);
    const numB = Number(rawB);
    if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
      return numA - numB;
    }
    return rawA.localeCompare(rawB, 'pt', { numeric: true, sensitivity: 'base' });
  }

  function getOrderedElements() {
    const list = Array.isArray(turnosState && turnosState.elements) ? [...turnosState.elements] : [];
    return list.sort((a, b) => {
      const cmp = compareScaleNumbers(a, b);
      return cmp !== 0 ? cmp : String(a.name || '').localeCompare(String(b.name || ''), 'pt', { sensitivity: 'base' });
    });
  }

  function getFirstAndLastName(fullName) {
    return HorasEPTurnosReader.getFirstAndLastName(fullName);
  }

  function getDisplayName(el) {
    if (HorasEPTurnosReader && typeof HorasEPTurnosReader.getElementDisplayName === 'function') {
      return HorasEPTurnosReader.getElementDisplayName(el);
    }
    if (!el) return '';
    const usual = String(el.usualName || '').trim();
    return usual || getFirstAndLastName(el.name);
  }

  function formatElementShortLabel(el) {
    if (!el) return '';
    const nr = el.scaleNum ? `[${el.scaleNum}] ` : '';
    return `${nr}${getDisplayName(el)}`;
  }

  function resolveUserRoleLevel(account, isGuestAccount) {
    if (isGuestAccount) return '3';
    if (Number(account.level) === 1) return '1';
    const idNum = Number(account.id);
    const chefiaSet = new Set((hoursState.chefiaIds || []).map(Number));
    if (chefiaSet.has(idNum)) return '1a';
    const graduadosSet = new Set((hoursState.graduadosIds || []).map(Number));
    if (graduadosSet.has(idNum)) return '2';
    if (String(account.role || '').toLowerCase() === '1a') return '1a';
    return '3';
  }

  function getRole() {
    return currentUser ? String(currentUser.roleLevel || '3') : '3';
  }

  function isAdminLevel1() {
    return getRole() === '1';
  }

  function hasDriveConfigAccess() {
    return getRole() === '1';
  }

  function canSyncManual() {
    const r = getRole();
    return r === '1' || r === '1a' || r === '2';
  }

  function canManageDiurnos() {
    const r = getRole();
    return r === '1' || r === '1a' || r === '2';
  }

  function canManageRoles() {
    const r = getRole();
    return r === '1' || r === '1a';
  }

  function canEditElementHours() {
    const r = getRole();
    return r === '1' || r === '1a' || r === '2';
  }

  function canViewAllElements() {
    const r = getRole();
    return r === '1' || r === '1a' || r === '2';
  }

  function getElementTabLabel() {
    return canEditElementHours() ? '📋 Ver / Editar' : '👁️ Ver';
  }

  function getRoleBadgeHTML(roleLevel) {
    const r = String(roleLevel);
    if (r === '1') {
      return '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-400/50">Nível 1 • Administrador</span>';
    }
    if (r === '1a') {
      return '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-purple-500/20 text-purple-300 border border-purple-400/50">Nível 1a • Escalador / Chefia</span>';
    }
    if (r === '2') {
      return '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-500/20 text-sky-300 border border-sky-400/50">Nível 2 • Graduados</span>';
    }
    return '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-700 text-slate-200 border border-slate-600">Nível 3 • Elemento</span>';
  }

  function saveSession(sessionObj) {
    currentUser = sessionObj;
    try {
      if (sessionObj) localStorage.setItem(SESSION_KEY, JSON.stringify(sessionObj));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }

  function restoreSavedSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw || !turnosState) return false;
      const s = JSON.parse(raw);
      if (!s || !s.email) return false;
      const emailLower = String(s.email).trim().toLowerCase();

      const el = (turnosState.elements || []).find(
        (e) => String(e.email || '').trim().toLowerCase() === emailLower
      );
      if (el) {
        if (String(el.password || '').trim() && s.password !== String(el.password)) return false;
        saveSession({
          id: Number(el.id),
          email: String(el.email).trim(),
          password: String(el.password || ''),
          name: el.name,
          usualName: el.usualName || '',
          scaleNum: el.scaleNum || '',
          srh: el.srh || '',
          roleLevel: resolveUserRoleLevel(el, false),
          isGuest: false
        });
        return true;
      }

      const g = (turnosState.guests || []).find(
        (item) => String(item.email || '').trim().toLowerCase() === emailLower
      );
      if (g) {
        if (String(g.password || '').trim() && s.password !== String(g.password)) return false;
        saveSession({
          id: Number(g.id),
          email: String(g.email).trim(),
          password: String(g.password || ''),
          name: g.name,
          usualName: g.usualName || '',
          scaleNum: '',
          srh: '',
          roleLevel: '3',
          isGuest: true
        });
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  function persistHoursStateAndSync(immediate = false, onRemoteDone = null) {
    const nextTs = Math.max(Date.now(), (Number(hoursState._updatedAt) || 0) + 1);
    hoursState._updatedAt = nextTs;
    HorasEPDriveSync.saveLocalHoursState(hoursState);
    clearTimeout(saveTimer);
    const delay = immediate ? 30 : 900;

    return new Promise((resolve) => {
      saveTimer = setTimeout(async () => {
        const snapshotToSend = {
          ...hoursState,
          _updatedAt: nextTs
        };
        const res = await HorasEPDriveSync.pushHoursToDrive(snapshotToSend);
        if (res && res.remoteSaved) {
          const confirmedTs = Math.max(nextTs, Number(res.updatedAt || 0) || 0);
          if (Number(hoursState._updatedAt || 0) <= confirmedTs) {
            hoursState._updatedAt = confirmedTs;
            HorasEPDriveSync.saveLocalHoursState(hoursState);
          }
          updateSyncStatusIndicator('synced');
        } else {
          updateSyncStatusIndicator(res && res.ok ? 'local_only' : 'offline');
        }
        if (typeof onRemoteDone === 'function') onRemoteDone(res);
        resolve(res);
      }, delay);
    });
  }

  function updateSyncStatusIndicator(state) {
    const el = document.getElementById('syncStatusBadge');
    if (!el) return;
    if (state === 'syncing') {
      el.textContent = '⏳ A sincronizar...';
      el.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/40';
    } else if (state === 'synced') {
      el.textContent = '☁️ Drive OK';
      el.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40';
    } else if (state === 'local_only') {
      el.textContent = '💾 Guardado local';
      el.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40';
    } else {
      el.textContent = '⚠️ Offline';
      el.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-400/40';
    }
  }

  async function syncAllFromDrive(showFeedback = false) {
    if (inFlightSyncPromise) {
      return inFlightSyncPromise;
    }

    inFlightSyncPromise = (async () => {
      updateSyncStatusIndicator('syncing');
      try {
        const { turnosState: fetchedTurnos, remoteHours } = await HorasEPDriveSync.fetchTurnosAndHoursFromDrive();
        if (fetchedTurnos) {
          turnosState = fetchedTurnos;
          turnosReader = HorasEPTurnosReader.createTurnosReader(turnosState);
        }

        const localTs = Number(hoursState._updatedAt || 0) || 0;
        const remoteTs = Number((remoteHours && remoteHours._updatedAt) || 0) || 0;

        if (remoteHours && remoteTs > localTs) {
          hoursState = {
            overrides: remoteHours.overrides || {},
            graduadosIds: remoteHours.graduadosIds || [],
            chefiaIds: remoteHours.chefiaIds || [],
            diurnoSchedules: remoteHours.diurnoSchedules || {},
            _updatedAt: remoteTs
          };
          HorasEPDriveSync.saveLocalHoursState(hoursState);
          updateSyncStatusIndicator('synced');
        } else if (localTs > remoteTs) {
          const pushRes = await HorasEPDriveSync.pushHoursToDrive(hoursState);
          if (pushRes && pushRes.remoteSaved) {
            hoursState._updatedAt = Math.max(localTs, Number(pushRes.updatedAt || 0) || 0);
            HorasEPDriveSync.saveLocalHoursState(hoursState);
            updateSyncStatusIndicator('synced');
          } else {
            updateSyncStatusIndicator('local_only');
          }
        } else {
          updateSyncStatusIndicator('synced');
        }

        if (currentUser && turnosState) {
          if (!currentUser.isGuest) {
            const me = (turnosState.elements || []).find((e) => Number(e.id) === Number(currentUser.id));
            if (me) {
              currentUser.roleLevel = resolveUserRoleLevel(me, false);
              currentUser.name = me.name;
              currentUser.usualName = me.usualName || '';
              saveSession(currentUser);
            }
          } else {
            const mg = (turnosState.guests || []).find((g) => Number(g.id) === Number(currentUser.id));
            if (mg) {
              currentUser.name = mg.name;
              currentUser.usualName = mg.usualName || '';
              saveSession(currentUser);
            }
          }
        }

        if (showFeedback) showToast('✅ Escalas, trocas e horas atualizadas do Drive!');
        return { ok: true, error: '' };
      } catch (err) {
        const cached = HorasEPDriveSync.loadCachedTurnosState();
        if (cached && !turnosState) {
          turnosState = cached;
          turnosReader = HorasEPTurnosReader.createTurnosReader(turnosState);
        }
        updateSyncStatusIndicator('offline');
        const errMsg = err && err.message ? err.message : String(err);
        if (showFeedback) showToast(`⚠️ Aviso Drive: ${errMsg}`);
        return { ok: Boolean(turnosState), error: errMsg, offlineFallback: Boolean(turnosState) };
      } finally {
        inFlightSyncPromise = null;
      }
    })();

    return inFlightSyncPromise;
  }

  function getDiurnoScheduledElements() {
    const ordered = getOrderedElements();
    const schedules = Array.isArray(turnosState && turnosState.schedules) ? turnosState.schedules : [];
    const diurnoIds = new Set(
      schedules
        .filter((s) => String(s.startCycleIndex || '').toUpperCase() === 'DIURNO')
        .map((s) => Number(s.elementId))
    );
    return ordered.filter((el) => diurnoIds.has(Number(el.id)));
  }

  function applyRoleUI() {
    if (!currentUser) return;

    const userNameEl = document.getElementById('headerUserName');
    const userRoleEl = document.getElementById('headerUserRole');
    if (userNameEl) userNameEl.textContent = getDisplayName(currentUser);
    if (userRoleEl) userRoleEl.innerHTML = getRoleBadgeHTML(currentUser.roleLevel);

    const canSync = canSyncManual();
    const syncBadge = document.getElementById('syncStatusBadge');
    const btnSync = document.getElementById('btnManualSync');
    if (syncBadge) syncBadge.classList.toggle('hidden', !canSync);
    if (btnSync) btnSync.classList.toggle('hidden', !canSync);

    document.getElementById('btnOpenScriptCfg')?.classList.toggle('hidden', !hasDriveConfigAccess());
    if (!hasDriveConfigAccess()) {
      document.getElementById('scriptCfgModal')?.classList.add('hidden');
    }

    const showRolesTab = canManageRoles();
    const tabRolesBtn = document.getElementById('tabBtnGraduados');
    if (tabRolesBtn) {
      tabRolesBtn.classList.toggle('hidden', !showRolesTab);
      tabRolesBtn.style.display = showRolesTab ? '' : 'none';
    }
    if (!showRolesTab) {
      document.getElementById('viewGraduadosContainer')?.classList.add('hidden');
      if (activeTab === 'graduados') {
        activeTab = canViewAllElements() ? 'summary' : 'element';
      }
    }

    const showDiurnosBtn = canManageDiurnos();
    const topDiurnosBtn = document.getElementById('btnTopDiurnos');
    if (topDiurnosBtn) {
      topDiurnosBtn.classList.toggle('hidden', !showDiurnosBtn);
      topDiurnosBtn.style.display = showDiurnosBtn ? '' : 'none';
    }

    const tabElBtn = document.getElementById('tabBtnElement');
    if (tabElBtn) {
      tabElBtn.textContent = getElementTabLabel();
    }

    if (!canViewAllElements()) {
      selectedElementId = Number(currentUser.id);
      if (activeTab === 'summary') {
        activeTab = 'element';
      }
    } else {
      const ordered = getOrderedElements();
      if (!selectedElementId || !ordered.some((e) => Number(e.id) === Number(selectedElementId))) {
        const ownMatch = ordered.find((e) => Number(e.id) === Number(currentUser.id));
        selectedElementId = ownMatch ? Number(ownMatch.id) : (ordered[0] ? Number(ordered[0].id) : null);
      }
    }

    const btnToday = document.getElementById('btnGoToday');
    if (btnToday) {
      btnToday.classList.toggle('hidden', activeTab !== 'element');
    }
  }

  function renderTabsHeader() {
    const tabs = [
      { id: 'summary', btnId: 'tabBtnSummary' },
      { id: 'element', btnId: 'tabBtnElement' },
      { id: 'graduados', btnId: 'tabBtnGraduados' },
      { id: 'rules', btnId: 'tabBtnRules' }
    ];
    tabs.forEach((t) => {
      const b = document.getElementById(t.btnId);
      if (!b) return;
      if (t.id === 'element') {
        b.textContent = getElementTabLabel();
      }
      if (activeTab === t.id) {
        b.className = 'px-3 py-1.5 rounded-xl text-xs font-extrabold bg-sky-600 text-white shadow transition whitespace-nowrap';
      } else {
        b.className = 'px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition whitespace-nowrap';
      }
    });

    const showRoles = canManageRoles();
    const tabRolesBtn = document.getElementById('tabBtnGraduados');
    if (tabRolesBtn) {
      tabRolesBtn.classList.toggle('hidden', !showRoles);
      tabRolesBtn.style.display = showRoles ? '' : 'none';
    }

    const showDiurnos = canManageDiurnos();
    const topDiurnosBtn = document.getElementById('btnTopDiurnos');
    if (topDiurnosBtn) {
      topDiurnosBtn.classList.toggle('hidden', !showDiurnos);
      topDiurnosBtn.style.display = showDiurnos ? '' : 'none';
    }

    document.getElementById('tabBtnSummary')?.classList.toggle('hidden', !canViewAllElements());
    document.getElementById('viewSummaryContainer')?.classList.toggle('hidden', activeTab !== 'summary' || !canViewAllElements());
    document.getElementById('viewElementContainer')?.classList.toggle('hidden', activeTab !== 'element');
    document.getElementById('viewGraduadosContainer')?.classList.toggle('hidden', activeTab !== 'graduados' || !showRoles);
    document.getElementById('viewRulesContainer')?.classList.toggle('hidden', activeTab !== 'rules');
  }

  function renderMonthYearSelectors() {
    const monthSel = document.getElementById('selectMonth');
    const yearSel = document.getElementById('selectYear');
    if (monthSel && monthSel.options.length === 0) {
      monthSel.innerHTML = MONTH_NAMES.map((m, idx) => `<option value="${idx}">${m}</option>`).join('');
    }
    if (monthSel) monthSel.value = String(selectedMonth);

    if (yearSel && yearSel.options.length === 0) {
      const curY = new Date().getFullYear();
      let opts = '';
      for (let y = curY - 1; y <= curY + 3; y++) {
        opts += `<option value="${y}">${y}</option>`;
      }
      yearSel.innerHTML = opts;
    }
    if (yearSel) yearSel.value = String(selectedYear);
  }

  function goToTodayDate() {
    const today = new Date();
    selectedYear = today.getFullYear();
    selectedMonth = today.getMonth();
    const todayISO = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    activeTab = 'element';
    renderAllViews();

    setTimeout(() => {
      const target = document.querySelector(`[data-day-iso="${todayISO}"]`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.add('ring-2', 'ring-sky-400');
        setTimeout(() => target.classList.remove('ring-2', 'ring-sky-400'), 1800);
      }
    }, 60);
    showToast(`Hoje: ${String(today.getDate()).padStart(2, '0')}/${String(selectedMonth + 1).padStart(2, '0')}/${selectedYear}`);
  }

  function renderDiurnosModalContent() {
    const listEl = document.getElementById('diurnosElementsList');
    if (!listEl) return;

    const diurnoElements = getDiurnoScheduledElements();
    const diurnoMap = hoursState.diurnoSchedules || {};
    const editable = canManageDiurnos();

    if (diurnoElements.length === 0) {
      listEl.innerHTML = `
        <div class="bg-slate-950 border border-slate-800 rounded-2xl p-4 text-center text-xs text-slate-400">
          Nenhum elemento tem atualmente o turno/regime <strong>Diurno</strong> definido na Escala.
        </div>
      `;
      return;
    }

    const diurnoHintMap = {
      '08-16': 'Sigla Excel: R0 • 08:00–16:00 (0:00 extra por defeito)',
      '08-17': 'Sigla Excel: R0+1 • 08:00–17:00 (+1:00 extra por defeito)',
      '08-18': 'Sigla Excel: R0+2 • 08:00–18:00 (+2:00 extra por defeito)',
      '08-19': 'Sigla Excel: R0+3 • 08:00–19:00 (+3:00 extra por defeito)',
      '09-17': 'Sigla Excel: R0 • 09:00–17:00 (0:00 extra por defeito)'
    };

    listEl.innerHTML = diurnoElements.map((el) => {
      const curMode = diurnoMap[Number(el.id)] || '08-16';
      const hintText = diurnoHintMap[curMode] || diurnoHintMap['08-16'];

      return `
        <div class="bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs sm:text-sm font-bold text-white truncate">${escapeHtml(formatElementShortLabel(el))}</div>
            <div class="text-[11px] text-slate-400">${escapeHtml(hintText)}</div>
          </div>
          <select data-el-id="${el.id}" ${!editable ? 'disabled' : ''}
            class="sel-diurno-habitual bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-extrabold text-sky-300 focus:outline-none focus:border-sky-500 disabled:opacity-70 shrink-0">
            <option value="08-16" ${curMode === '08-16' ? 'selected' : ''}>R0 (08-16)</option>
            <option value="08-17" ${curMode === '08-17' ? 'selected' : ''}>R0+1 (08-17)</option>
            <option value="08-18" ${curMode === '08-18' ? 'selected' : ''}>R0+2 (08-18)</option>
            <option value="08-19" ${curMode === '08-19' ? 'selected' : ''}>R0+3 (08-19)</option>
            <option value="09-17" ${curMode === '09-17' ? 'selected' : ''}>R0 (09-17)</option>
          </select>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.sel-diurno-habitual').forEach((sel) => {
      sel.addEventListener('change', async () => {
        if (!canManageDiurnos()) return;
        const elId = Number(sel.dataset.elId);
        if (!hoursState.diurnoSchedules) hoursState.diurnoSchedules = {};
        hoursState.diurnoSchedules[elId] = sel.value;
        renderDiurnosModalContent();
        renderAllViews();
        const res = await persistHoursStateAndSync(true);
        if (res && res.remoteSaved) {
          showToast('☁️ Horário habitual de Diurno guardado no Drive.');
        } else {
          showToast('💾 Horário de Diurno guardado localmente.');
        }
      });
    });
  }

  function renderSummaryView() {
    const container = document.getElementById('viewSummaryContainer');
    if (!container || !turnosReader || !canViewAllElements()) return;

    const ordered = getOrderedElements();
    const q = searchQuery.trim().toLowerCase();

    let rowsData = ordered.map((el) => {
      const mSum = HorasEPHoursEngine.computeMonthSummaryForElement(
        turnosReader,
        el.id,
        selectedYear,
        selectedMonth,
        hoursState.overrides,
        hoursState.diurnoSchedules
      );
      return { el, mSum };
    });

    if (q) {
      rowsData = rowsData.filter(({ el }) => {
        const hay = `${el.scaleNum || ''} ${el.srh || ''} ${el.name || ''} ${el.usualName || ''} ${el.scaleName || ''} ${el.category || ''}`.toLowerCase();
        return hay.includes(q);
      });
    }

    if (sortMode === 'alpha') {
      rowsData.sort((a, b) => String(a.el.name || '').localeCompare(String(b.el.name || ''), 'pt', { sensitivity: 'base' }));
    } else if (sortMode === 'extraDesc') {
      rowsData.sort((a, b) => b.mSum.totalExtraMinutes - a.mSum.totalExtraMinutes || compareScaleNumbers(a.el, b.el));
    }

    let grandDays = 0;
    let grandBaseMin = 0;
    let grandExtraMin = 0;
    let grandTotalMin = 0;

    rowsData.forEach(({ mSum }) => {
      grandDays += mSum.workedDaysCount;
      grandBaseMin += mSum.totalBaseMinutes;
      grandExtraMin += mSum.totalExtraMinutes;
      grandTotalMin += mSum.totalAllMinutes;
    });

    const formatHHMM = HorasEPHoursEngine.formatMinutesAsHHMM;
    const canEdit = canEditElementHours();

    const tableRowsHtml = rowsData.length === 0
      ? `<tr><td colspan="8" class="py-8 text-center text-xs text-slate-400">Nenhum elemento encontrado para "${escapeHtml(searchQuery)}".</td></tr>`
      : rowsData.map(({ el, mSum }) => {
          const isMe = currentUser && Number(el.id) === Number(currentUser.id);
          const isGrad = (hoursState.graduadosIds || []).map(Number).includes(Number(el.id));
          return `
            <tr data-el-id="${el.id}" class="summary-el-row cursor-pointer border-b border-slate-800/80 hover:bg-slate-800/75 transition ${isMe ? 'bg-sky-950/25' : ''}">
              <td class="px-3 py-2.5 text-xs font-extrabold text-sky-400 whitespace-nowrap">${escapeHtml(el.scaleNum || '—')}</td>
              <td class="px-3 py-2.5 text-xs text-slate-300 whitespace-nowrap">${escapeHtml(el.srh || '—')}</td>
              <td class="px-3 py-2.5 text-xs font-bold text-white">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span>${escapeHtml(el.name)}</span>
                  ${isMe ? '<span class="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-400/40 font-bold">Eu</span>' : ''}
                  ${isGrad ? '<span class="text-[9px] px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-400/40 font-bold">Graduado</span>' : ''}
                </div>
                <div class="text-[10px] text-slate-400 font-normal">${escapeHtml(el.category || '')}</div>
              </td>
              <td class="px-3 py-2.5 text-xs text-center font-semibold text-slate-200">${mSum.workedDaysCount}</td>
              <td class="px-3 py-2.5 text-xs text-right font-mono text-slate-200">${formatHHMM(mSum.totalBaseMinutes)}</td>
              <td class="px-3 py-2.5 text-xs text-right font-mono font-extrabold ${mSum.totalExtraMinutes > 0 ? 'text-amber-300' : 'text-slate-400'}">${formatHHMM(mSum.totalExtraMinutes)}</td>
              <td class="px-3 py-2.5 text-xs text-right font-mono font-extrabold text-emerald-300">${formatHHMM(mSum.totalAllMinutes)}</td>
              <td class="px-3 py-2.5 text-right whitespace-nowrap">
                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold ${canEdit ? 'bg-sky-600/25 text-sky-200 border border-sky-500/40' : 'bg-slate-800 text-slate-300 border border-slate-700'}">
                  ${canEdit ? '✏️ Ver / Editar' : '👁️ Ver'}
                </span>
              </td>
            </tr>
          `;
        }).join('');

    container.innerHTML = `
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3">
          <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Elementos</div>
          <div class="text-lg sm:text-xl font-extrabold text-white mt-0.5">${rowsData.length}</div>
          <div class="text-[10px] text-slate-400">${MONTH_NAMES[selectedMonth]} ${selectedYear}</div>
        </div>
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3">
          <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Horas Base (7h)</div>
          <div class="text-lg sm:text-xl font-extrabold font-mono text-slate-100 mt-0.5">${formatHHMM(grandBaseMin)}</div>
          <div class="text-[10px] text-slate-400">${grandDays} turnos de serviço</div>
        </div>
        <div class="bg-slate-900 border border-amber-500/35 rounded-2xl p-3">
          <div class="text-[10px] font-bold uppercase tracking-wider text-amber-300">Total Horas Extras</div>
          <div class="text-lg sm:text-xl font-extrabold font-mono text-amber-300 mt-0.5">${formatHHMM(grandExtraMin)}</div>
          <div class="text-[10px] text-amber-200/75">Inclui +1h refeição T0/T3</div>
        </div>
        <div class="bg-slate-900 border border-emerald-500/35 rounded-2xl p-3">
          <div class="text-[10px] font-bold uppercase tracking-wider text-emerald-300">Total Geral Acumulado</div>
          <div class="text-lg sm:text-xl font-extrabold font-mono text-emerald-300 mt-0.5">${formatHHMM(grandTotalMin)}</div>
          <div class="text-[10px] text-emerald-200/75">Base + Extraordinárias</div>
        </div>
      </div>

      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3 mb-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div class="flex flex-1 items-center gap-2 min-w-0">
          <input id="summarySearchInput" type="text" value="${escapeHtml(searchQuery)}" placeholder="🔎 Procurar por Nome, Nº Escala ou SRH..."
            class="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500" />
          <select id="summarySortSelect" class="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-200 focus:outline-none focus:border-sky-500 shrink-0">
            <option value="scaleNum" ${sortMode === 'scaleNum' ? 'selected' : ''}>Nº Escala</option>
            <option value="alpha" ${sortMode === 'alpha' ? 'selected' : ''}>Nome (A–Z)</option>
            <option value="extraDesc" ${sortMode === 'extraDesc' ? 'selected' : ''}>Mais H. Extras</option>
          </select>
        </div>

        <div class="flex items-center gap-2 shrink-0 flex-wrap">
          <button id="btnExportOfficialExcelTemplate" type="button" title="Carrega o ficheiro Excel oficial do mês e devolve-o preenchido por SRH sem perder formatação"
            class="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-xs shadow transition flex items-center justify-center gap-1.5">
            <span>📥</span><span>Exportar p/ Mapa Oficial (.xlsx)</span>
          </button>
          <button id="btnExportExcelMonth" type="button" class="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs shadow transition flex items-center justify-center gap-1.5">
            <span>📊</span><span>Resumo Excel</span>
          </button>
          <button id="btnExportPdfSummary" type="button" class="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shadow transition flex items-center justify-center gap-1.5">
            <span>📄</span><span>PDF Geral</span>
          </button>
        </div>
      </div>

      <div class="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse">
            <thead>
              <tr class="bg-slate-950/90 border-b border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                <th class="px-3 py-2.5">Esc.</th>
                <th class="px-3 py-2.5">SRH</th>
                <th class="px-3 py-2.5">Elemento</th>
                <th class="px-3 py-2.5 text-center">Dias</th>
                <th class="px-3 py-2.5 text-right">H. Base</th>
                <th class="px-3 py-2.5 text-right text-amber-300">H. Extras</th>
                <th class="px-3 py-2.5 text-right text-emerald-300">Total</th>
                <th class="px-3 py-2.5 text-right">Ficha</th>
              </tr>
            </thead>
            <tbody>
              ${tableRowsHtml}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('summarySearchInput')?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderSummaryView();
      const inp = document.getElementById('summarySearchInput');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });

    document.getElementById('summarySortSelect')?.addEventListener('change', (e) => {
      sortMode = e.target.value;
      renderSummaryView();
    });

    document.getElementById('btnExportOfficialExcelTemplate')?.addEventListener('click', () => {
      const fileInp = document.getElementById('officialExcelTemplateInput');
      if (fileInp) {
        fileInp.value = '';
        fileInp.click();
      }
    });

    document.getElementById('btnExportExcelMonth')?.addEventListener('click', () => {
      HorasEPExports.exportAllElementsMonthExcel(
        getOrderedElements(),
        turnosReader,
        selectedYear,
        selectedMonth,
        hoursState.overrides,
        hoursState.diurnoSchedules
      );
    });

    document.getElementById('btnExportPdfSummary')?.addEventListener('click', () => {
      HorasEPExports.exportAllElementsSummaryPDF(
        getOrderedElements(),
        turnosReader,
        selectedYear,
        selectedMonth,
        hoursState.overrides,
        hoursState.diurnoSchedules
      );
    });

    container.querySelectorAll('.summary-el-row').forEach((tr) => {
      tr.addEventListener('click', () => {
        selectedElementId = Number(tr.dataset.elId);
        activeTab = 'element';
        renderTabsHeader();
        applyRoleUI();
        renderElementDetailView();
      });
    });
  }

  function renderElementDetailView() {
    const container = document.getElementById('viewElementContainer');
    if (!container || !turnosReader) return;

    const viewAll = canViewAllElements();
    const ordered = viewAll
      ? getOrderedElements()
      : getOrderedElements().filter((e) => Number(e.id) === Number(currentUser.id));

    if (ordered.length === 0) {
      container.innerHTML = `<div class="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-400">Sem dados de horário disponíveis.</div>`;
      return;
    }

    const el = viewAll
      ? (ordered.find((e) => Number(e.id) === Number(selectedElementId)) || ordered[0])
      : ordered[0];
    selectedElementId = Number(el.id);

    const mSum = HorasEPHoursEngine.computeMonthSummaryForElement(
      turnosReader,
      el.id,
      selectedYear,
      selectedMonth,
      hoursState.overrides,
      hoursState.diurnoSchedules
    );
    const formatHHMM = HorasEPHoursEngine.formatMinutesAsHHMM;
    const canEdit = canEditElementHours();

    const elOptionsHtml = ordered.map((item) =>
      `<option value="${item.id}" ${Number(item.id) === Number(el.id) ? 'selected' : ''}>${escapeHtml(formatElementShortLabel(item))}${item.srh ? ` (SRH ${item.srh})` : ''}</option>`
    ).join('');

    const daysCardsHtml = mSum.days.map((dObj, idx) => {
      const dayNum = idx + 1;
      const dt = new Date(selectedYear, selectedMonth, dayNum, 12, 0, 0);
      const dow = dt.getDay();
      const wdShort = WEEKDAY_SHORT[dow];
      const isWeekend = dow === 0 || dow === 6;
      const holidayName = turnosReader.getHolidayName(dObj.dateISO);

      const ovKey = `${dObj.dateISO}|${el.id}`;
      const dayOv = hoursState.overrides[ovKey] || {};

      if (!dObj.isWorkDay) {
        const badgeStyle = SHIFT_BADGE_STYLES[dObj.statusCode] || { bg: '#1e293b', text: '#94a3b8', border: '#334155' };
        return `
          <div data-day-iso="${dObj.dateISO}" class="bg-slate-900/60 border border-slate-800/80 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs transition">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-6 text-center font-extrabold ${holidayName ? 'text-rose-400' : (isWeekend ? 'text-amber-400' : 'text-slate-300')}">${String(dayNum).padStart(2, '0')}</span>
              <span class="w-8 text-[11px] font-semibold ${holidayName ? 'text-rose-300' : (isWeekend ? 'text-amber-300/90' : 'text-slate-400')}">${wdShort}</span>
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-extrabold"
                style="background-color:${badgeStyle.bg};color:${badgeStyle.text};border:1px solid ${badgeStyle.border};">
                ${escapeHtml(dObj.statusLabel)}
              </span>
              ${holidayName ? `<span class="text-[10px] text-rose-300 truncate">• ${escapeHtml(holidayName)}</span>` : ''}
            </div>
            <span class="text-[11px] text-slate-500 font-mono">0:00</span>
          </div>
        `;
      }

      const excelShiftOpts = (HorasEPHoursEngine.EXCEL_SHIFT_LIST || []).map((sc) =>
        `<option value="${escapeHtml(sc)}">${escapeHtml(sc)}</option>`
      ).join('');

      const blocksHtml = dObj.blocks.map((blk) => {
        const bStyle = SHIFT_BADGE_STYLES[blk.code] || SHIFT_BADGE_STYLES.T1;
        const isDiurno = blk.code === 'DIURNO';
        const isPat = blk.code === 'PAT';
        const deltaBadge = blk.excelDeltaMin !== 0
          ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 font-mono font-bold">H(min): ${blk.excelDeltaMin > 0 ? '+' : ''}${blk.excelDeltaMin}</span>`
          : '';
        const patNoteBadge = (isPat && blk.note)
          ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/40 font-semibold">${escapeHtml(blk.note)}</span>`
          : '';

        return `
          <div class="bg-slate-950/90 border ${blk.isEdited ? 'border-amber-400/60' : 'border-slate-800'} rounded-xl p-2.5 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-1.5">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-extrabold"
                  style="background-color:${bStyle.bg};color:${bStyle.text};border:1px solid ${bStyle.border};">
                  ${escapeHtml(blk.excelCode)}
                </span>
                <span class="text-[11px] font-semibold text-slate-300">${escapeHtml(blk.label)}</span>
                ${patNoteBadge}
                ${deltaBadge}
                ${blk.swapped ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40 font-bold">↻ Troca${blk.ownerEl ? ` (${escapeHtml(getDisplayName(blk.ownerEl))})` : ''}</span>` : ''}
                ${blk.isEdited ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-400/40 font-bold">✏️ Editado</span>` : ''}
              </div>
              <div class="text-[11px] font-mono">
                <span class="text-slate-400">Base:</span> <strong class="text-slate-200">${formatHHMM(blk.baseMinutes)}</strong>
                <span class="text-slate-600 mx-1">|</span>
                <span class="text-amber-300">Extra:</span> <strong class="text-amber-300">${formatHHMM(blk.extraMinutes)}</strong>
              </div>
            </div>

            ${isDiurno ? `
              <div class="flex items-center justify-between gap-2 bg-slate-900/90 border border-sky-500/30 rounded-lg px-2.5 py-1.5">
                <span class="text-[11px] font-semibold text-sky-300">Modalidade Diurno:</span>
                <select data-date="${dObj.dateISO}" data-block="${blk.blockKey}" ${!canEdit ? 'disabled' : ''}
                  class="inp-diurno-mode bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-white disabled:opacity-70">
                  <option value="08-16" ${blk.diurnoMode === '08-16' ? 'selected' : ''}>R0 • 08-16 (0h00 extra)</option>
                  <option value="08-17" ${blk.diurnoMode === '08-17' ? 'selected' : ''}>R0+1 • 08-17 (1h00 extra)</option>
                  <option value="08-18" ${blk.diurnoMode === '08-18' ? 'selected' : ''}>R0+2 • 08-18 (2h00 extra)</option>
                  <option value="08-19" ${blk.diurnoMode === '08-19' ? 'selected' : ''}>R0+3 • 08-19 (3h00 extra)</option>
                  <option value="09-17" ${blk.diurnoMode === '09-17' ? 'selected' : ''}>R0 • 09-17 (0h00 extra)</option>
                </select>
              </div>
            ` : ''}

            <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
              <div>
                <label class="block text-[10px] font-semibold text-slate-400 mb-0.5">Entrada (def. ${blk.defaultStart})</label>
                <input type="time" data-date="${dObj.dateISO}" data-block="${blk.blockKey}" value="${escapeHtml(blk.startStr)}" ${!canEdit ? 'disabled' : ''}
                  class="inp-time-start w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-white disabled:opacity-75" />
              </div>
              <div>
                <label class="block text-[10px] font-semibold text-slate-400 mb-0.5">Saída (def. ${blk.defaultEnd})</label>
                <input type="time" data-date="${dObj.dateISO}" data-block="${blk.blockKey}" value="${escapeHtml(blk.endStr)}" ${!canEdit ? 'disabled' : ''}
                  class="inp-time-end w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-white disabled:opacity-75" />
              </div>

              <label class="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 ${isPat ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} select-none">
                <input type="checkbox" data-date="${dObj.dateISO}" data-block="${blk.blockKey}" ${blk.hasMealBonus ? 'checked' : ''} ${(!canEdit || isPat) ? 'disabled' : ''}
                  class="chk-meal-bonus w-3.5 h-3.5 rounded accent-amber-400" />
                <span class="text-[10px] font-bold text-amber-200 leading-tight">${isPat ? 'N/A (PAT)' : '+A (+1h Ref.)'}</span>
              </label>

              <div>
                <label class="block text-[10px] font-semibold text-slate-400 mb-0.5">Sigla Excel</label>
                <select data-date="${dObj.dateISO}" data-block="${blk.blockKey}" ${!canEdit ? 'disabled' : ''}
                  class="inp-excel-shift-override w-full bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1.5 text-[11px] font-bold text-sky-200 disabled:opacity-75">
                  <option value="" ${!blk.excelShiftOverride ? 'selected' : ''}>Auto (${escapeHtml(blk.autoExcelCode)})</option>
                  ${(HorasEPHoursEngine.EXCEL_SHIFT_LIST || []).map((sc) =>
                    `<option value="${escapeHtml(sc)}" ${blk.excelShiftOverride === sc ? 'selected' : ''}>${escapeHtml(sc)}</option>`
                  ).join('')}
                </select>
              </div>

              <div class="flex items-center justify-end gap-1.5">
                ${canEdit && blk.isEdited ? `
                  <button type="button" data-date="${dObj.dateISO}" data-block="${blk.blockKey}"
                    class="btn-reset-block px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-bold text-slate-200">
                    ↺ Repor
                  </button>
                ` : ''}
              </div>
            </div>
          </div>
        `;
      }).join('');

      const partialOffHtml = (dObj.nonWorkItems || [])
        .filter((it) => String(it.code || '').toUpperCase() !== 'PAT')
        .map((it) => {
          const c = String(it.code || '').toUpperCase();
          const st = SHIFT_BADGE_STYLES[c] || { bg: '#1e293b', text: '#94a3b8', border: '#334155' };
          return `<span class="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-extrabold"
            style="background-color:${st.bg};color:${st.text};border:1px solid ${st.border};">${escapeHtml(c)}</span>`;
        }).join('');

      return `
        <div data-day-iso="${dObj.dateISO}" class="bg-slate-900 border ${dObj.hasCustomEdit ? 'border-amber-500/50' : 'border-slate-800'} rounded-2xl p-3 space-y-2 transition">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="w-7 h-7 rounded-lg bg-slate-800 flex items-center justify-center text-xs font-extrabold ${holidayName ? 'text-rose-400' : (isWeekend ? 'text-amber-400' : 'text-white')}">
                ${String(dayNum).padStart(2, '0')}
              </span>
              <div>
                <div class="text-xs font-extrabold text-white flex items-center gap-1.5 flex-wrap">
                  <span>${wdShort}, ${String(dayNum).padStart(2, '0')}/${String(selectedMonth + 1).padStart(2, '0')}/${selectedYear}</span>
                  ${partialOffHtml}
                  ${dObj.isT1PlusT3 ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-200 border border-purple-400/40 font-bold">Serviço Contínuo T1 + T3 +A</span>' : ''}
                  ${holidayName ? `<span class="text-[10px] text-rose-300 font-semibold">• ${escapeHtml(holidayName)}</span>` : ''}
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2 text-xs font-mono">
              <span class="px-2 py-0.5 rounded bg-slate-800 text-slate-200">Base: <strong>${formatHHMM(dObj.dayBaseMinutes)}</strong></span>
              <span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40">Extra: <strong>${formatHHMM(dObj.dayExtraMinutes)}</strong></span>
              <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">Total: <strong>${formatHHMM(dObj.dayTotalMinutes)}</strong></span>
            </div>
          </div>

          <div class="space-y-2">
            ${blocksHtml}
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 mb-3 space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div class="flex items-center gap-2 flex-1 min-w-0">
            ${viewAll ? `
              <button id="btnBackToSummary" type="button" class="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 shrink-0">
                ← Lista
              </button>
              <select id="detailElementSelect" class="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm font-extrabold text-white focus:outline-none focus:border-sky-500">
                ${elOptionsHtml}
              </select>
            ` : `
              <div class="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm font-extrabold text-white truncate flex-1">
                ${escapeHtml(formatElementShortLabel(el))}${el.srh ? ` • SRH ${escapeHtml(el.srh)}` : ''}
              </div>
            `}
          </div>
          <div class="flex items-center gap-2 shrink-0 flex-wrap">
            <button id="btnExportSinglePdf" type="button" class="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shadow transition flex items-center gap-1.5">
              <span>📄</span><span>PDF Ficha Individual</span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div class="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5">
            <div class="text-[10px] text-slate-400 font-bold uppercase">Dias de Serviço</div>
            <div class="text-base font-extrabold text-white mt-0.5">${mSum.workedDaysCount} dias</div>
          </div>
          <div class="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5">
            <div class="text-[10px] text-slate-400 font-bold uppercase">Horas Base (7h)</div>
            <div class="text-base font-extrabold font-mono text-slate-100 mt-0.5">${formatHHMM(mSum.totalBaseMinutes)}</div>
          </div>
          <div class="bg-slate-950/90 border border-amber-500/40 rounded-xl p-2.5">
            <div class="text-[10px] text-amber-300 font-bold uppercase">Horas Extras</div>
            <div class="text-base font-extrabold font-mono text-amber-300 mt-0.5">${formatHHMM(mSum.totalExtraMinutes)}</div>
          </div>
          <div class="bg-slate-950/90 border border-emerald-500/40 rounded-xl p-2.5">
            <div class="text-[10px] text-emerald-300 font-bold uppercase">Total Horas Mês</div>
            <div class="text-base font-extrabold font-mono text-emerald-300 mt-0.5">${formatHHMM(mSum.totalAllMinutes)}</div>
          </div>
        </div>

        ${!canEdit ? `
          <div class="text-[11px] text-slate-300 bg-slate-800/70 border border-slate-700 rounded-xl px-3 py-2">
            👁️ <strong>Nível 3 (Elemento):</strong> Consulta do seu mapa de horário, horas e horas extras.
          </div>
        ` : ''}
      </div>

      <div class="space-y-2">
        ${daysCardsHtml}
      </div>
    `;

    document.getElementById('btnBackToSummary')?.addEventListener('click', () => {
      if (!canViewAllElements()) return;
      activeTab = 'summary';
      applyRoleUI();
      renderTabsHeader();
      renderSummaryView();
    });

    document.getElementById('detailElementSelect')?.addEventListener('change', (e) => {
      if (!canViewAllElements()) return;
      selectedElementId = Number(e.target.value);
      renderElementDetailView();
    });

    document.getElementById('btnExportSinglePdf')?.addEventListener('click', () => {
      const freshSum = HorasEPHoursEngine.computeMonthSummaryForElement(
        turnosReader,
        el.id,
        selectedYear,
        selectedMonth,
        hoursState.overrides,
        hoursState.diurnoSchedules
      );
      HorasEPExports.exportSingleElementMonthPDF(el, freshSum);
    });

    if (canEdit) {
      const ensureBlockOverride = (dateISO, blockKey) => {
        const ovKey = `${dateISO}|${el.id}`;
        if (!hoursState.overrides[ovKey]) hoursState.overrides[ovKey] = {};
        if (!hoursState.overrides[ovKey][blockKey]) hoursState.overrides[ovKey][blockKey] = {};
        return hoursState.overrides[ovKey][blockKey];
      };

      container.querySelectorAll('.inp-time-start').forEach((inp) => {
        inp.addEventListener('change', () => {
          const ov = ensureBlockOverride(inp.dataset.date, inp.dataset.block);
          ov.customStart = inp.value;
          persistHoursStateAndSync(false);
          renderElementDetailView();
        });
      });

      container.querySelectorAll('.inp-time-end').forEach((inp) => {
        inp.addEventListener('change', () => {
          const ov = ensureBlockOverride(inp.dataset.date, inp.dataset.block);
          ov.customEnd = inp.value;
          persistHoursStateAndSync(false);
          renderElementDetailView();
        });
      });

      container.querySelectorAll('.inp-diurno-mode').forEach((sel) => {
        sel.addEventListener('change', () => {
          const ov = ensureBlockOverride(sel.dataset.date, sel.dataset.block);
          ov.diurnoMode = sel.value;
          delete ov.customStart;
          delete ov.customEnd;
          persistHoursStateAndSync(false);
          renderElementDetailView();
        });
      });

      container.querySelectorAll('.chk-meal-bonus').forEach((chk) => {
        chk.addEventListener('change', () => {
          const ov = ensureBlockOverride(chk.dataset.date, chk.dataset.block);
          ov.mealBonus = Boolean(chk.checked);
          delete ov.disableMealBonus;
          persistHoursStateAndSync(false);
          renderElementDetailView();
        });
      });

      container.querySelectorAll('.inp-excel-shift-override').forEach((sel) => {
        sel.addEventListener('change', () => {
          const ov = ensureBlockOverride(sel.dataset.date, sel.dataset.block);
          if (sel.value) ov.excelShiftOverride = sel.value;
          else delete ov.excelShiftOverride;
          persistHoursStateAndSync(false);
          renderElementDetailView();
        });
      });

      container.querySelectorAll('.btn-reset-block').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ovKey = `${btn.dataset.date}|${el.id}`;
          if (hoursState.overrides[ovKey]) {
            delete hoursState.overrides[ovKey][btn.dataset.block];
            if (Object.keys(hoursState.overrides[ovKey]).length === 0) {
              delete hoursState.overrides[ovKey];
            }
          }
          persistHoursStateAndSync(false);
          renderElementDetailView();
          showToast('Horário padrão reposto.');
        });
      });
    }
  }

  function renderGraduadosView() {
    const container = document.getElementById('viewGraduadosContainer');
    if (!container || !canManageRoles()) return;

    const isAdmin = isAdminLevel1();
    const ordered = getOrderedElements().filter((e) => Number(e.level) !== 1);
    const chefiaSet = new Set((hoursState.chefiaIds || []).map(Number));
    const gradSet = new Set((hoursState.graduadosIds || []).map(Number));

    const listHtml = ordered.map((el) => {
      const idNum = Number(el.id);
      const isChefia = chefiaSet.has(idNum);
      const isGrad = !isChefia && gradSet.has(idNum);
      const curRole = isChefia ? '1a' : (isGrad ? '2' : '3');

      return `
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border bg-slate-950/90 border-slate-800">
          <div class="min-w-0">
            <div class="text-xs sm:text-sm font-bold text-white truncate">${escapeHtml(formatElementShortLabel(el))}</div>
            <div class="text-[11px] text-slate-400">
              ${escapeHtml(el.category || 'Guarda')} • SRH: ${escapeHtml(el.srh || '—')} • ${escapeHtml(el.email || 'Sem email')}
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            ${getRoleBadgeHTML(curRole)}
            <select data-el-id="${idNum}" class="sel-user-role bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-sky-500">
              <option value="1a" ${curRole === '1a' ? 'selected' : ''}>Nível 1a (Escalador/Chefia)</option>
              <option value="2" ${curRole === '2' ? 'selected' : ''}>Nível 2 (Graduados)</option>
              <option value="3" ${curRole === '3' ? 'selected' : ''}>Nível 3 (Elementos)</option>
            </select>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div>
          <h3 class="text-sm sm:text-base font-extrabold text-white">Níveis de Acesso — 1a (Escalador/Chefia), 2 (Graduados) e 3 (Elementos)</h3>
          <p class="text-xs text-slate-400 mt-0.5">
            ${isAdmin
              ? '<strong>Nível 1 (Administrador):</strong> acesso total, incluindo Ligação Google Drive e gestão dos níveis 1a, 2 e 3.'
              : '<strong>Nível 1a (Escalador / Chefia):</strong> acesso a tudo excepto à roda das definições; pode atribuir níveis <strong>1a</strong>, <strong>2</strong> e <strong>3</strong>.'}
          </p>
        </div>
        <div class="space-y-2">
          ${listHtml || '<p class="text-xs text-slate-400">Sem elementos disponíveis.</p>'}
        </div>
      </div>
    `;

    container.querySelectorAll('.sel-user-role').forEach((sel) => {
      sel.addEventListener('change', async () => {
        if (!canManageRoles()) return;
        const idNum = Number(sel.dataset.elId);
        const val = sel.value;
        const cSet = new Set((hoursState.chefiaIds || []).map(Number));
        const gSet = new Set((hoursState.graduadosIds || []).map(Number));

        cSet.delete(idNum);
        gSet.delete(idNum);

        if (val === '1a') cSet.add(idNum);
        else if (val === '2') gSet.add(idNum);

        hoursState.chefiaIds = Array.from(cSet);
        hoursState.graduadosIds = Array.from(gSet);

        renderGraduadosView();
        const res = await persistHoursStateAndSync(true);
        if (res && res.remoteSaved) {
          showToast('☁️ Nível guardado no Drive!');
        } else {
          showToast(`💾 Guardado localmente (${(res && res.error) || 'Drive pendente'}).`);
        }
      });
    });
  }

  function renderRulesView() {
    const container = document.getElementById('viewRulesContainer');
    if (!container) return;

    container.innerHTML = `
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4 text-xs sm:text-sm">
        <div>
          <h3 class="text-base font-extrabold text-white">Regras de Contabilização de Horas — Horas EP</h3>
          <p class="text-xs text-slate-400 mt-0.5">Aplicadas automaticamente com base nas escalas e trocas autorizadas da Turnos EP. Todos os turnos (T0, T1, T2, T3 e Diurno) têm <strong>7h00 de base</strong> (descontada 1h00 de refeição).</p>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="bg-slate-950 border-b border-slate-800 text-slate-300">
                <th class="p-2.5">Turno / Modalidade</th>
                <th class="p-2.5">Base Normal (-1h ref.)</th>
                <th class="p-2.5">Defeito Entrada/Saída</th>
                <th class="p-2.5">Bónus Refeição</th>
                <th class="p-2.5 text-amber-300">Extra por Defeito</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800">
              <tr>
                <td class="p-2.5 font-extrabold text-white">T0 +A (00-08)</td>
                <td class="p-2.5 font-mono">00:00 – 08:00 (7h)</td>
                <td class="p-2.5 font-mono">00:00 – 08:15 (+15m após saída)</td>
                <td class="p-2.5 text-amber-300 font-bold">+A (+1h00)</td>
                <td class="p-2.5 font-mono font-extrabold text-amber-300">1h15m • Excel: 15m</td>
              </tr>
              <tr>
                <td class="p-2.5 font-extrabold text-white">T1 (08-16)</td>
                <td class="p-2.5 font-mono">08:00 – 16:00 (7h)</td>
                <td class="p-2.5 font-mono">08:00 – 16:00 (0h00)</td>
                <td class="p-2.5 text-slate-400">Opcional (+A)</td>
                <td class="p-2.5 font-mono font-extrabold text-slate-300">0h00</td>
              </tr>
              <tr>
                <td class="p-2.5 font-extrabold text-white">T2 (08-19)</td>
                <td class="p-2.5 font-mono">08:00 – 16:00 (7h)</td>
                <td class="p-2.5 font-mono">08:00 – 19:15 (3h00 + 15m após saída)</td>
                <td class="p-2.5 text-slate-400">Opcional (+A)</td>
                <td class="p-2.5 font-mono font-extrabold text-amber-300">3h15m • Excel: 15m</td>
              </tr>
              <tr>
                <td class="p-2.5 font-extrabold text-white">T3 +A (16-00)</td>
                <td class="p-2.5 font-mono">16:00 – 00:00 (7h)</td>
                <td class="p-2.5 font-mono">16:00 – 00:00 (0h00)</td>
                <td class="p-2.5 text-amber-300 font-bold">+A (+1h00)</td>
                <td class="p-2.5 font-mono font-extrabold text-amber-300">1h00</td>
              </tr>
              <tr>
                <td class="p-2.5 font-extrabold text-sky-300">Diurno R0 (08-16)</td>
                <td class="p-2.5 font-mono">08:00 – 16:00 (7h)</td>
                <td class="p-2.5 font-mono">08:00 – 16:00 (0h00)</td>
                <td class="p-2.5 text-slate-400">Opcional (+A)</td>
                <td class="p-2.5 font-mono font-extrabold text-slate-300">0h00</td>
              </tr>
              <tr>
                <td class="p-2.5 font-extrabold text-sky-300">Diurno R0+1 (08-17)</td>
                <td class="p-2.5 font-mono">08:00 – 16:00 (7h)</td>
                <td class="p-2.5 font-mono">08:00 – 17:00 (+1h00)</td>
                <td class="p-2.5 text-slate-400">Opcional (+A)</td>
                <td class="p-2.5 font-mono font-extrabold text-amber-300">1h00</td>
              </tr>
              <tr>
                <td class="p-2.5 font-extrabold text-sky-300">Diurno R0+2 (08-18)</td>
                <td class="p-2.5 font-mono">08:00 – 16:00 (7h)</td>
                <td class="p-2.5 font-mono">08:00 – 18:00 (+2h00)</td>
                <td class="p-2.5 text-slate-400">Opcional (+A)</td>
                <td class="p-2.5 font-mono font-extrabold text-amber-300">2h00</td>
              </tr>
              <tr>
                <td class="p-2.5 font-extrabold text-sky-300">Diurno R0+3 (08-19)</td>
                <td class="p-2.5 font-mono">08:00 – 16:00 (7h)</td>
                <td class="p-2.5 font-mono">08:00 – 19:00 (+3h00)</td>
                <td class="p-2.5 text-slate-400">Opcional (+A)</td>
                <td class="p-2.5 font-mono font-extrabold text-amber-300">3h00</td>
              </tr>
              <tr>
                <td class="p-2.5 font-extrabold text-emerald-300">Diurno R0 (09-17)</td>
                <td class="p-2.5 font-mono">09:00 – 17:00 (7h)</td>
                <td class="p-2.5 font-mono">09:00 – 17:00 (0h00)</td>
                <td class="p-2.5 text-slate-400">Opcional (+A)</td>
                <td class="p-2.5 font-mono font-extrabold text-slate-300">0h00</td>
              </tr>
              <tr>
                <td class="p-2.5 font-extrabold text-amber-300">PAT (Plano Anual de Tiro)</td>
                <td class="p-2.5">Depende do turno original</td>
                <td class="p-2.5 font-mono">08:00 – 16:00 (editável)</td>
                <td class="p-2.5 text-slate-400">N/A</td>
                <td class="p-2.5 text-amber-200"><strong>Folga:</strong> todo o horário • <strong>T1/T2/Diurno:</strong> após 16h • <strong>T3:</strong> entrada até às 16h</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-1.5 text-xs text-slate-300">
          <div class="font-extrabold text-sky-300">Gozos e Ausências em Dias com 2 Turnos (GF, GT, DC, AS, A)</div>
          <p>Estes turnos funcionam de forma equivalente a Folga (<strong>O</strong>), mas num dia com <strong>2 turnos atribuídos</strong>, 1 registo substitui apenas <strong>um</strong> dos turnos; são necessários <strong>2 registos</strong> (ex.: 2× GF ou 2× GT) para substituir ambos os turnos do dia.</p>
        </div>
      </div>
    `;
  }

  function renderAllViews() {
    renderMonthYearSelectors();
    applyRoleUI();
    renderTabsHeader();
    if (activeTab === 'summary') renderSummaryView();
    else if (activeTab === 'element') renderElementDetailView();
    else if (activeTab === 'graduados') renderGraduadosView();
    else if (activeTab === 'rules') renderRulesView();
  }

  function handleLoginSubmit() {
    const email = (document.getElementById('loginEmailInput')?.value || '').trim().toLowerCase();
    const pass = document.getElementById('loginPasswordInput')?.value || '';
    const errEl = document.getElementById('loginErrorText');
    if (errEl) errEl.classList.add('hidden');

    const showErr = (m) => {
      if (errEl) {
        errEl.textContent = m;
        errEl.classList.remove('hidden');
      }
    };

    if (!email) return showErr('Introduza o seu email.');
    if (!turnosState) return showErr('Os dados do Drive ainda não foram carregados. Verifique a APP_SECRET ou clique em "Sincronizar".');

    const el = (turnosState.elements || []).find((e) => String(e.email || '').trim().toLowerCase() === email);
    const guest = !el ? (turnosState.guests || []).find((g) => String(g.email || '').trim().toLowerCase() === email) : null;
    const account = el || guest;

    if (!account) return showErr('Email não encontrado na Turnos EP.');
    const storedPass = String(account.password || '');
    if (storedPass && pass !== storedPass) return showErr('Palavra-passe incorreta.');

    const roleLevel = resolveUserRoleLevel(account, Boolean(guest));
    saveSession({
      id: Number(account.id),
      email: String(account.email).trim(),
      password: storedPass,
      name: account.name,
      usualName: account.usualName || '',
      scaleNum: el ? (el.scaleNum || '') : '',
      srh: el ? (el.srh || '') : '',
      roleLevel,
      isGuest: Boolean(guest)
    });

    document.getElementById('loginOverlay')?.classList.add('hidden');
    renderAllViews();
    showToast(`Bem-vindo, ${getDisplayName(account)}!`);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const cfg = HorasEPDriveSync.loadCfg();
    const urlInp = document.getElementById('cfgExecUrlInput');
    const secInp = document.getElementById('cfgSecretInput');
    if (urlInp) urlInp.value = cfg.execUrl;
    if (secInp) secInp.value = cfg.secret;

    const statusBanner = document.getElementById('loginSyncStatusText');
    if (!cfg.secret) {
      if (statusBanner) {
        statusBanner.textContent = turnosState
          ? '⚠️ Chave secreta (APP_SECRET) não definida. A usar cache local; configure em ⚙️ se precisar sincronizar.'
          : '⚠️ Chave secreta (APP_SECRET) em falta. Clique em ⚙️ para configurar a ligação ao Apps Script.';
      }
      updateSyncStatusIndicator(turnosState ? 'local_only' : 'offline');
    } else {
      if (statusBanner) statusBanner.textContent = '⏳ A ler escalas e trocas da Turnos EP no Drive...';
      const syncRes = await syncAllFromDrive(false);
      if (statusBanner) {
        if (syncRes && syncRes.ok && !syncRes.offlineFallback) {
          statusBanner.textContent = '✅ Dados da Turnos EP sincronizados! Pode iniciar sessão.';
        } else if (turnosState) {
          statusBanner.textContent = `⚠️ Ligação ao Drive indisponível (${syncRes.error || 'offline'}). A usar dados em cache.`;
        } else {
          statusBanner.textContent = `⚠️ Falha ao ler do Drive: ${syncRes.error || 'verifique a APP_SECRET e o URL /exec'}.`;
        }
      }
    }

    if (restoreSavedSession()) {
      document.getElementById('loginOverlay')?.classList.add('hidden');
      renderAllViews();
    } else {
      document.getElementById('loginOverlay')?.classList.remove('hidden');
    }

    document.getElementById('loginForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      handleLoginSubmit();
    });

    document.getElementById('btnSwitchUser')?.addEventListener('click', () => {
      saveSession(null);
      document.getElementById('loginPasswordInput').value = '';
      document.getElementById('loginOverlay')?.classList.remove('hidden');
    });

    document.getElementById('btnGoToday')?.addEventListener('click', () => {
      goToTodayDate();
    });

    document.getElementById('btnManualSync')?.addEventListener('click', async () => {
      if (!canSyncManual()) return;
      clearTimeout(saveTimer);
      await syncAllFromDrive(true);
      renderAllViews();
    });

    document.getElementById('selectMonth')?.addEventListener('change', (e) => {
      selectedMonth = Number(e.target.value);
      renderAllViews();
    });

    document.getElementById('selectYear')?.addEventListener('change', (e) => {
      selectedYear = Number(e.target.value);
      renderAllViews();
    });

    document.getElementById('tabBtnSummary')?.addEventListener('click', () => {
      if (!canViewAllElements()) return;
      activeTab = 'summary';
      renderAllViews();
    });
    document.getElementById('tabBtnElement')?.addEventListener('click', () => {
      activeTab = 'element';
      renderAllViews();
    });
    document.getElementById('tabBtnGraduados')?.addEventListener('click', () => {
      if (!canManageRoles()) return;
      activeTab = 'graduados';
      renderAllViews();
    });
    document.getElementById('tabBtnRules')?.addEventListener('click', () => {
      activeTab = 'rules';
      renderAllViews();
    });

    document.getElementById('btnOpenScriptCfg')?.addEventListener('click', () => {
      if (!hasDriveConfigAccess()) return;
      const curCfg = HorasEPDriveSync.loadCfg();
      if (urlInp) urlInp.value = curCfg.execUrl;
      if (secInp) secInp.value = curCfg.secret;
      document.getElementById('scriptCfgModal')?.classList.remove('hidden');
    });
    document.getElementById('btnCloseScriptCfg')?.addEventListener('click', () => {
      document.getElementById('scriptCfgModal')?.classList.add('hidden');
    });
    document.getElementById('btnSaveScriptCfg')?.addEventListener('click', async () => {
      if (!hasDriveConfigAccess()) return;
      const newUrl = (document.getElementById('cfgExecUrlInput')?.value || '').trim();
      const newSec = (document.getElementById('cfgSecretInput')?.value || '').trim();
      if (!newUrl || !newSec) {
        showToast('Preencha o URL e a APP_SECRET.');
        return;
      }
      HorasEPDriveSync.saveCfg({ execUrl: newUrl, secret: newSec, lastSyncAt: '' });
      document.getElementById('scriptCfgModal')?.classList.add('hidden');
      const res = await syncAllFromDrive(true);
      if (statusBanner) {
        statusBanner.textContent = (res && res.ok && !res.offlineFallback)
          ? '✅ Dados da Turnos EP sincronizados! Pode iniciar sessão.'
          : `⚠️ Aviso Drive: ${(res && res.error) || 'verifique a ligação'}`;
      }
      renderAllViews();
    });

    document.getElementById('btnTopDiurnos')?.addEventListener('click', () => {
      if (!canManageDiurnos()) return;
      renderDiurnosModalContent();
      document.getElementById('diurnosScheduleModal')?.classList.remove('hidden');
    });

    document.getElementById('btnCloseDiurnosModal')?.addEventListener('click', () => {
      document.getElementById('diurnosScheduleModal')?.classList.add('hidden');
    });

    document.getElementById('officialExcelTemplateInput')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file || !turnosReader) return;
      try {
        showToast('⏳ A preencher Mapa Excel Oficial por SRH...');
        const res = await HorasEPExports.exportOfficialTemplateExcel(
          file,
          getOrderedElements(),
          turnosReader,
          selectedYear,
          selectedMonth,
          hoursState.overrides,
          hoursState.diurnoSchedules
        );
        showToast(`✅ Mapa Excel preenchido (${res.matchedCount} elementos cruzados por SRH)!`);
      } catch (err) {
        showToast(`⚠️ Erro ao exportar Excel: ${err && err.message ? err.message : err}`);
      } finally {
        e.target.value = '';
      }
    });
  });
})(window);
