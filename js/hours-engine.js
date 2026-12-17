/* Horas EP — Motor de Cálculo de Horas Normais, Extras e Exportação Excel (v1.4.8) */
(function (global) {
  'use strict';

  const SHIFT_RULES = {
    T0: {
      code: 'T0',
      excelBaseCode: 'T0',
      label: 'Turno 0 (00-08)',
      officialStartMin: 0,
      officialEndMin: 480,
      baseStartMin: 0,
      baseEndMin: 480,
      defaultStart: '23:45',
      defaultEnd: '08:15',
      defaultMealBonus: true,
      mealBonusMin: 60,
      baseDurationMin: 420
    },
    T1: {
      code: 'T1',
      excelBaseCode: 'T1',
      label: 'Turno 1 (08-16)',
      officialStartMin: 480,
      officialEndMin: 960,
      baseStartMin: 480,
      baseEndMin: 960,
      defaultStart: '07:45',
      defaultEnd: '16:00',
      defaultMealBonus: false,
      mealBonusMin: 0,
      baseDurationMin: 420
    },
    T2: {
      code: 'T2',
      excelBaseCode: 'T2',
      label: 'Turno 2 (08-19)',
      officialStartMin: 480,
      officialEndMin: 1140,
      baseStartMin: 480,
      baseEndMin: 960,
      defaultStart: '07:45',
      defaultEnd: '19:15',
      defaultMealBonus: false,
      mealBonusMin: 0,
      baseDurationMin: 420
    },
    T3: {
      code: 'T3',
      excelBaseCode: 'T3',
      label: 'Turno 3 (16-00)',
      officialStartMin: 960,
      officialEndMin: 1440,
      baseStartMin: 960,
      baseEndMin: 1440,
      defaultStart: '15:45',
      defaultEnd: '00:00',
      defaultMealBonus: true,
      mealBonusMin: 60,
      baseDurationMin: 420
    },
    DIURNO: {
      code: 'DIURNO',
      excelBaseCode: 'R0',
      label: 'Diurno',
      officialStartMin: 480,
      officialEndMin: 960,
      baseStartMin: 480,
      baseEndMin: 960,
      defaultStart: '07:45',
      defaultEnd: '16:00',
      defaultMealBonus: false,
      mealBonusMin: 0,
      baseDurationMin: 420,
      modes: {
        '08-16': {
          excelBaseCode: 'R0',
          label: 'Diurno R0 (08-16)',
          officialStartMin: 480,
          officialEndMin: 960,
          defaultStart: '07:45',
          defaultEnd: '16:00'
        },
        '08-17': {
          excelBaseCode: 'R0+1',
          label: 'Diurno R0+1 (08-17)',
          officialStartMin: 480,
          officialEndMin: 1020,
          defaultStart: '07:45',
          defaultEnd: '17:00'
        },
        '08-18': {
          excelBaseCode: 'R0+2',
          label: 'Diurno R0+2 (08-18)',
          officialStartMin: 480,
          officialEndMin: 1080,
          defaultStart: '07:45',
          defaultEnd: '18:00'
        },
        '08-19': {
          excelBaseCode: 'R0+3',
          label: 'Diurno R0+3 (08-19)',
          officialStartMin: 480,
          officialEndMin: 1140,
          defaultStart: '07:45',
          defaultEnd: '19:00'
        },
        '09-17': {
          excelBaseCode: 'R0',
          label: 'Diurno R0 (09-17)',
          officialStartMin: 540,
          officialEndMin: 1020,
          defaultStart: '09:00',
          defaultEnd: '17:00'
        }
      }
    }
  };

  const EXCEL_SHIFT_LIST = [
    'T0', 'T0 +A',
    'T1', 'T1 +A',
    'T2', 'T2 +A',
    'T3', 'T3 +A',
    'R0', 'R0 +A',
    'R0+1', 'R0+1 +A',
    'R0+2', 'R0+2 +A',
    'R0+3', 'R0+3 +A',
    'A', 'AS', 'DC', 'F', 'GF', 'GT', 'O', 'O +SE', 'PAT'
  ];

  const NON_WORK_LABELS = {
    O: 'Folga',
    'O +SE': 'Folga + Serv. Externo',
    F: 'Férias',
    A: 'Ausência',
    AS: 'Ativ. Sindical',
    DC: 'Descanso Compensatório',
    GF: 'Gozo Feriado',
    GT: 'Gozo Tolerância',
    PAT: 'Plano Anual de Tiro'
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
        excelCode: code,
        excelDeltaMin: 0,
        baseMinutes: 0,
        extraMinutes: 0,
        totalMinutes: 0,
        startStr: '',
        endStr: '',
        hasMealBonus: false,
        mealBonusMin: 0,
        diurnoMode: ''
      };
    }

    const diurnoMode = code === 'DIURNO'
      ? (options.diurnoMode && rule.modes[options.diurnoMode] ? options.diurnoMode : '08-16')
      : '';

    const modeObj = (code === 'DIURNO' && diurnoMode && rule.modes[diurnoMode]) ? rule.modes[diurnoMode] : null;
    const defStart = (code === 'T3' && options.isContinuousAfterT1)
      ? '16:00'
      : (modeObj ? modeObj.defaultStart : rule.defaultStart);
    const defEnd = modeObj ? modeObj.defaultEnd : rule.defaultEnd;
    const officialStartMin = modeObj ? modeObj.officialStartMin : rule.officialStartMin;
    const officialEndMin = modeObj ? modeObj.officialEndMin : rule.officialEndMin;
    const excelBaseCode = modeObj ? modeObj.excelBaseCode : rule.excelBaseCode;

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

    // 1. Horas extras face à base normal de 7h (descontada 1h refeição)
    let extraBefore = 0;
    let extraAfter = 0;

    // 2. Diferença em minutos face ao horário oficial da sigla no Excel (coluna H (min))
    // Na exportação Excel, os 15m antes do início por defeito não são colocados,
    // a não ser que a entrada seja mais de 30m antes da hora oficial (ou haja edição à saída).
    let excelBeforeMin = 0;
    let excelAfterMin = 0;

    if (code === 'T0') {
      // Oficial 00:00 (0) - 08:00 (480)
      const normStart = startMin >= 720 ? (startMin - 1440) : startMin; // ex: 23:45 -> -15
      const normEnd = endMin < normStart ? (endMin + 1440) : endMin;
      extraBefore = normStart < 0 ? (-normStart) : 0;
      extraAfter = normEnd > 480 ? (normEnd - 480) : 0;
      excelBeforeMin = extraBefore > 30 ? extraBefore : 0;
      excelAfterMin = normEnd - officialEndMin;
    } else if (code === 'T3') {
      // Oficial 16:00 (960) - 00:00 (1440)
      const normStart = startMin < 360 ? (startMin + 1440) : startMin;
      const normEnd = (endMin <= 480) ? (endMin + 1440) : endMin;
      extraBefore = normStart < 960 ? (960 - normStart) : 0;
      extraAfter = normEnd > 1440 ? (normEnd - 1440) : 0;
      excelBeforeMin = extraBefore > 30 ? extraBefore : 0;
      excelAfterMin = normEnd - officialEndMin;
    } else if (code === 'DIURNO' && diurnoMode === '09-17') {
      const refStart = 540;
      const refEnd = 1020;
      const normEnd = (endMin >= 0 && endMin <= 240) ? (endMin + 1440) : endMin;
      extraBefore = startMin < refStart ? (refStart - startMin) : 0;
      extraAfter = normEnd > refEnd ? (normEnd - refEnd) : 0;
      excelBeforeMin = extraBefore > 30 ? extraBefore : 0;
      excelAfterMin = normEnd - officialEndMin;
    } else {
      // T1 (08-16), T2 (08-19), Diurno (08-16, 08-17, 08-18, 08-19) — base 7h: 08:00-16:00
      const normEnd = (endMin >= 0 && endMin <= 240) ? (endMin + 1440) : endMin;
      extraBefore = startMin < 480 ? (480 - startMin) : 0;
      extraAfter = normEnd > 960 ? (normEnd - 960) : 0;
      excelBeforeMin = extraBefore > 30 ? extraBefore : 0;
      excelAfterMin = normEnd - officialEndMin;
    }

    const excelDeltaMin = excelBeforeMin + excelAfterMin;

    // +A (+1h refeição): T0 e T3 ativo por defeito; restantes desativado por defeito; editável em todos
    let hasMealBonus = Boolean(rule.defaultMealBonus);
    if (typeof options.mealBonus === 'boolean') {
      hasMealBonus = options.mealBonus;
    } else if (options.disableMealBonus) {
      hasMealBonus = false;
    }

    const mealBonusMin = hasMealBonus ? 60 : 0;
    const baseMinutes = rule.baseDurationMin;
    const extraMinutes = Math.max(0, extraBefore + extraAfter + mealBonusMin);
    const totalMinutes = baseMinutes + extraMinutes;

    const autoExcelCode = hasMealBonus ? `${excelBaseCode} +A` : excelBaseCode;
    const excelCode = (options.excelShiftOverride && String(options.excelShiftOverride).trim())
      ? String(options.excelShiftOverride).trim()
      : autoExcelCode;

    return {
      isWork: true,
      code,
      excelBaseCode,
      autoExcelCode,
      excelCode,
      excelShiftOverride: (options.excelShiftOverride && String(options.excelShiftOverride).trim()) || '',
      excelDeltaMin: Math.round(excelDeltaMin),
      label: modeObj ? modeObj.label : rule.label,
      diurnoMode,
      startStr,
      endStr,
      defaultStart: defStart,
      defaultEnd: defEnd,
      extraBeforeMin: extraBefore,
      extraAfterMin: extraAfter,
      hasMealBonus,
      defaultMealBonus: Boolean(rule.defaultMealBonus),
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

      const ruleDefMeal = Boolean(SHIFT_RULES[code] && SHIFT_RULES[code].defaultMealBonus);
      const mealChanged = (typeof ov.mealBonus === 'boolean' && ov.mealBonus !== ruleDefMeal) || Boolean(ov.disableMealBonus);

      if (ov.customStart || ov.customEnd || (code === 'DIURNO' && ov.diurnoMode) || mealChanged || ov.excelShiftOverride) {
        hasCustomEdit = true;
      }

      const calc = calculateShiftBlockHours(code, {
        customStart: ov.customStart || '',
        customEnd: ov.customEnd || '',
        diurnoMode: resolvedDiurnoMode,
        mealBonus: typeof ov.mealBonus === 'boolean' ? ov.mealBonus : undefined,
        disableMealBonus: Boolean(ov.disableMealBonus),
        excelShiftOverride: ov.excelShiftOverride || '',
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
          mealChanged ||
          ov.excelShiftOverride
        )
      };
    });

    // Cálculo de Horas para o turno PAT (Plano Anual de Tiro)
    const patItems = nonWorkItems.filter((it) => String(it.code || '').toUpperCase() === 'PAT');
    if (patItems.length > 0) {
      const origItems = (typeof turnosReader.getOriginalDayItemsForElement === 'function')
        ? turnosReader.getOriginalDayItemsForElement(elementId, dateISO)
        : [];
      const origCodes = origItems.map((it) => String(it.code || '').toUpperCase());

      const origHasT3 = origCodes.includes('T3');
      const origHasDayShift = origCodes.some((c) => ['T1', 'T2', 'DIURNO'].includes(c));
      const origWasFolga = !origHasT3 && !origHasDayShift && !origCodes.includes('T0');

      patItems.forEach((patIt, pIdx) => {
        const blockKey = `PAT_${pIdx}`;
        const ov = dayOverrides[blockKey] || dayOverrides.PAT || {};
        const startStr = (ov.customStart && String(ov.customStart).trim()) ? String(ov.customStart).trim() : '08:00';
        const endStr = (ov.customEnd && String(ov.customEnd).trim()) ? String(ov.customEnd).trim() : '16:00';

        let startMin = timeStrToMinutes(startStr);
        let endMin = timeStrToMinutes(endStr);
        if (startMin === null) startMin = 480;
        if (endMin === null) endMin = 960;
        const normEnd = endMin < startMin ? (endMin + 1440) : endMin;

        let patBaseMin = 0;
        let patExtraMin = 0;

        if (origWasFolga) {
          // Folga original: todo o horário marcado do PAT conta como Horas Extras
          patExtraMin = Math.max(0, normEnd - startMin);
        } else if (origHasT3) {
          // Dia de T3: conta como Horas Extras desde a entrada até às 16:00 (960 min)
          patExtraMin = Math.max(0, Math.min(normEnd, 960) - startMin);
        } else if (origHasDayShift) {
          // Dia de serviço (T1, T2 ou Diurno): só conta como Extras o que ultrapassar as 16:00
          patBaseMin = blocks.length === 0 ? 420 : 0;
          patExtraMin = normEnd > 960 ? (normEnd - 960) : 0;
        }

        if (ov.customStart || ov.customEnd || ov.excelShiftOverride) {
          hasCustomEdit = true;
        }

        dayBaseMinutes += patBaseMin;
        dayExtraMinutes += patExtraMin;
        dayTotalMinutes += (patBaseMin + patExtraMin);

        blocks.push({
          isWork: true,
          code: 'PAT',
          excelBaseCode: 'PAT',
          autoExcelCode: 'PAT',
          excelCode: (ov.excelShiftOverride && String(ov.excelShiftOverride).trim()) || 'PAT',
          excelShiftOverride: (ov.excelShiftOverride && String(ov.excelShiftOverride).trim()) || '',
          excelDeltaMin: 0,
          label: 'Plano Anual de Tiro (PAT)',
          diurnoMode: '',
          startStr,
          endStr,
          defaultStart: '08:00',
          defaultEnd: '16:00',
          extraBeforeMin: 0,
          extraAfterMin: patExtraMin,
          hasMealBonus: false,
          defaultMealBonus: false,
          mealBonusMin: 0,
          baseMinutes: patBaseMin,
          extraMinutes: patExtraMin,
          totalMinutes: patBaseMin + patExtraMin,
          blockKey,
          swapped: false,
          ownerEl: null,
          note: patIt.note || (origWasFolga ? 'PAT em Folga (Extras)' : (origHasT3 ? 'PAT em dia de T3 (Extras até 16h)' : 'PAT em serviço')),
          isEdited: Boolean(ov.customStart || ov.customEnd || ov.excelShiftOverride)
        });
      });
    }

    const partialNonWorkCodes = nonWorkItems
      .map((it) => String(it.code || '').trim().toUpperCase())
      .filter((c) => c && c !== 'PAT');

    let statusLabel = 'Sem escala';
    let statusCode = '';
    let excelStatusCode = '';
    if (blocks.length > 0) {
      const combinedCodes = [...blocks.map((b) => b.excelCode), ...partialNonWorkCodes];
      statusCode = combinedCodes.join(' + ');
      statusLabel = statusCode;
    } else if (nonWorkItems.length > 0) {
      const firstNonWork = nonWorkItems[0];
      statusCode = String(firstNonWork.code || '').trim().toUpperCase();
      const dayNonWorkOv = dayOverrides._nonWork || {};
      excelStatusCode = (dayNonWorkOv.excelShiftOverride && String(dayNonWorkOv.excelShiftOverride).trim())
        ? String(dayNonWorkOv.excelShiftOverride).trim()
        : statusCode;
      if (dayNonWorkOv.excelShiftOverride) hasCustomEdit = true;
      const allSameCode = nonWorkItems.every((it) => String(it.code || '').trim().toUpperCase() === statusCode);
      if (statusCode === 'O') statusLabel = firstNonWork.swapFolga ? 'Folga (O • Troca)' : 'Folga (O)';
      else if (nonWorkItems.length > 1 && allSameCode && NON_WORK_LABELS[statusCode]) {
        statusLabel = `${NON_WORK_LABELS[statusCode]} (${nonWorkItems.length}× ${statusCode})`;
      } else if (nonWorkItems.length > 1) {
        statusLabel = nonWorkItems.map((it) => String(it.code || '').trim().toUpperCase()).join(' + ');
      } else if (NON_WORK_LABELS[statusCode]) {
        statusLabel = `${NON_WORK_LABELS[statusCode]} (${statusCode})`;
      } else {
        statusLabel = statusCode;
      }
    }

    return {
      dateISO,
      elementId: Number(elementId),
      isWorkDay: blocks.length > 0,
      isT1PlusT3,
      hasCustomEdit,
      statusCode,
      excelStatusCode,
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
    EXCEL_SHIFT_LIST,
    NON_WORK_LABELS,
    timeStrToMinutes,
    formatMinutesAsHHMM,
    formatMinutesHuman,
    calculateShiftBlockHours,
    computeDayHoursForElement,
    computeMonthSummaryForElement
  };
})(window);
