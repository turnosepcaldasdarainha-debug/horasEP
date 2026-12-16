/* Horas EP — Exportação Excel (.xlsx), Mapa Oficial (JSZip) e PDF (v1.4.4) */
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
          ? dObj.blocks.map((b) => `${b.excelCode}: ${b.startStr}-${b.endStr}${b.excelDeltaMin ? ` (${b.excelDeltaMin > 0 ? '+' : ''}${b.excelDeltaMin}m)` : ''}`).join(' | ')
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
        ? dObj.blocks.map((b) => `${b.excelCode} (${b.startStr}-${b.endStr})`).join(' + ')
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

  async function exportOfficialTemplateExcel(templateFile, elements, turnosReader, year, monthIndex, overridesMap, diurnoScheduleMap) {
    if (typeof JSZip === 'undefined') {
      throw new Error('Biblioteca JSZip ainda a carregar. Aguarde um momento e tente novamente.');
    }
    if (!templateFile) {
      throw new Error('Nenhum ficheiro Excel modelo foi selecionado.');
    }

    const arrayBuffer = await templateFile.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);

    const parser = new DOMParser();
    const serializer = new XMLSerializer();

    const wbFile = zip.file('xl/workbook.xml');
    const relsFile = zip.file('xl/_rels/workbook.xml.rels');
    if (!wbFile || !relsFile) {
      throw new Error('Ficheiro Excel inválido (estrutura XML em falta).');
    }

    const wbDoc = parser.parseFromString(await wbFile.async('string'), 'application/xml');
    const relsDoc = parser.parseFromString(await relsFile.async('string'), 'application/xml');

    // Encontrar a folha "Mapa Mensal Serviço" (ou a primeira folha)
    const sheetNodes = Array.from(wbDoc.getElementsByTagName('sheet'));
    const targetSheetNode =
      sheetNodes.find((s) => (s.getAttribute('name') || '').trim() === 'Mapa Mensal Serviço') ||
      sheetNodes[0];

    if (!targetSheetNode) {
      throw new Error('Folha "Mapa Mensal Serviço" não encontrada no ficheiro Excel.');
    }

    const rId =
      targetSheetNode.getAttribute('r:id') ||
      targetSheetNode.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const relNodes = Array.from(relsDoc.getElementsByTagName('Relationship'));
    const targetRel = relNodes.find((r) => r.getAttribute('Id') === rId);
    if (!targetRel) {
      throw new Error('Relação XML da folha não encontrada.');
    }

    let targetPath = targetRel.getAttribute('Target') || '';
    targetPath = targetPath.replace(/^\/+/, '');
    if (!targetPath.startsWith('xl/')) targetPath = `xl/${targetPath}`;

    const sheetZipFile = zip.file(targetPath);
    if (!sheetZipFile) {
      throw new Error(`Ficheiro da folha não encontrado: ${targetPath}`);
    }

    // Forçar recálculo de fórmulas ao abrir no Excel
    const wbNs = wbDoc.documentElement.namespaceURI;
    let calcPr = wbDoc.getElementsByTagName('calcPr')[0];
    if (!calcPr) {
      calcPr = wbDoc.createElementNS(wbNs, 'calcPr');
      wbDoc.documentElement.appendChild(calcPr);
    }
    calcPr.setAttribute('fullCalcOnLoad', '1');

    // Ler sharedStrings.xml para ler os nomes e SRH das colunas A e B
    const sharedStrings = [];
    const ssFile = zip.file('xl/sharedStrings.xml');
    if (ssFile) {
      const ssDoc = parser.parseFromString(await ssFile.async('string'), 'application/xml');
      const siNodes = ssDoc.getElementsByTagName('si');
      for (let i = 0; i < siNodes.length; i++) {
        const tNodes = siNodes[i].getElementsByTagName('t');
        let text = '';
        for (let j = 0; j < tNodes.length; j++) {
          text += tNodes[j].textContent || '';
        }
        sharedStrings.push(text);
      }
    }

    const sheetDoc = parser.parseFromString(await sheetZipFile.async('string'), 'application/xml');
    const ns = sheetDoc.documentElement.namespaceURI;
    const sheetData = sheetDoc.getElementsByTagName('sheetData')[0];
    if (!sheetData) {
      throw new Error('Estrutura sheetData não encontrada na folha.');
    }

    const colToIndex = (letters) => {
      let n = 0;
      for (let i = 0; i < letters.length; i++) {
        n = n * 26 + (letters.charCodeAt(i) - 64);
      }
      return n;
    };

    const indexToCol = (num) => {
      let s = '';
      let n = num;
      while (n > 0) {
        const rem = (n - 1) % 26;
        s = String.fromCharCode(65 + rem) + s;
        n = Math.floor((n - 1) / 26);
      }
      return s;
    };

    // Mapear linhas existentes para acesso rápido
    const rowsByNum = new Map();
    let maxRow = 0;
    Array.from(sheetData.getElementsByTagName('row')).forEach((rowEl) => {
      const rNum = Number(rowEl.getAttribute('r'));
      if (rNum > 0) {
        rowsByNum.set(rNum, rowEl);
        if (rNum > maxRow) maxRow = rNum;
      }
    });

    const getOrCreateRow = (rowNum) => {
      if (rowsByNum.has(rowNum)) return rowsByNum.get(rowNum);
      const rowEl = sheetDoc.createElementNS(ns, 'row');
      rowEl.setAttribute('r', String(rowNum));
      sheetData.appendChild(rowEl);
      rowsByNum.set(rowNum, rowEl);
      if (rowNum > maxRow) maxRow = rowNum;
      return rowEl;
    };

    const getCell = (rowNum, colNum, createIfMissing = false) => {
      const rowEl = createIfMissing ? getOrCreateRow(rowNum) : rowsByNum.get(rowNum);
      if (!rowEl) return null;
      const ref = `${indexToCol(colNum)}${rowNum}`;
      const cells = Array.from(rowEl.getElementsByTagName('c'));
      for (const c of cells) {
        if (c.getAttribute('r') === ref) return c;
      }
      if (!createIfMissing) return null;

      const newCell = sheetDoc.createElementNS(ns, 'c');
      newCell.setAttribute('r', ref);
      const insertBeforeNode = cells.find((c) => {
        const m = (c.getAttribute('r') || '').match(/^([A-Z]+)/);
        return m && colToIndex(m[1]) > colNum;
      });
      if (insertBeforeNode) rowEl.insertBefore(newCell, insertBeforeNode);
      else rowEl.appendChild(newCell);
      return newCell;
    };

    const readCellText = (cellEl) => {
      if (!cellEl) return '';
      const t = cellEl.getAttribute('t');
      if (t === 's') {
        const v = cellEl.getElementsByTagName('v')[0];
        const idx = v ? Number(v.textContent) : -1;
        return idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : '';
      }
      if (t === 'inlineStr') {
        const tNodes = cellEl.getElementsByTagName('t');
        let txt = '';
        for (let i = 0; i < tNodes.length; i++) txt += tNodes[i].textContent || '';
        return txt;
      }
      const v = cellEl.getElementsByTagName('v')[0];
      return v ? (v.textContent || '') : '';
    };

    const clearCell = (cellEl) => {
      if (!cellEl) return;
      cellEl.removeAttribute('t');
      while (cellEl.firstChild) cellEl.removeChild(cellEl.firstChild);
    };

    const setCellNumber = (rowNum, colNum, numVal) => {
      const cellEl = getCell(rowNum, colNum, true);
      clearCell(cellEl);
      const v = sheetDoc.createElementNS(ns, 'v');
      v.textContent = String(numVal);
      cellEl.appendChild(v);
    };

    const setCellString = (rowNum, colNum, strVal) => {
      const cellEl = getCell(rowNum, colNum, true);
      clearCell(cellEl);
      cellEl.setAttribute('t', 'inlineStr');
      const isEl = sheetDoc.createElementNS(ns, 'is');
      const tEl = sheetDoc.createElementNS(ns, 't');
      if (/^\s|\s$/.test(strVal)) {
        tEl.setAttribute('xml:space', 'preserve');
      }
      tEl.textContent = strVal;
      isEl.appendChild(tEl);
      cellEl.appendChild(isEl);
    };

    const dateToExcelSerial = (dt) => {
      const utc = Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate());
      return Math.floor((utc - Date.UTC(1899, 11, 30)) / 86400000);
    };

    // Atualizar Ano (C4 = col 3), Mês (I4 = col 9) e Data Última Atualização (V4 = col 22)
    setCellNumber(4, 3, Number(year));
    setCellString(4, 9, MONTH_NAMES[monthIndex].toUpperCase());
    setCellNumber(4, 22, dateToExcelSerial(new Date()));

    // Indexar elementos por SRH normalizado
    const elementsBySrh = new Map();
    const normalizeSrh = (v) => String(v ?? '').replace(/\D/g, '').replace(/^0+/, '') || String(v ?? '').trim();

    (elements || []).forEach((el) => {
      const key = normalizeSrh(el && el.srh);
      if (key) elementsBySrh.set(key, el);
    });

    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    let matchedCount = 0;
    const unmatchedRows = [];

    const fillElementShiftsOnRow = (r, el) => {
      const mSum = global.HorasEPHoursEngine.computeMonthSummaryForElement(
        turnosReader,
        el.id,
        year,
        monthIndex,
        overridesMap,
        diurnoScheduleMap
      );

      for (let d = 1; d <= 31; d++) {
        const baseCol = 3 + (d - 1) * 4; // C=3, G=7, K=11 ... DS=123
        clearCell(getCell(r, baseCol, false));
        clearCell(getCell(r, baseCol + 1, false));
        clearCell(getCell(r, baseCol + 2, false));
        clearCell(getCell(r, baseCol + 3, false));

        if (d > daysInMonth) continue;
        const dObj = mSum.days[d - 1];
        if (!dObj) continue;

        if (dObj.blocks && dObj.blocks.length > 0) {
          const b0 = dObj.blocks[0];
          setCellString(r, baseCol, String(b0.excelCode || b0.code));
          if (b0.excelDeltaMin && b0.excelDeltaMin !== 0) {
            setCellNumber(r, baseCol + 1, Number(b0.excelDeltaMin));
          }

          if (dObj.blocks.length > 1) {
            const b1 = dObj.blocks[1];
            setCellString(r, baseCol + 2, String(b1.excelCode || b1.code));
            if (b1.excelDeltaMin && b1.excelDeltaMin !== 0) {
              setCellNumber(r, baseCol + 3, Number(b1.excelDeltaMin));
            }
          }
        } else if (dObj.excelStatusCode || dObj.statusCode) {
          const stCode = String(dObj.excelStatusCode || dObj.statusCode).trim();
          if (stCode && stCode !== 'Sem escala') {
            setCellString(r, baseCol, stCode);
          }
        }
      }
    };

    // Verificar se o ficheiro já tem SRH preenchidos a partir da linha 9
    let hasExistingSrh = false;
    for (let r = 9; r <= maxRow; r++) {
      const srhVal = readCellText(getCell(r, 2, false)).trim();
      if (normalizeSrh(srhVal)) {
        hasExistingSrh = true;
        break;
      }
    }

    if (hasExistingSrh) {
      // Modo 1: Ficheiro já tem Nomes e SRH — cruzar por SRH preservando a ordem existente
      for (let r = 9; r <= maxRow; r++) {
        const nameVal = readCellText(getCell(r, 1, false)).trim();
        const srhVal = readCellText(getCell(r, 2, false)).trim();
        if (!nameVal && !srhVal) continue;

        const srhKey = normalizeSrh(srhVal);
        const el = srhKey ? elementsBySrh.get(srhKey) : null;
        if (!el) {
          if (srhKey) unmatchedRows.push(`${nameVal || '—'} (SRH ${srhVal})`);
          continue;
        }

        matchedCount++;
        fillElementShiftsOnRow(r, el);
      }
    } else {
      // Modo 2: Ficheiro modelo vazio — chefias primeiro (por categoria) e restantes por ordem alfabética
      const normalizeText = (s) =>
        String(s || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
          .toLowerCase();

      const getOfficialCategoryRank = (el) => {
        const cat = normalizeText(el && el.category);
        if (cat.includes('comiss')) return 0;
        if (cat.includes('chefe') && cat.includes('principal')) return 1;
        if (cat.includes('chefe')) return 2;
        return 3;
      };

      const sortedElements = [...(elements || [])]
        .filter(Boolean)
        .sort((a, b) => {
          const rankA = getOfficialCategoryRank(a);
          const rankB = getOfficialCategoryRank(b);
          if (rankA !== rankB) return rankA - rankB;
          return String(a.name || '').trim().localeCompare(String(b.name || '').trim(), 'pt', { sensitivity: 'base' });
        });

      let r = 9;
      sortedElements.forEach((el) => {
        const fullName = String(el.name || '').trim().toUpperCase();
        const rawSrh = String(el.srh ?? '').trim();
        setCellString(r, 1, fullName);
        if (rawSrh) {
          if (/^\d+$/.test(rawSrh)) {
            setCellNumber(r, 2, Number(rawSrh));
          } else {
            setCellString(r, 2, rawSrh);
          }
        } else {
          clearCell(getCell(r, 2, false));
        }

        matchedCount++;
        fillElementShiftsOnRow(r, el);
        r++;
      });
    }

    // Remover calcChain.xml e respetivas referências para o Excel reconstruir o cálculo sem avisos de reparação
    if (zip.file('xl/calcChain.xml')) {
      zip.remove('xl/calcChain.xml');
    }

    const ctFile = zip.file('[Content_Types].xml');
    if (ctFile) {
      const ctDoc = parser.parseFromString(await ctFile.async('string'), 'application/xml');
      const overrides = Array.from(ctDoc.getElementsByTagName('Override'));
      overrides.forEach((ov) => {
        if ((ov.getAttribute('PartName') || '').toLowerCase() === '/xl/calcchain.xml') {
          ov.parentNode.removeChild(ov);
        }
      });
      zip.file('[Content_Types].xml', serializer.serializeToString(ctDoc));
    }

    const relsToClean = Array.from(relsDoc.getElementsByTagName('Relationship'));
    relsToClean.forEach((rel) => {
      const target = (rel.getAttribute('Target') || '').toLowerCase();
      const type = (rel.getAttribute('Type') || '').toLowerCase();
      if (target.endsWith('calcchain.xml') || type.includes('calcchain')) {
        rel.parentNode.removeChild(rel);
      }
    });
    zip.file('xl/_rels/workbook.xml.rels', serializer.serializeToString(relsDoc));

    // Gravar os XML atualizados de volta no ZIP original
    zip.file(targetPath, serializer.serializeToString(sheetDoc));
    zip.file('xl/workbook.xml', serializer.serializeToString(wbDoc));

    const blob = await zip.generateAsync({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      compression: 'DEFLATE'
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const mm = String(monthIndex + 1).padStart(2, '0');
    a.download = `${year}-${mm} MAPA PREVISÃO SERVIÇOS CALDAS RAINHA.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);

    return { matchedCount, unmatchedRows };
  }

  global.HorasEPExports = {
    exportAllElementsMonthExcel,
    exportOfficialTemplateExcel,
    exportSingleElementMonthPDF,
    exportAllElementsSummaryPDF
  };
})(window);
