/* Horas EP — Exportação Excel (.xlsx) e PDF (v1.3.1) */
(function (global) {
  'use strict';

  const MONTH_NAMES = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  function formatMinutesHHMM(mins) {
    return global.HorasEPHoursEngine.formatMinutesAsHHMM(mins);
  }

  function exportAllElementsMonthExcel(elements, turnosReader, year, monthIndex, overridesMap, diurnoScheduleMap) {
    if (typeof XLSX === 'undefined') {
      alert('Biblioteca Excel (SheetJS) ainda a carregar. Tente novamente dentro de instantes.');
      return;
    }

    const monthName = MONTH_NAMES[monthIndex];

    const summaryRows = [
      [`MAPA MENSAL DE HORAS E HORAS EXTRAS — ${monthName.toUpperCase()} ${year}`],
      ['Estabelecimento Prisional de Caldas da Rainha • Complemento Turnos EP (Base 7h00/turno)'],
      [],
      ['Nº Escala', 'SRH', 'Nome', 'Categoria', 'Dias Serviço', 'Horas Base', 'Horas Extras', 'Total Horas', 'Dias Editados']
    ];

    const detailRows = [
      [`DETALHE DIÁRIO POR ELEMENTO — ${monthName.toUpperCase()} ${year}`],
      [],
      ['Nº Escala', 'SRH', 'Nome', 'Dia', 'Data', 'Dia Semana', 'Turno(s)', 'Entrada / Saída', 'Horas Base', 'Horas Extras', 'Total Dia', 'Observações']
    ];

    elements.forEach((el) => {
      const mSum = global.HorasEPHoursEngine.computeMonthSummaryForElement(
        turnosReader,
        el.id,
        year,
        monthIndex,
        overridesMap,
        diurnoScheduleMap
      );

      summaryRows.push([
        el.scaleNum || '',
        el.srh || '',
        el.name || '',
        el.category || '',
        mSum.workedDaysCount,
        formatMinutesHHMM(mSum.totalBaseMinutes),
        formatMinutesHHMM(mSum.totalExtraMinutes),
        formatMinutesHHMM(mSum.totalAllMinutes),
        mSum.editedDaysCount
      ]);

      mSum.days.forEach((dObj, idx) => {
        const dayNum = idx + 1;
        const dt = new Date(year, monthIndex, dayNum, 12, 0, 0);
        const wd = WEEKDAY_SHORT[dt.getDay()];
        const timesDesc = dObj.blocks.length > 0
          ? dObj.blocks.map((b) => `${b.code}: ${b.startStr}-${b.endStr}${b.mealBonusMin > 0 ? ' (+1h ref.)' : ''}`).join(' | ')
          : '—';
        const notesDesc = dObj.blocks.map((b) => b.note).filter(Boolean).join(' • ');

        detailRows.push([
          el.scaleNum || '',
          el.srh || '',
          el.name || '',
          dayNum,
          `${String(dayNum).padStart(2, '0')}/${String(monthIndex + 1).padStart(2, '0')}/${year}`,
          wd,
          dObj.statusLabel || 'Sem escala',
          timesDesc,
          formatMinutesHHMM(dObj.dayBaseMinutes),
          formatMinutesHHMM(dObj.dayExtraMinutes),
          formatMinutesHHMM(dObj.dayTotalMinutes),
          notesDesc
        ]);
      });
    });

    const wb = XLSX.utils.book_new();
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    wsSummary['!cols'] = [
      { wch: 11 }, { wch: 10 }, { wch: 30 }, { wch: 18 },
      { wch: 13 }, { wch: 13 }, { wch: 14 }, { wch: 14 }, { wch: 14 }
    ];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumo Mensal');

    const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
    wsDetail['!cols'] = [
      { wch: 10 }, { wch: 10 }, { wch: 26 }, { wch: 6 },
      { wch: 12 }, { wch: 11 }, { wch: 18 }, { wch: 34 },
      { wch: 12 }, { wch: 13 }, { wch: 12 }, { wch: 30 }
    ];
    XLSX.utils.book_append_sheet(wb, wsDetail, 'Detalhe Diário');

    const fileName = `Mapa_Horas_${monthName}_${year}.xlsx`;
    XLSX.writeFile(wb, fileName);
  }

  function exportSingleElementMonthPDF(el, mSum) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      alert('Biblioteca PDF ainda a carregar. Tente novamente dentro de instantes.');
      return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const monthName = MONTH_NAMES[mSum.monthIndex];

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(`Mapa Individual de Horas — ${monthName} ${mSum.year}`, 14, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(`Elemento: ${el.name || '—'}   |   Nº Escala: ${el.scaleNum || '—'}   |   SRH: ${el.srh || '—'}`, 14, 21);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(
      `Dias Serviço: ${mSum.workedDaysCount}   •   Horas Base (7h): ${formatMinutesHHMM(mSum.totalBaseMinutes)}   •   Horas Extras: ${formatMinutesHHMM(mSum.totalExtraMinutes)}   •   Total Geral: ${formatMinutesHHMM(mSum.totalAllMinutes)}`,
      14,
      27
    );

    let y = 34;
    doc.setFontSize(8);
    doc.text('Dia', 14, y);
    doc.text('Sem.', 23, y);
    doc.text('Turno(s)', 35, y);
    doc.text('Horário Registado', 75, y);
    doc.text('H. Base', 142, y);
    doc.text('H. Extra', 162, y);
    doc.text('Total', 182, y);
    doc.setLineWidth(0.35);
    doc.line(14, y + 1.5, 196, y + 1.5);
    y += 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);

    mSum.days.forEach((dObj, idx) => {
      const dayNum = idx + 1;
      const dt = new Date(mSum.year, mSum.monthIndex, dayNum, 12, 0, 0);
      const wd = WEEKDAY_SHORT[dt.getDay()];
      const timesStr = dObj.blocks.length > 0
        ? dObj.blocks.map((b) => `${b.code} (${b.startStr}-${b.endStr}${b.mealBonusMin ? ' +1h' : ''})`).join(' + ')
        : '—';

      doc.text(String(dayNum).padStart(2, '0'), 14, y);
      doc.text(wd, 23, y);
      doc.text(String(dObj.statusLabel || '—').slice(0, 22), 35, y);
      doc.text(timesStr.slice(0, 38), 75, y);
      doc.text(dObj.isWorkDay ? formatMinutesHHMM(dObj.dayBaseMinutes) : '—', 142, y);
      doc.setFont('helvetica', dObj.dayExtraMinutes > 0 ? 'bold' : 'normal');
      doc.text(dObj.isWorkDay ? formatMinutesHHMM(dObj.dayExtraMinutes) : '—', 162, y);
      doc.setFont('helvetica', 'normal');
      doc.text(dObj.isWorkDay ? formatMinutesHHMM(dObj.dayTotalMinutes) : '—', 182, y);

      doc.setDrawColor(225, 225, 225);
      doc.setLineWidth(0.1);
      doc.line(14, y + 1.5, 196, y + 1.5);
      doc.setDrawColor(0, 0, 0);
      y += 5.4;
    });

    y += 2;
    doc.setLineWidth(0.4);
    doc.line(14, y, 196, y);
    y += 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('TOTAIS DO MÊS:', 75, y);
    doc.text(formatMinutesHHMM(mSum.totalBaseMinutes), 142, y);
    doc.text(formatMinutesHHMM(mSum.totalExtraMinutes), 162, y);
    doc.text(formatMinutesHHMM(mSum.totalAllMinutes), 182, y);

    const safeName = String(el.scaleName || el.name || 'Elemento').replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`Horas_${safeName}_${monthName}_${mSum.year}.pdf`);
  }

  function exportAllElementsSummaryPDF(elements, turnosReader, year, monthIndex, overridesMap, diurnoScheduleMap) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      alert('Biblioteca PDF ainda a carregar. Tente novamente dentro de instantes.');
      return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const monthName = MONTH_NAMES[monthIndex];

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(`Resumo Geral de Horas e Horas Extras — ${monthName} ${year}`, 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Estabelecimento Prisional de Caldas da Rainha • Base 7h00/turno • Elementos: ${elements.length}`, 14, 21);

    let y = 29;
    const drawHeader = (yPos) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text('Esc.', 14, yPos);
      doc.text('SRH', 28, yPos);
      doc.text('Elemento', 46, yPos);
      doc.text('Dias', 124, yPos);
      doc.text('H. Base', 140, yPos);
      doc.text('H. Extras', 161, yPos);
      doc.text('Total', 182, yPos);
      doc.setLineWidth(0.35);
      doc.line(14, yPos + 1.5, 196, yPos + 1.5);
    };

    drawHeader(y);
    y += 6;

    let grandBase = 0;
    let grandExtra = 0;
    let grandTotal = 0;

    elements.forEach((el) => {
      if (y > 276) {
        doc.addPage('a4', 'portrait');
        y = 16;
        drawHeader(y);
        y += 6;
      }
      const mSum = global.HorasEPHoursEngine.computeMonthSummaryForElement(
        turnosReader,
        el.id,
        year,
        monthIndex,
        overridesMap,
        diurnoScheduleMap
      );
      grandBase += mSum.totalBaseMinutes;
      grandExtra += mSum.totalExtraMinutes;
      grandTotal += mSum.totalAllMinutes;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(String(el.scaleNum || '—'), 14, y);
      doc.text(String(el.srh || '—'), 28, y);
      doc.text(String(el.name || '').slice(0, 38), 46, y);
      doc.text(String(mSum.workedDaysCount), 124, y);
      doc.text(formatMinutesHHMM(mSum.totalBaseMinutes), 140, y);
      doc.setFont('helvetica', 'bold');
      doc.text(formatMinutesHHMM(mSum.totalExtraMinutes), 161, y);
      doc.setFont('helvetica', 'normal');
      doc.text(formatMinutesHHMM(mSum.totalAllMinutes), 182, y);

      doc.setDrawColor(225, 225, 225);
      doc.setLineWidth(0.1);
      doc.line(14, y + 1.5, 196, y + 1.5);
      doc.setDrawColor(0, 0, 0);
      y += 5.6;
    });

    y += 2;
    doc.setLineWidth(0.4);
    doc.line(14, y, 196, y);
    y += 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('TOTAIS GERAIS:', 46, y);
    doc.text(formatMinutesHHMM(grandBase), 140, y);
    doc.text(formatMinutesHHMM(grandExtra), 161, y);
    doc.text(formatMinutesHHMM(grandTotal), 182, y);

    doc.save(`Resumo_Geral_Horas_${monthName}_${year}.pdf`);
  }

  global.HorasEPExports = {
    exportAllElementsMonthExcel,
    exportSingleElementMonthPDF,
    exportAllElementsSummaryPDF
  };
})(window);
