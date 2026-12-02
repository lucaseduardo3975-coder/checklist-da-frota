import type {Answer, Bundle, Checklist, Photo} from './types';
import {formatDate, formatTime, answerNames, statuses, dateKey, FROTA_TIMEZONE} from './types';
import {COTREL_LOGO, COTREL_LOGO_RATIO} from './report-brand';
import type {jsPDF} from 'jspdf';
import type {Workbook, Worksheet} from 'exceljs';

type ReportPhoto = Photo & {data?: string; width?: number; height?: number};
type Detail = {checklist: Checklist; answers: Answer[]; photos: ReportPhoto[]};
export type ReportTable = {title: string; headers: string[]; rows: string[][]; period: string; details?: Detail[]};
const ink = '#343438', yellow = '#FFC400', light = '#F4F4F5';
const clean = (s: string) => String(s ?? '').replace(/[\u2010-\u2015]/g, '-').replace(/\u00a0/g, ' ');
const generated = () => new Date().toLocaleString('pt-BR', {timeZone: FROTA_TIMEZONE});

export function reportTable(b: Bundle, rows: Checklist[], period: string, detail = false): ReportTable {
  if (detail) {
    const details = rows.map(checklist => ({checklist,
      answers: b.checklist_respostas.filter(a => a.checklist_id === checklist.id).sort((a, z) => a.ordem - z.ordem),
      photos: b.checklist_fotos.filter(p => p.checklist_id === checklist.id).map(p => ({...p}))}));
    return {title: rows.length === 1 ? 'Checklist de inspeção' : 'Respostas dos checklists', period, details,
      headers: ['Data', 'Horário', 'Veículo', 'Motorista', 'Categoria', 'Pergunta', 'Resposta', 'Observação', 'Fotos'],
      rows: details.flatMap(({checklist: c, answers, photos}) => answers.map(a => [formatDate(dateKey(c.realizado_em)),
        formatTime(c.realizado_em), c.veiculo_nome, c.motorista_nome, a.categoria_nome, a.pergunta_texto,
        answerNames[a.resposta], a.observacao, String(photos.filter(p => p.pergunta_id === a.pergunta_id).length)]))};
  }
  return {title: 'Histórico de checklists', period,
    headers: ['Data', 'Horário', 'Veículo', 'Tipo', 'Motorista', 'Resultado'],
    rows: rows.map(c => [formatDate(dateKey(c.realizado_em)), formatTime(c.realizado_em), c.veiculo_nome,
      c.tipo, c.motorista_nome, c.tem_nc ? 'Com não conformidade' : 'Conforme'])};
}

export function ncReport(b: Bundle, ids: string[], period: string): ReportTable {
  return {title: 'Não conformidades', period, headers: ['Data', 'Veículo', 'Motorista', 'Pergunta', 'Status', 'Acompanhamento'],
    rows: b.nao_conformidades.filter(n => ids.includes(n.id)).flatMap(n => {
      const c = b.checklists.find(c => c.id === n.checklist_id), a = b.checklist_respostas.find(a => a.id === n.resposta_id);
      return c ? [[formatDate(dateKey(c.realizado_em)), c.veiculo_nome, c.motorista_nome, a?.pergunta_texto ?? '', statuses[n.status], n.nota]] : [];
    })};
}

