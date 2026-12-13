/* Horas EP — Motor de Cálculo de Horas Normais e Extras (v1.1.0) */
(function (global) {
  'use strict';

  const SHIFT_RULES = {
    T0: {
      code: 'T0',
      label: 'Turno 0 (00-08)',
      baseStartMin: 0,
      baseEndMin: 480,
      defaultStart: '23:45',
      defaultEnd: '08:00',
      mealBonusMin: 60,
      baseDurationMin: 480
    },
    T1: {
      code: 'T1',
      label: 'Turno 1 (08-16)',
      baseStartMin: 480,
      baseEndMin: 960,
      defaultStart: '07:45',
      defaultEnd: '16:00',
      mealBonusMin: 0,
      baseDurationMin: 480
    },
    T2: {
      code: 'T2',
      label: 'Turno 2 (08-19)',
      baseStartMin: 480,
      baseEndMin: 960,
      defaultStart: '07:45',
      defaultEnd: '19:00',
      mealBonusMin: 0,
      baseDurationMin: 480
    },
    T3: {
      code: 'T3',
      label: 'Turno 3 (16-00)',
      baseStartMin: 960,
      baseEndMin: 1440,
      defaultStart: '15:45',
      defaultEnd: '00:00',
      mealBonusMin: 60,
      baseDurationMin: 480
    },
    DIURNO: {
      code: 'DIURNO',
      label: 'Diurno',
      baseStartMin: 480,
      baseEndMin: 960,
      defaultStart: '07:45',
      defaultEnd: '16:00',
      mealBonusMin: 0,
      baseDurationMin: 480,
      modes: {
        '08-16': {
          label: 'Diurno (08-16)',
          officialStartMin: 480,
          officialEndMin: 960,
          defaultStart: '07:45',
          defaultEnd: '16:00'
        },
        '08-18': {
          label: 'Diurno (08-18)',
          officialStartMin: 480,
          officialEndMin: 960,
          defaultStart: '07:45',
          defaultEnd: '18:00'
        },
        '08-19': {
          label: 'Diurno (08-19)',
          officialStartMin: 480,
          officialEndMin: 960,
          defaultStart: '07:45',
          defaultEnd: '19:00'
        },
        '09-17': {
          label: 'Diurno (09-17)',
          officialStartMin: 540,
          officialEndMin: 1020,
          defaultStart: '09:00',
          defaultEnd: '17:00'
        }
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

    if (code === 'T3' && options.isContinuousAfterT1 && !options.customStart) {
      defStart = '16:00';
    }

    const startStr = (options.customStart && String(options.customStart).trim())
      ? String(options.customStart).trim()
      : defStart;
    const endStr = (options.customEnd && String(options.customEnd).trim())
      ? String(options.customEnd).trim()
      : defEnd;

    let startMin = timeStrToMinutes(startStr);
    let endMin = timeStrToMinutes(endStr);

    if (startMin === null) startMin = timeStrToMinutes(defStart);
    if (endMin === null) endMin = timeStrToMinutes(defEnd);

    let extraBefore = 0;
    let extraAfter = 0;

    if (code === 'T0') {
      extraBefore = startMin >= 720 ? (1440 - startMin) : 0;
      extraAfter = (endMin > 480 && endMin < 1200) ? (endMin - 480) : 0;
    } else if (code === 'T3') {
      extraBefore = (startMin < 960 && startMin >= 360) ? (960 - startMin) : 0;
      extraAfter = (endMin > 0 && endMin <= 480) ? endMin : 0;
    } else if (code === 'DIURNO' && diurnoMode === '09-17') {
      const refStart = 540;
      const refEnd = 1020;
      extraBefore = startMin < refStart ? (refStart - startMin) : 0;
      if (endMin > refEnd) {
        extraAfter = endMin - refEnd;
      } else if (endMin >= 0 && endMin <= 240) {
        extraAfter = (1440 - refEnd) + endMin;
      }
    } else {
      extraBefore = startMin < 480 ? (480 - startMin) : 0;
      if (endMin > 960) {
        extraAfter = endMin - 960;
      } else if (endMin >= 0 && endMin <= 240) {
        extraAfter = (1440 - 960) + endMin;
      }
    }

    const mealBonusMin = options.disableMealBonus ? 0 : (rule.mealBonusMin || 0);
    const baseMinutes = rule.baseDurationMin;
    const extraMinutes = Math.max(0, extraBefore + extraAfter + mealBonusMin);
    const totalMinutes = baseMinutes + extraMinutes;

    return {
      isWork: true,
      code,
      label: code === 'DIURNO' && rule.modes[diurnoMode] ? rule.modes[diurnoMode].label : rule.label,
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

  function computeDayHoursForElement(turnosReader, elementId, dateISO, dayOverrides = {}, defaultDiurnoMode = '08-16') {
    const rawItems = turnosReader.getDayItemsForElement(elementId, dateISO);
    const workItems = rawItems.filter((it) => ['T0', 'T1', 'T2', 'T3', 'DIURNO'].includes(String(it.code || '').toUpperCase()));
    const nonWorkItems = rawItems.filter((it) => !['T0', 'T1', 'T2', 'T3', 'DIURNO'].includes(String(it.code || '').toUpperCase()));

    const hasT1 = workItems.some((it) => String(it.code).toUpperCase() === 'T1');
    const hasT3 = workItems.some((it) => String(it.code).toUpperCase() === 'T3');
    const isT1PlusT3 = hasT1 && hasT3;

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
      const resolvedDiurnoMode = ov.diurnoMode || defaultDiurnoMode || '08-16';

      if (ov.customStart || ov.customEnd || (code === 'DIURNO' && ov.diurnoMode) || ov.disableMealBonus) {
        hasCustomEdit = true;
      }

      const calc = calculateShiftBlockHours(code, {
        customStart: ov.customStart || '',
        customEnd: ov.customEnd || '',
        diurnoMode: resolvedDiurnoMode,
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
        isEdited: Boolean(
          ov.customStart ||
          ov.customEnd ||
          (code === 'DIURNO' && ov.diurnoMode && ov.diurnoMode !== (defaultDiurnoMode || '08-16')) ||
          ov.disableMealBonus
        )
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

  function computeMonthSummaryForElement(turnosReader, elementId, year, monthIndex, allOverridesMap = {}, diurnoScheduleMap = {}) {
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const days = [];
    const defaultDiurnoMode = diurnoScheduleMap[Number(elementId)] || '08-16';

    let workedDaysCount = 0;
    let totalBaseMinutes = 0;
    let totalExtraMinutes = 0;
    let totalAllMinutes = 0;
    let editedDaysCount = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const dateISO = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const ovKey = `${dateISO}|${elementId}`;
      const dayOv = allOverridesMap[ovKey] || {};
      const dayData = computeDayHoursForElement(turnosReader, elementId, dateISO, dayOv, defaultDiurnoMode);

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
