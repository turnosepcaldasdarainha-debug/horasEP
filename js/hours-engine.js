/* Horas EP — Motor de Cálculo de Horas Normais e Extras (v1.0.0) */
(function (global) {
  'use strict';

  const SHIFT_RULES = {
    T0: {
      code: 'T0',
      label: 'Turno 0 (00-08)',
      baseStartMin: 0,       // 00:00
      baseEndMin: 480,       // 08:00 (8h = 480 min)
      defaultStart: '23:45', // -15m antes de 00:00
      defaultEnd: '08:00',
      mealBonusMin: 60,      // +1h00 por não poder sair para comer
      baseDurationMin: 480
    },
    T1: {
      code: 'T1',
      label: 'Turno 1 (08-16)',
      baseStartMin: 480,     // 08:00
      baseEndMin: 960,       // 16:00 (8h = 480 min)
      defaultStart: '07:45', // -15m antes de 08:00
      defaultEnd: '16:00',
      mealBonusMin: 0,
      baseDurationMin: 480
    },
    T2: {
      code: 'T2',
      label: 'Turno 2 (08-19)',
      baseStartMin: 480,     // 08:00
      baseEndMin: 960,       // 16:00 (base legal 8h, prolongamento obrigatório até 19:00 = +3h)
      defaultStart: '07:45', // -15m antes de 08:00
      defaultEnd: '19:00',   // +180m após 16:00 -> Total 3h15m
      mealBonusMin: 0,
      baseDurationMin: 480
    },
    T3: {
      code: 'T3',
      label: 'Turno 3 (16-00)',
      baseStartMin: 960,     // 16:00
      baseEndMin: 1440,      // 00:00 (8h = 480 min)
      defaultStart: '15:45', // -15m antes de 16:00
      defaultEnd: '00:00',
      mealBonusMin: 60,      // +1h00 por não poder sair para comer
      baseDurationMin: 480
    },
    DIURNO: {
      code: 'DIURNO',
      label: 'Diurno',
      baseStartMin: 480,     // 08:00
      baseEndMin: 960,       // 16:00 (8h = 480 min)
      defaultStart: '07:45',
      defaultEnd: '16:00',
      mealBonusMin: 0,
      baseDurationMin: 480,
      modes: {
        '08-16': { label: 'Diurno (08-16)', defaultStart: '07:45', defaultEnd: '16:00' }, // 0h15m
        '08-18': { label: 'Diurno (08-18)', defaultStart: '07:45', defaultEnd: '18:00' }, // 2h15m
        '08-19': { label: 'Diurno (08-19)', defaultStart: '07:45', defaultEnd: '19:00' }  // 3h15m
      }
    }
  };

  function timeStrToMinutes(timeStr) {
    if (!timeStr || typeof timeStr !== 'string') return null;
    const parts = timeStr.trim().split(':');
    if (parts.length < 2) return null;
    const hh = Number(parts[0]);
    const mm = Number(parts[1]);
    if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
    return hh * 60 + mm;
  }

  function formatMinutesAsHHMM(totalMinutes) {
    const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}:${String(m).padStart(2, '0')}`;
  }

  function formatMinutesHuman(totalMinutes) {
    const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (m === 0) return `${h}h00`;
    return `${h}h${String(m).padStart(2, '0')}m`;
  }

  /**
   * Calcula as horas base e extras de um único bloco de turno.
   * Regras:
   * - Cada turno tem base normal de 8h00 (480 min) dentro da janela oficial [baseStartMin, baseEndMin].
   * - Se entrada for antes de baseStartMin: soma (baseStartMin - entrada) como extra.
   * - Se entrada for depois de baseStartMin: perde os minutos extras anteriores à entrada, mas NÃO desconta horas extras nem base.
   * - Se saída for depois de baseEndMin: soma (saída - baseEndMin) como extra.
   * - Se saída for antes de baseEndMin: NÃO retira horas extras.
   * - T0 e T3 têm +60 min (1h00) extra de refeição por não poderem sair para comer (exceto se anulado manualmente).
   * - Se T1 + T3 ocorrerem no mesmo dia (serviço contínuo), o T3 tem por defeito entrada às 16:00 (0m antes) e saída às 00:00 + 1h00 refeição = 1h00 extra no T3 + 0h15m no T1 = 1h15m no total do dia.
   */
  function calculateShiftBlockHours(shiftCode, options = {}) {
    const code = String(shiftCode || '').toUpperCase();
    const rule = SHIFT_RULES[code];
    if (!rule) {
      return {
        isWork: false,
        code,
        baseMinutes: 0,
        extraMinutes: 0,
        totalMinutes: 0,
        startStr: '',
        endStr: '',
        mealBonusMin: 0,
        diurnoMode: ''
      };
    }

    const diurnoMode = code === 'DIURNO'
      ? (options.diurnoMode && rule.modes[options.diurnoMode] ? options.diurnoMode : '08-16')
      : '';

    let defStart = rule.defaultStart;
    let defEnd = rule.defaultEnd;

    if (code === 'DIURNO' && diurnoMode && rule.modes[diurnoMode]) {
      defStart = rule.modes[diurnoMode].defaultStart;
      defEnd = rule.modes[diurnoMode].defaultEnd;
    }

    // Regra especial: T1 + T3 no mesmo dia -> T3 entra por defeito às 16:00 (sem duplicar os 15m das 15:45)
    if (code === 'T3' && options.isContinuousAfterT1 && !options.customStart) {
      defStart = '16:00';
    }

    const startStr = (options.customStart && String(options.customStart).trim()) ? String(options.customStart).trim() : defStart;
    const endStr = (options.customEnd && String(options.customEnd).trim()) ? String(options.customEnd).trim() : defEnd;

    let startMin = timeStrToMinutes(startStr);
    let endMin = timeStrToMinutes(endStr);

    if (startMin === null) startMin = timeStrToMinutes(defStart);
    if (endMin === null) endMin = timeStrToMinutes(defEnd);

    let extraBefore = 0;
    let extraAfter = 0;

    if (code === 'T0') {
      // Base: 00:00 (0 ou 1440) até 08:00 (480)
      // Se startMin >= 720 (ex: 23:45 = 1425, 23:00 = 1380), é antes da meia-noite -> extra = 1440 - startMin
      // Se startMin < 720 (ex: 00:00 = 0, 00:10 = 10), é igual ou depois da entrada -> 0 extra antes
      if (startMin >= 720) {
        extraBefore = 1440 - startMin;
      } else {
        extraBefore = 0;
      }

      // Saída: base 08:00 (480). Se endMin > 480 e endMin <= 1080 (18:00), soma diferença
      if (endMin > 480 && endMin < 1200) {
        extraAfter = endMin - 480;
      } else {
        extraAfter = 0;
      }
    } else if (code === 'T3') {
      // Base: 16:00 (960) até 00:00 (1440 / 0)
      // Entrada antes das 16:00 (ex: 15:45 = 945): extraBefore = 960 - startMin (desde que > 360)
      if (startMin < 960 && startMin >= 360) {
        extraBefore = 960 - startMin;
      } else {
        extraBefore = 0;
      }

      // Saída: base 00:00 (endMin === 0 ou endMin === 1440).
      // Se endMin > 0 e endMin <= 480 (ex: saiu às 01:30 = 90), passou da meia-noite -> extraAfter = endMin
      if (endMin > 0 && endMin <= 480) {
        extraAfter = endMin;
      } else {
        extraAfter = 0;
      }
    } else {
      // T1 (08-16), T2 (08-19 -> base 08-16), DIURNO (base 08-16)
      // Base start: 08:00 (480), Base end: 16:00 (960)
      if (startMin < 480) {
        extraBefore = 480 - startMin;
      } else {
        extraBefore = 0;
      }

      // Se sair depois das 16:00 (960) — incluindo após meia-noite (0..240)
      if (endMin > 960) {
        extraAfter = endMin - 960;
      } else if (endMin >= 0 && endMin <= 240) {
        extraAfter = (1440 - 960) + endMin;
      } else {
        extraAfter = 0;
      }
    }

    const mealBonusMin = options.disableMealBonus ? 0 : (rule.mealBonusMin || 0);
    const baseMinutes = rule.baseDurationMin; // 480 min (8h00)
    const extraMinutes = Math.max(0, extraBefore + extraAfter + mealBonusMin);
    const totalMinutes = baseMinutes + extraMinutes;

    return {
      isWork: true,
      code,
      label: rule.label,
      diurnoMode,
      startStr,
      endStr,
      defaultStart: defStart,
      defaultEnd: defEnd,
      extraBeforeMin: extraBefore,
      extraAfterMin: extraAfter,
      mealBonusMin,
      baseMinutes,
      extraMinutes,
      totalMinutes
    };
  }

  /**
   * Calcula todos os turnos de um elemento num dia específico,
   * aplicando automaticamente a regra de continuidade T1 + T3 (total 1h15m extra).
   */
  function computeDayHoursForElement(turnosReader, elementId, dateISO, dayOverrides = {}) {
    const rawItems = turnosReader.getDayItemsForElement(elementId, dateISO);
    const workItems = rawItems.filter((it) => ['T0', 'T1', 'T2', 'T3', 'DIURNO'].includes(String(it.code || '').toUpperCase()));
    const nonWorkItems = rawItems.filter((it) => !['T0', 'T1', 'T2', 'T3', 'DIURNO'].includes(String(it.code || '').toUpperCase()));

    const hasT1 = workItems.some((it) => String(it.code).toUpperCase() === 'T1');
    const hasT3 = workItems.some((it) => String(it.code).toUpperCase() === 'T3');
    const isT1PlusT3 = hasT1 && hasT3;

    // Ordenar cronologicamente no dia: T0 -> T1 -> T2 -> DIURNO -> T3
    const orderMap = { T0: 0, T1: 1, T2: 2, DIURNO: 3, T3: 4 };
    const sortedWork = [...workItems].sort((a, b) => (orderMap[a.code] ?? 9) - (orderMap[b.code] ?? 9));

    let dayBaseMinutes = 0;
    let dayExtraMinutes = 0;
    let dayTotalMinutes = 0;
    let hasCustomEdit = false;

    const blocks = sortedWork.map((it, idx) => {
      const code = String(it.code).toUpperCase();
      const blockKey = `${code}_${idx}`;
      const ov = dayOverrides[blockKey] || dayOverrides[code] || {};
      if (ov.customStart || ov.customEnd || ov.diurnoMode || ov.disableMealBonus) {
        hasCustomEdit = true;
      }

      const calc = calculateShiftBlockHours(code, {
        customStart: ov.customStart || '',
        customEnd: ov.customEnd || '',
        diurnoMode: ov.diurnoMode || '08-16',
        disableMealBonus: Boolean(ov.disableMealBonus),
        isContinuousAfterT1: isT1PlusT3 && code === 'T3'
      });

      dayBaseMinutes += calc.baseMinutes;
      dayExtraMinutes += calc.extraMinutes;
      dayTotalMinutes += calc.totalMinutes;

      return {
        ...calc,
        blockKey,
        swapped: Boolean(it.swapped),
        ownerEl: it.ownerEl || null,
        note: it.note || '',
        isEdited: Boolean(ov.customStart || ov.customEnd || (code === 'DIURNO' && ov.diurnoMode && ov.diurnoMode !== '08-16') || ov.disableMealBonus)
      };
    });

    let statusLabel = 'Sem escala';
    let statusCode = '';
    if (blocks.length > 0) {
      statusCode = blocks.map((b) => b.code === 'DIURNO' ? `Dia (${b.diurnoMode})` : b.code).join(' + ');
      statusLabel = statusCode;
    } else if (nonWorkItems.length > 0) {
      const firstNonWork = nonWorkItems[0];
      statusCode = String(firstNonWork.code || '').toUpperCase();
      if (statusCode === 'F') statusLabel = firstNonWork.swapFolga ? 'Folga (Troca)' : 'Folga';
      else if (statusCode === 'FER') statusLabel = 'Férias';
      else if (statusCode === 'FLT') statusLabel = 'Falta';
      else statusLabel = statusCode;
    }

    return {
      dateISO,
      elementId: Number(elementId),
      isWorkDay: blocks.length > 0,
      isT1PlusT3,
      hasCustomEdit,
      statusCode,
      statusLabel,
      blocks,
      nonWorkItems,
      dayBaseMinutes,
      dayExtraMinutes,
      dayTotalMinutes
    };
  }

  /**
   * Calcula o resumo mensal completo para um elemento (dias 1 a N do mês).
   */
  function computeMonthSummaryForElement(turnosReader, elementId, year, monthIndex, allOverridesMap = {}) {
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const days = [];

    let workedDaysCount = 0;
    let totalBaseMinutes = 0;
    let totalExtraMinutes = 0;
    let totalAllMinutes = 0;
    let editedDaysCount = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const dateISO = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const ovKey = `${dateISO}|${elementId}`;
      const dayOv = allOverridesMap[ovKey] || {};
      const dayData = computeDayHoursForElement(turnosReader, elementId, dateISO, dayOv);

      if (dayData.isWorkDay) workedDaysCount++;
      if (dayData.hasCustomEdit) editedDaysCount++;
      totalBaseMinutes += dayData.dayBaseMinutes;
      totalExtraMinutes += dayData.dayExtraMinutes;
      totalAllMinutes += dayData.dayTotalMinutes;

      days.push(dayData);
    }

    return {
      elementId: Number(elementId),
      year,
      monthIndex,
      daysInMonth,
      days,
      workedDaysCount,
      editedDaysCount,
      totalBaseMinutes,
      totalExtraMinutes,
      totalAllMinutes
    };
  }

  global.HorasEPHoursEngine = {
    SHIFT_RULES,
    timeStrToMinutes,
    formatMinutesAsHHMM,
    formatMinutesHuman,
    calculateShiftBlockHours,
    computeDayHoursForElement,
    computeMonthSummaryForElement
  };
})(window);