// Uses the existing authenticated repository. Private/signed URLs never enter the exported files.
export async function prepareReportPhotos(t: ReportTable, resolve: (p: Photo) => Promise<string>): Promise<{report: ReportTable; unavailable: number}> {
  let unavailable = 0;
  const details: Detail[] = [];
  for (const detail of t.details ?? []) {
    const photos: ReportPhoto[] = [];
    for (const p of detail.photos) {
      let url = '';
      try {
        url = await resolve(p);
        if (!url) throw new Error('Foto indisponível');
        const response = await fetch(url, {signal: AbortSignal.timeout(20000)});
        if (!response.ok) throw new Error('Foto indisponível');
        const blob = await response.blob();
        const bitmap = await createImageBitmap(blob);
        try {
          const ratio = Math.min(1, 1100 / Math.max(bitmap.width, bitmap.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
          canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Não foi possível preparar a foto');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          photos.push({...p, data: canvas.toDataURL('image/jpeg', .82), width: canvas.width, height: canvas.height});
        } finally {bitmap.close();}
      } catch {unavailable++; photos.push({...p});}
      finally {if (url.startsWith('blob:')) URL.revokeObjectURL(url);}
    }
    details.push({...detail, photos});
  }
  return {report: t.details ? {...t, details} : t, unavailable};
}

function pdfHeader(doc: jsPDF, title: string, empresa: string, period: string) {
  const width = doc.internal.pageSize.getWidth();
  doc.addImage(COTREL_LOGO, 'PNG', 14, 9, 47, 47 / COTREL_LOGO_RATIO);
  doc.setFont('Cotrel', 'bold'); doc.setFontSize(10); doc.setTextColor(ink);
  doc.text('CHECKLIST DA FROTA', width - 14, 15, {align: 'right'});
  doc.setFont('Cotrel', 'normal'); doc.setFontSize(8);
  doc.text(clean(empresa).slice(0, 70), width - 14, 21, {align: 'right'});
  doc.setFillColor(yellow); doc.rect(14, 28, width - 28, 1.5, 'F');
  doc.setFont('Cotrel', 'bold'); doc.setFontSize(15); doc.text(clean(title), 14, 38);
  doc.setFont('Cotrel', 'normal'); doc.setFontSize(8); doc.setTextColor('#626268');
  doc.text(clean(period), 14, 44);
}

export async function pdfBytes(t: ReportTable, empresa: string) {
  const {jsPDF} = await import('jspdf');
  const {default: autoTable} = await import('jspdf-autotable');
  const detailed = !!t.details?.length;
  const doc = new jsPDF({orientation: detailed ? 'portrait' : 'landscape', compress: true});
  const {FONT_REGULAR, FONT_BOLD} = await import('./report-fonts');
  doc.addFileToVFS('Cotrel-Regular.ttf', FONT_REGULAR); doc.addFont('Cotrel-Regular.ttf', 'Cotrel', 'normal');
  doc.addFileToVFS('Cotrel-Bold.ttf', FONT_BOLD); doc.addFont('Cotrel-Bold.ttf', 'Cotrel', 'bold');
  doc.setFont('Cotrel', 'normal');
  doc.setProperties({title: t.title, subject: 'Checklist da Frota - Cotrel', author: 'COTREL Pré-Moldados', creator: 'Checklist da Frota'});
  const header = () => pdfHeader(doc, t.title, empresa, t.period);
  const base = {margin: {top: 51, right: 14, bottom: 18, left: 14},
    styles: {font: 'Cotrel', fontSize: 9, cellPadding: 3, overflow: 'linebreak' as const, textColor: ink},
    headStyles: {fillColor: ink, textColor: '#FFFFFF', fontStyle: 'bold' as const},
    alternateRowStyles: {fillColor: light}, rowPageBreak: 'avoid' as const, willDrawPage: header};
  const bottom = () => (doc as jsPDF & {lastAutoTable: {finalY: number}}).lastAutoTable.finalY;
  if (!detailed) {
    header();
    doc.setFontSize(9); doc.setTextColor(ink); doc.text(`${t.rows.length} registros`, 14, 51);
    autoTable(doc, {...base, startY: 56, head: [t.headers.map(clean)], body: t.rows.map(r => r.map(clean)),
      didParseCell: data => {
        if (data.section === 'body' && ['Resposta', 'Resultado', 'Status'].includes(t.headers[data.column.index])) {
          const value = String(data.cell.raw);
          if (/não conform|pendente/i.test(value)) {data.cell.styles.textColor = '#963D20'; data.cell.styles.fontStyle = 'bold';}
        }
      }});
  } else {
    for (let d = 0; d < t.details!.length; d++) {
      if (d) doc.addPage();
      const {checklist: c, answers, photos} = t.details![d];
      header();
      autoTable(doc, {...base, startY: 51, theme: 'plain', body: [
        ['VEÍCULO', clean(c.veiculo_nome)], ['MOTORISTA', clean(c.motorista_nome)],
        ['REALIZADO EM', `${formatDate(dateKey(c.realizado_em))} às ${formatTime(c.realizado_em)} - Brasília`],
        ['REGISTRO', c.id]], columnStyles: {0: {cellWidth: 31, fontStyle: 'bold', fontSize: 8}},
        styles: {...base.styles, cellPadding: 2, fontSize: 9}});
      let y = bottom() + 4;
      const counts = ['conforme', 'nao_conforme', 'nao_aplica'].map(v => answers.filter(a => a.resposta === v).length);
      autoTable(doc, {...base, startY: y, head: [['CONFORMES', 'NÃO CONFORMES', 'NÃO SE APLICA', 'TOTAL']],
        body: [[...counts, answers.length]], headStyles: {fillColor: yellow, textColor: ink, fontSize: 8},
        styles: {...base.styles, halign: 'center'}, theme: 'plain'});
      y = bottom() + 6;
      // Group the exported presentation; recorded question text/order remains untouched in the database.
      const categories = [...new Set(answers.map(a => a.categoria_nome))];
      for (const category of categories) {
        if (y > 246) {doc.addPage(); header(); y = 51;}
        const body = answers.filter(a => a.categoria_nome === category).map(a => [String(answers.indexOf(a) + 1),
          clean(a.pergunta_texto) + (a.observacao ? '\nObservação: ' + clean(a.observacao) : '') +
          (photos.some(p => p.pergunta_id === a.pergunta_id) ? '\nFotos: consulte o anexo fotográfico.' : ''), answerNames[a.resposta]]);
        autoTable(doc, {...base, startY: y,
          head: [[{content: clean(category), colSpan: 3, styles: {fillColor: yellow, textColor: ink}}], ['Nº', 'Pergunta / observação', 'Resposta']], body,
          columnStyles: {0: {cellWidth: 12, fontSize: 8, cellPadding: 2}, 1: {cellWidth: 135}, 2: {cellWidth: 35, fontSize: 8}},
          didParseCell: data => {if (data.section === 'body' && data.column.index === 2 && data.cell.raw === 'Não Conforme') {
            data.cell.styles.fillColor = '#FFF0E8'; data.cell.styles.textColor = '#963D20'; data.cell.styles.fontStyle = 'bold';
          }}});
        y = bottom() + 6;
      }
      if (photos.length) {
        doc.addPage(); header(); y = 53;
        const newPhotoPage = () => {doc.addPage(); header(); y = 53;};
        doc.setFont('Cotrel', 'bold'); doc.setTextColor(ink); doc.setFontSize(12); doc.text('Anexo fotográfico', 14, y); y += 7;
        for (const p of photos) {
          const a = answers.find(a => a.pergunta_id === p.pergunta_id);
          const caption = `Foto ${photos.indexOf(p) + 1} - Questão ${a ? answers.indexOf(a) + 1 : '-'}: ${a?.pergunta_texto ?? 'Foto do checklist'}`;
          doc.setFont('Cotrel', 'normal'); doc.setFontSize(9);
          const lines = doc.splitTextToSize(clean(caption), 178) as string[];
          const needed = lines.length * 4.2 + 68;
          if (y + needed > 277) newPhotoPage();
          doc.setTextColor(ink); doc.text(lines, 14, y); y += lines.length * 4.2 + 2;
          if (p.data) {
            const ratio = Math.min(178 / (p.width ?? 1), 56 / (p.height ?? 1));
            const w = (p.width ?? 1) * ratio, h = (p.height ?? 1) * ratio;
            doc.addImage(p.data, 'JPEG', 14, y, w, h); y += h + 10;
          } else {doc.setTextColor('#963D20'); doc.text('Foto não disponível nesta exportação.', 14, y + 5); y += 15;}
        }
      }
    }
  }
  const count = doc.getNumberOfPages(), stamp = generated();
  for (let page = 1; page <= count; page++) {
    doc.setPage(page); const w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
    doc.setDrawColor('#D7D7DA'); doc.line(14, h - 14, w - 14, h - 14);
    doc.setFont('Cotrel', 'normal'); doc.setFontSize(7); doc.setTextColor('#626268');
    doc.text(`COTREL | Gerado em ${stamp} - Brasília`, 14, h - 9);
    doc.text(`Página ${page} de ${count}`, w - 14, h - 9, {align: 'right'});
  }
  return doc.output('arraybuffer');
}

const widths: Record<string, number> = {'Data': 13, 'Horário': 11, 'Veículo': 35, 'Motorista': 27, 'Categoria': 28,
  'Pergunta': 58, 'Resposta': 20, 'Observação': 52, 'Fotos': 10, 'Tipo': 17, 'Resultado': 25, 'Status': 22,
  'Acompanhamento': 52, 'TAG': 16, 'Registro': 39, 'Total': 12, 'Conformes': 14, 'Não conformes': 18, 'Não se aplica': 18};
const excelColor = (hex: string) => 'FF' + hex.replace('#', '');
function workbookSheet(workbook: Workbook, name: string, title: string, period: string, empresa: string, headers: string[], rows: string[][]): Worksheet {
  const sheet = workbook.addWorksheet(name, {views: [{state: 'frozen', ySplit: 7, showGridLines: false}],
    pageSetup: {paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: {left: .3, right: .3, top: .4, bottom: .4, header: .15, footer: .15}},
    headerFooter: {oddFooter: 'COTREL - Checklist da Frota&C&P de &N&RHorário de Brasília'}});
  const n = Math.max(4, headers.length);
  sheet.columns = Array.from({length: n}, (_, i) => ({width: widths[headers[i]] ?? 24}));
  sheet.mergeCells(1, 1, 3, 2); sheet.getRow(1).height = 22; sheet.getRow(2).height = 22; sheet.getRow(3).height = 18;
  const logo = workbook.addImage({base64: COTREL_LOGO, extension: 'png'});
  sheet.addImage(logo, {tl: {col: .15, row: .18}, ext: {width: 175, height: 175 / COTREL_LOGO_RATIO}});
  sheet.mergeCells(1, 3, 2, n); sheet.getCell(1, 3).value = title;
  sheet.getCell(1, 3).font = {name: 'Calibri', size: 18, bold: true, color: {argb: excelColor(ink)}};
  sheet.mergeCells(3, 3, 3, n); sheet.getCell(3, 3).value = empresa;
  sheet.mergeCells(4, 1, 4, n); sheet.getCell(4, 1).value = period;
  sheet.getRow(4).height = 23; sheet.getCell(4, 1).fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: excelColor(yellow)}};
  sheet.getCell(4, 1).font = {bold: true, color: {argb: excelColor(ink)}};
  sheet.mergeCells(5, 1, 5, n); sheet.getCell(5, 1).value = `Gerado em ${generated()} - Horário de Brasília`;
  sheet.getCell(5, 1).font = {size: 10, color: {argb: 'FF626268'}};
  sheet.getRow(6).height = 9;
  sheet.getRow(7).values = headers; sheet.getRow(7).height = 28;
  sheet.getRow(7).eachCell(c => {c.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: excelColor(ink)}};
    c.font = {name: 'Calibri', size: 11, bold: true, color: {argb: 'FFFFFFFF'}}; c.alignment = {vertical: 'middle', wrapText: true};});
  for (const values of rows) {
    const row = sheet.addRow(values.map(v => v === '' ? null : v));
    let lines = 1;
    values.forEach((v, i) => {
      const c = row.getCell(i + 1), header = headers[i];
      // Dates and counts remain sortable numeric values; names and observations stay literal text.
      if (header === 'Data' && /^\d{2}\/\d{2}\/\d{4}$/.test(v)) {
        const [day, month, year] = v.split('/').map(Number);
        c.value = new Date(Date.UTC(year, month - 1, day)); c.numFmt = 'dd/mm/yyyy';
      } else if (['Fotos', 'Total', 'Conformes', 'Não conformes', 'Não se aplica'].includes(header) && /^\d+$/.test(v)) {
        c.value = Number(v); c.numFmt = '0';
      }
      lines = Math.max(lines, v.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / ((widths[header] ?? 24) * .8))), 0));
      c.font = {name: 'Calibri', size: 11, color: {argb: excelColor(ink)}};
      c.alignment = {vertical: 'top', wrapText: true};
      c.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: row.number % 2 ? 'FFF4F4F5' : 'FFFFFFFF'}};
      c.border = {bottom: {style: 'hair', color: {argb: 'FFE2E2E4'}}};
      if (['Resposta', 'Resultado', 'Status'].includes(header) && /não conform|pendente/i.test(v)) {
        c.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFFFF0E8'}};
        c.font = {name: 'Calibri', size: 11, bold: true, color: {argb: 'FF963D20'}};
      }
    });
    row.height = Math.min(409, Math.max(30, lines * 15 + 10));
  }
  sheet.autoFilter = {from: {row: 7, column: 1}, to: {row: Math.max(7, sheet.rowCount), column: headers.length}};
  sheet.pageSetup.printTitlesRow = '1:7';
  sheet.pageSetup.printArea = `A1:${sheet.getColumn(n).letter}${sheet.rowCount}`;
  return sheet;
}

export async function excelBytes(t: ReportTable, empresa: string) {
  const {default: ExcelJS} = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'COTREL Pré-Moldados'; workbook.title = t.title; workbook.subject = 'Checklist da Frota';
  if (t.details?.length) {
    workbookSheet(workbook, 'Checklists', 'Resumo dos checklists', t.period, empresa,
      ['Data', 'Horário', 'Veículo', 'Motorista', 'Total', 'Conformes', 'Não conformes', 'Não se aplica', 'Fotos', 'Registro'],
      t.details.map(({checklist: c, answers, photos}) => [formatDate(dateKey(c.realizado_em)), formatTime(c.realizado_em), c.veiculo_nome,
        c.motorista_nome, String(answers.length), ...(['conforme', 'nao_conforme', 'nao_aplica'].map(v => String(answers.filter(a => a.resposta === v).length))), String(photos.length), c.id]));
  }
  workbookSheet(workbook, t.details ? 'Respostas' : 'Relatório', t.title, t.period, empresa, t.headers, t.rows);
  if (t.details?.some(d => d.photos.length)) {
    const sheet = workbookSheet(workbook, 'Fotos', 'Registro fotográfico', t.period, empresa,
      ['Data', 'Veículo', 'Pergunta', 'Resposta', 'Observação', 'Foto'], []);
    sheet.getColumn(6).width = 45;
    for (const {checklist: c, answers, photos} of t.details) {
      for (const p of photos) {
        const a = answers.find(a => a.pergunta_id === p.pergunta_id);
        const row = sheet.addRow([new Date(dateKey(c.realizado_em) + 'T00:00:00Z'), c.veiculo_nome, a?.pergunta_texto ?? '', a ? answerNames[a.resposta] : '', a?.observacao ? 'Consulte a observação completa na aba Respostas.' : null, p.data ? null : 'Foto não disponível nesta exportação.']);
        row.height = 125; row.alignment = {wrapText: true, vertical: 'top'}; row.font = {name: 'Calibri', size: 11}; row.getCell(1).numFmt = 'dd/mm/yyyy';
        if (p.data) {
          const id = workbook.addImage({base64: p.data, extension: 'jpeg'}), scale = Math.min(295 / (p.width ?? 1), 145 / (p.height ?? 1));
          sheet.addImage(id, {tl: {col: 5.05, row: row.number - .95}, ext: {width: (p.width ?? 1) * scale, height: (p.height ?? 1) * scale}, editAs: 'oneCell'});
        }
      }
    }
    sheet.autoFilter = undefined; // Embedded images stay aligned with their question instead of sorting independently.
    sheet.pageSetup.printArea = `A1:F${sheet.rowCount}`;
  }
  return workbook.xlsx.writeBuffer();
}

export function reportFilename(t: ReportTable, kind: 'pdf' | 'xlsx') {
  const title = t.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const record = t.details?.length === 1 ? '-' + t.details[0].checklist.id.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 12) : '';
  return `cotrel-${title}${record}-${dateKey()}.${kind}`;
}

export function download(bytes: ArrayBuffer | Uint8Array | Blob, name: string, type: string) {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart], {type});
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; a.hidden = true; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
