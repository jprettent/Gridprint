import * as pdfjsLib from "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs";
import {
  PDFDocument,
  pushGraphicsState,
  popGraphicsState,
  rectangle,
  clip,
  endPath,
} from "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm";

pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.mjs";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const MM_PER_INCH = 25.4;
const PT_PER_MM = 72 / MM_PER_INCH;
const PREVIEW_PDF_SCALE = 1.35;

const dimensionFields = {
  paperWidth: "paper-width",
  paperHeight: "paper-height",
  itemWidth: "item-width",
  itemHeight: "item-height",
  gapX: "gap-x",
  gapY: "gap-y",
  marginTop: "margin-top",
  marginRight: "margin-right",
  marginBottom: "margin-bottom",
  marginLeft: "margin-left",
  cutMarkLength: "cut-mark-length",
  cutMarkOffset: "cut-mark-offset",
  cutMarkWidth: "cut-mark-width",
};

const state = {
  unit: "mm",
  paperWidth: 210,
  paperHeight: 297,
  columns: 2,
  rows: 2,
  itemWidth: 95,
  itemHeight: 135,
  gapX: 5,
  gapY: 5,
  marginTop: 10,
  marginRight: 10,
  marginBottom: 10,
  marginLeft: 10,
  fillMode: "repeat",
  fitMode: "contain",
  centerGrid: true,
  showGrid: true,
  showSafeArea: true,
  cutMarks: true,
  cutMarkMode: "outer",
  cutMarkLength: 2.5,
  cutMarkOffset: .7,
  cutMarkWidth: .3,
  duplex: false,
  backRotate: false,
  dpi: 300,
};

let assets = [];
let activeAssetId = null;
let assetSequence = 0;

function numberValue(id, fallback) {
  const number = Number($("#" + id).value);
  return Number.isFinite(number) ? number : fallback;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function unitToMm(value, unit = state.unit) {
  if (unit === "cm") return value * 10;
  if (unit === "px") return (value * MM_PER_INCH) / 300;
  return value;
}

function mmToUnit(value, unit = state.unit) {
  if (unit === "cm") return value / 10;
  if (unit === "px") return (value * 300) / MM_PER_INCH;
  return value;
}

function formatUnitValue(mmValue) {
  const value = mmToUnit(mmValue);
  if (state.unit === "px") return String(Math.round(value));
  return String(Math.round(value * 100) / 100);
}

function mmToPt(value) {
  return value * PT_PER_MM;
}

function pxForMm(mm, dpi) {
  return Math.max(1, Math.round((mm / MM_PER_INCH) * dpi));
}

function fileKind(file) {
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) return "pdf";
  return "image";
}

function activeAsset() {
  return assets.find((asset) => asset.id === activeAssetId) || assets[0] || null;
}

function sideAssetForCell(cellIndex, isBack = false) {
  let asset = null;
  if (state.fillMode === "sequence") asset = assets[cellIndex % assets.length];
  else asset = activeAsset();
  if (!asset) return null;
  if (isBack && asset.kind === "pdf" && asset.pages > 1) {
    return { ...asset, page: asset.page === asset.pages ? 1 : asset.page + 1 };
  }
  return asset;
}

function syncStateFromInputs() {
  for (const [key, id] of Object.entries(dimensionFields)) {
    const minimum = key === "cutMarkWidth" ? .05 : (key.startsWith("margin") || key.startsWith("gap") || key === "cutMarkOffset" ? 0 : .1);
    state[key] = Math.max(minimum, unitToMm(numberValue(id, state[key])));
  }
  state.columns = clamp(Math.round(numberValue("columns", state.columns)), 1, 100);
  state.rows = clamp(Math.round(numberValue("rows", state.rows)), 1, 100);
  state.fillMode = $("#fill-mode").value;
  state.fitMode = $("#fit-mode").value;
  state.centerGrid = $("#center-grid").checked;
  state.showGrid = $("#show-grid").checked;
  state.showSafeArea = $("#show-safe-area").checked;
  state.cutMarks = $("#cut-marks").checked;
  state.cutMarkMode = $("#cut-mark-mode").value;
  state.duplex = $("#duplex").checked;
  state.backRotate = $("#back-rotate").checked;
  state.dpi = Number($("#dpi").value);
}

function refreshDimensionInputs() {
  for (const [key, id] of Object.entries(dimensionFields)) {
    $("#" + id).value = formatUnitValue(state[key]);
  }
  $$(".unit-label").forEach((label) => { label.textContent = state.unit === "px" ? "px" : state.unit; });
}

function getLayout() {
  const gridWidth = state.columns * state.itemWidth + (state.columns - 1) * state.gapX;
  const gridHeight = state.rows * state.itemHeight + (state.rows - 1) * state.gapY;
  const usableWidth = state.paperWidth - state.marginLeft - state.marginRight;
  const usableHeight = state.paperHeight - state.marginTop - state.marginBottom;
  const left = state.marginLeft + (state.centerGrid ? (usableWidth - gridWidth) / 2 : 0);
  const top = state.marginTop + (state.centerGrid ? (usableHeight - gridHeight) / 2 : 0);
  return {
    gridWidth,
    gridHeight,
    usableWidth,
    usableHeight,
    left,
    top,
    fits: gridWidth <= usableWidth + .001 && gridHeight <= usableHeight + .001,
  };
}

function paperCaption() {
  return `${Math.round(state.paperWidth * 10) / 10} × ${Math.round(state.paperHeight * 10) / 10} mm`;
}

function setStatus(message, type = "") {
  const status = $("#export-status");
  status.textContent = message;
  status.className = `export-status ${type}`;
}

function updateDuplexUI() {
  $("#duplex-options").classList.toggle("hidden", !$("#duplex").checked);
  $("#page-count").textContent = $("#duplex").checked ? "2 Seiten · deckungsgleich zentriert" : "1 Seite";
}

function updateCutMarksUI() {
  $("#cut-mark-options").classList.toggle("hidden", !$("#cut-marks").checked);
}

function updatePreview() {
  syncStateFromInputs();
  updateDuplexUI();
  updateCutMarksUI();
  const layout = getLayout();
  const sheet = $("#sheet");
  const safeArea = $("#safe-area");
  const gridLayer = $("#grid-layer");
  const cells = state.columns * state.rows;

  sheet.style.aspectRatio = `${state.paperWidth} / ${state.paperHeight}`;
  sheet.classList.toggle("hide-grid", !state.showGrid);
  sheet.classList.toggle("hide-safe-area", !state.showSafeArea);
  safeArea.style.left = `${(state.marginLeft / state.paperWidth) * 100}%`;
  safeArea.style.top = `${(state.marginTop / state.paperHeight) * 100}%`;
  safeArea.style.width = `${(layout.usableWidth / state.paperWidth) * 100}%`;
  safeArea.style.height = `${(layout.usableHeight / state.paperHeight) * 100}%`;
  gridLayer.replaceChildren();

  for (let row = 0; row < state.rows; row += 1) {
    for (let column = 0; column < state.columns; column += 1) {
      const cellIndex = row * state.columns + column;
      const asset = sideAssetForCell(cellIndex);
      const item = document.createElement("div");
      item.className = "preview-item";
      item.style.left = `${((layout.left + column * (state.itemWidth + state.gapX)) / state.paperWidth) * 100}%`;
      item.style.top = `${((layout.top + row * (state.itemHeight + state.gapY)) / state.paperHeight) * 100}%`;
      item.style.width = `${(state.itemWidth / state.paperWidth) * 100}%`;
      item.style.height = `${(state.itemHeight / state.paperHeight) * 100}%`;
      item.style.setProperty("--fit", state.fitMode);
      if (asset?.previewUrl || asset?.url) {
        const image = new Image();
        image.src = asset.previewUrl || asset.url;
        image.alt = "";
        item.append(image);
      }
      if (assets.length > 1 && state.fillMode === "sequence") {
        const label = document.createElement("span");
        label.className = "cell-label";
        label.textContent = String((cellIndex % assets.length) + 1);
        item.append(label);
      }
      gridLayer.append(item);
    }
  }

  $("#empty-sheet").classList.toggle("hidden", assets.length > 0);
  $("#sheet-caption").textContent = paperCaption();
  const fit = $("#fit-status");
  fit.textContent = `${cells} ${cells === 1 ? "Objekt" : "Objekte"} · ${layout.fits ? "passend" : "zu groß"}`;
  fit.classList.toggle("warning", !layout.fits);
}

function updatePaperPresetFromDimensions() {
  $("#paper-preset").value = "custom";
}

function applyPaperPreset() {
  const value = $("#paper-preset").value;
  if (value !== "custom") {
    const [width, height] = value.split(",").map(Number);
    state.paperWidth = width;
    state.paperHeight = height;
    $("#orientation").value = width > height ? "landscape" : "portrait";
    refreshDimensionInputs();
  }
  updatePreview();
}

function rotatePaper() {
  syncStateFromInputs();
  const desiredLandscape = $("#orientation").value === "landscape";
  const isLandscape = state.paperWidth > state.paperHeight;
  if (desiredLandscape !== isLandscape) {
    [state.paperWidth, state.paperHeight] = [state.paperHeight, state.paperWidth];
    refreshDimensionInputs();
  }
  updatePaperPresetFromDimensions();
  updatePreview();
}

function autoFit() {
  syncStateFromInputs();
  const usableWidth = state.paperWidth - state.marginLeft - state.marginRight;
  const usableHeight = state.paperHeight - state.marginTop - state.marginBottom;
  state.columns = clamp(Math.floor((usableWidth + state.gapX) / (state.itemWidth + state.gapX)), 1, 100);
  state.rows = clamp(Math.floor((usableHeight + state.gapY) / (state.itemHeight + state.gapY)), 1, 100);
  $("#columns").value = state.columns;
  $("#rows").value = state.rows;
  updatePreview();
}

function renderAssetList() {
  const list = $("#asset-list");
  const template = $("#asset-template");
  list.replaceChildren();
  for (const asset of assets) {
    const fragment = template.content.cloneNode(true);
    const item = fragment.querySelector(".asset-item");
    const select = fragment.querySelector(".asset-select");
    const thumb = fragment.querySelector(".asset-thumb");
    const meta = fragment.querySelector(".asset-meta");
    const remove = fragment.querySelector(".asset-remove");
    item.classList.toggle("active", asset.id === activeAssetId);
    select.dataset.assetId = asset.id;
    remove.dataset.assetId = asset.id;
    meta.querySelector("strong").textContent = asset.name;
    meta.querySelector("small").textContent = asset.kind === "pdf" ? `PDF · ${asset.pages} ${asset.pages === 1 ? "Seite" : "Seiten"}` : asset.mime.replace("image/", "").toUpperCase();
    if (asset.previewUrl || asset.url) {
      const preview = new Image();
      preview.src = asset.previewUrl || asset.url;
      preview.alt = "";
      thumb.append(preview);
    } else {
      thumb.textContent = asset.kind === "pdf" ? "PDF" : "…";
    }
    if (asset.kind === "pdf") {
      const pageControl = fragment.querySelector(".pdf-page");
      const pageInput = pageControl.querySelector("input");
      pageControl.classList.remove("hidden");
      pageInput.max = asset.pages;
      pageInput.value = asset.page;
      pageInput.dataset.assetId = asset.id;
    }
    list.append(fragment);
  }
}

async function makePdfPreview(asset) {
  const page = await asset.pdf.getPage(asset.page);
  const viewport = page.getViewport({ scale: PREVIEW_PDF_SCALE });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvasContext: canvas.getContext("2d", { alpha: false }), viewport }).promise;
  asset.previewUrl = canvas.toDataURL("image/png");
}

async function addFiles(fileList) {
  const files = [...fileList].filter((file) => fileKind(file) === "pdf" || file.type.startsWith("image/"));
  if (!files.length) {
    setStatus("Bitte wähle Bilder oder PDF-Dateien aus.", "error");
    return;
  }
  setStatus(`${files.length} ${files.length === 1 ? "Datei wird" : "Dateien werden"} geladen …`);
  for (const file of files) {
    const kind = fileKind(file);
    const asset = {
      id: `asset-${++assetSequence}`,
      name: file.name,
      kind,
      mime: file.type || (kind === "pdf" ? "application/pdf" : "image/*"),
      page: 1,
      pages: 1,
      url: kind === "image" ? URL.createObjectURL(file) : null,
      previewUrl: null,
      sourceBytes: null,
      pdf: null,
    };
    try {
      if (kind === "pdf") {
        const buffer = await file.arrayBuffer();
        asset.sourceBytes = new Uint8Array(buffer);
        asset.pdf = await pdfjsLib.getDocument({ data: asset.sourceBytes.slice() }).promise;
        asset.pages = asset.pdf.numPages;
        await makePdfPreview(asset);
      } else {
        asset.sourceBytes = new Uint8Array(await file.arrayBuffer());
      }
      assets.push(asset);
      activeAssetId ||= asset.id;
    } catch (error) {
      console.error(error);
      setStatus(`„${file.name}“ konnte nicht gelesen werden.`, "error");
    }
  }
  renderAssetList();
  updatePreview();
  if (assets.length) setStatus(`${assets.length} ${assets.length === 1 ? "Motiv bereit" : "Motive bereit"}.`);
}

async function changePdfPage(assetId, nextPage) {
  const asset = assets.find((candidate) => candidate.id === assetId);
  if (!asset || asset.kind !== "pdf") return;
  asset.page = clamp(Math.round(nextPage), 1, asset.pages);
  setStatus("PDF-Vorschau wird aktualisiert …");
  try {
    await makePdfPreview(asset);
    renderAssetList();
    updatePreview();
    setStatus("PDF-Seite aktualisiert.");
  } catch (error) {
    console.error(error);
    setStatus("Die gewählte PDF-Seite konnte nicht gerendert werden.", "error");
  }
}

function removeAsset(assetId) {
  const index = assets.findIndex((asset) => asset.id === assetId);
  if (index < 0) return;
  const [asset] = assets.splice(index, 1);
  if (asset.url) URL.revokeObjectURL(asset.url);
  if (activeAssetId === assetId) activeAssetId = assets[0]?.id || null;
  renderAssetList();
  updatePreview();
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

function fitRect(sourceWidth, sourceHeight, targetX, targetY, targetWidth, targetHeight, fit = state.fitMode) {
  const factor = fit === "cover"
    ? Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight)
    : Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const width = sourceWidth * factor;
  const height = sourceHeight * factor;
  return { x: targetX + (targetWidth - width) / 2, y: targetY + (targetHeight - height) / 2, width, height };
}

async function imagePngBytes(asset) {
  const image = await loadImage(asset.url);
  const maxSide = 4200;
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round((image.naturalWidth || image.width) * scale));
  canvas.height = Math.max(1, Math.round((image.naturalHeight || image.height) * scale));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

async function embedAsset(pdf, asset, cache) {
  const key = `${asset.id}:${asset.page}`;
  if (cache.has(key)) return cache.get(key);
  let embedded;
  if (asset.kind === "pdf") {
    [embedded] = await pdf.embedPdf(asset.sourceBytes, [asset.page - 1]);
    embedded = { object: embedded, width: embedded.width, height: embedded.height, draw: "page" };
  } else if (/jpe?g/i.test(asset.mime)) {
    const image = await pdf.embedJpg(asset.sourceBytes);
    embedded = { object: image, width: image.width, height: image.height, draw: "image" };
  } else if (/png/i.test(asset.mime)) {
    const image = await pdf.embedPng(asset.sourceBytes);
    embedded = { object: image, width: image.width, height: image.height, draw: "image" };
  } else {
    const image = await pdf.embedPng(await imagePngBytes(asset));
    embedded = { object: image, width: image.width, height: image.height, draw: "image" };
  }
  cache.set(key, embedded);
  return embedded;
}

function cutMarkBoxes(cells) {
  if (state.cutMarkMode === "each") return cells;
  const left = Math.min(...cells.map((cell) => cell.x));
  const top = Math.min(...cells.map((cell) => cell.top));
  const right = Math.max(...cells.map((cell) => cell.x + cell.width));
  const bottom = Math.max(...cells.map((cell) => cell.top + cell.height));
  return [{ x: left, top, width: right - left, height: bottom - top }];
}

function drawCutMarksPdf(page, cells, paperHeight) {
  const mark = mmToPt(state.cutMarkLength);
  const gap = mmToPt(state.cutMarkOffset);
  const width = mmToPt(state.cutMarkWidth);
  for (const cell of cutMarkBoxes(cells)) {
    const x = mmToPt(cell.x);
    const y = mmToPt(paperHeight - cell.top - cell.height);
    const w = mmToPt(cell.width);
    const h = mmToPt(cell.height);
    const marks = [
      [[x - gap - mark, y + h], [x - gap, y + h]], [[x, y + h + gap], [x, y + h + gap + mark]],
      [[x + w + gap, y + h], [x + w + gap + mark, y + h]], [[x + w, y + h + gap], [x + w, y + h + gap + mark]],
      [[x - gap - mark, y], [x - gap, y]], [[x, y - gap - mark], [x, y - gap]],
      [[x + w + gap, y], [x + w + gap + mark, y]], [[x + w, y - gap - mark], [x + w, y - gap]],
    ];
    for (const [[x1, y1], [x2, y2]] of marks) page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: width });
  }
}

function layoutCells(back = false) {
  const layout = getLayout();
  const cells = [];
  for (let row = 0; row < state.rows; row += 1) {
    for (let column = 0; column < state.columns; column += 1) {
      const x = layout.left + column * (state.itemWidth + state.gapX);
      const top = layout.top + row * (state.itemHeight + state.gapY);
      const cell = { x, top, width: state.itemWidth, height: state.itemHeight, index: row * state.columns + column };
      if (back && state.backRotate) {
        cell.x = state.paperWidth - x - state.itemWidth;
        cell.top = state.paperHeight - top - state.itemHeight;
      }
      cells.push(cell);
    }
  }
  return cells;
}

async function drawPdfSide(pdf, page, isBack) {
  const cache = new Map();
  const cells = layoutCells(isBack);
  for (const cell of cells) {
    const asset = sideAssetForCell(cell.index, isBack);
    if (!asset) continue;
    const embedded = await embedAsset(pdf, asset, cache);
    const x = mmToPt(cell.x);
    const y = mmToPt(state.paperHeight - cell.top - cell.height);
    const width = mmToPt(cell.width);
    const height = mmToPt(cell.height);
    const box = fitRect(embedded.width, embedded.height, x, y, width, height);
    if (state.fitMode === "cover") page.pushOperators(pushGraphicsState(), rectangle(x, y, width, height), clip(), endPath());
    if (embedded.draw === "page") page.drawPage(embedded.object, box);
    else page.drawImage(embedded.object, box);
    if (state.fitMode === "cover") page.pushOperators(popGraphicsState());
  }
  if (state.cutMarks) drawCutMarksPdf(page, cells, state.paperHeight);
}

function downloadBlob(blob, name) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}

async function exportPdf() {
  const pdf = await PDFDocument.create();
  const size = [mmToPt(state.paperWidth), mmToPt(state.paperHeight)];
  const front = pdf.addPage(size);
  await drawPdfSide(pdf, front, false);
  if (state.duplex) {
    const back = pdf.addPage(size);
    await drawPdfSide(pdf, back, true);
  }
  const bytes = await pdf.save();
  downloadBlob(new Blob([bytes], { type: "application/pdf" }), `druckbogen_${dateStamp()}.pdf`);
}

async function pdfAssetCanvas(asset, minimumWidth, minimumHeight) {
  const page = await asset.pdf.getPage(asset.page);
  const initial = page.getViewport({ scale: 1 });
  const scale = Math.max(minimumWidth / initial.width, minimumHeight / initial.height, 1);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvasContext: canvas.getContext("2d", { alpha: false }), viewport }).promise;
  return canvas;
}

function drawCanvasMarks(context, cells, dpi) {
  const factor = dpi / MM_PER_INCH;
  const mark = state.cutMarkLength * factor;
  const gap = state.cutMarkOffset * factor;
  context.strokeStyle = "#111";
  // Canvas accepts fractional pixel widths. Do not force a full pixel here:
  // at 300 DPI that would turn a requested 0.05 mm line into ~0.085 mm.
  context.lineWidth = Math.max(.01, state.cutMarkWidth * factor);
  for (const cell of cutMarkBoxes(cells)) {
    const x = cell.x * factor;
    const y = cell.top * factor;
    const width = cell.width * factor;
    const height = cell.height * factor;
    const marks = [
      [x - gap - mark, y, x - gap, y], [x, y - gap - mark, x, y - gap],
      [x + width + gap, y, x + width + gap + mark, y], [x + width, y - gap - mark, x + width, y - gap],
      [x - gap - mark, y + height, x - gap, y + height], [x, y + height + gap, x, y + height + gap + mark],
      [x + width + gap, y + height, x + width + gap + mark, y + height], [x + width, y + height + gap, x + width, y + height + gap + mark],
    ];
    for (const markLine of marks) { context.beginPath(); context.moveTo(markLine[0], markLine[1]); context.lineTo(markLine[2], markLine[3]); context.stroke(); }
  }
}

async function drawCanvasSide(isBack) {
  const width = pxForMm(state.paperWidth, state.dpi);
  const height = pxForMm(state.paperHeight, state.dpi);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false });
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  const factor = state.dpi / MM_PER_INCH;
  const cells = layoutCells(isBack);
  for (const cell of cells) {
    const asset = sideAssetForCell(cell.index, isBack);
    if (!asset) continue;
    const target = { x: cell.x * factor, y: cell.top * factor, width: cell.width * factor, height: cell.height * factor };
    const source = asset.kind === "pdf"
      ? await pdfAssetCanvas(asset, target.width, target.height)
      : await loadImage(asset.url);
    const sourceWidth = source.width || source.naturalWidth;
    const sourceHeight = source.height || source.naturalHeight;
    const box = fitRect(sourceWidth, sourceHeight, target.x, target.y, target.width, target.height);
    context.save();
    if (state.fitMode === "cover") { context.beginPath(); context.rect(target.x, target.y, target.width, target.height); context.clip(); }
    context.drawImage(source, box.x, box.y, box.width, box.height);
    context.restore();
  }
  if (state.cutMarks) drawCanvasMarks(context, cells, state.dpi);
  return canvas;
}

async function exportImage(format) {
  const sides = state.duplex ? [false, true] : [false];
  for (const isBack of sides) {
    const canvas = await drawCanvasSide(isBack);
    const type = format === "jpg" ? "image/jpeg" : "image/png";
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, .94));
    const suffix = state.duplex ? (isBack ? "_rueckseite" : "_vorderseite") : "";
    downloadBlob(blob, `druckbogen_${dateStamp()}${suffix}.${format}`);
  }
}

async function exportLayout() {
  syncStateFromInputs();
  if (!assets.length) {
    setStatus("Füge zuerst mindestens ein Bild oder eine PDF-Datei hinzu.", "error");
    return;
  }
  const layout = getLayout();
  if (!layout.fits) {
    setStatus("Das Raster überschreitet den Druckbereich. Export trotzdem möglich – bitte Maße prüfen.", "error");
  }
  const button = $("#export-button");
  button.disabled = true;
  const format = $("#export-format").value;
  setStatus(format === "pdf" ? "PDF wird erzeugt …" : "Druckdatei wird gerendert …");
  try {
    if (format === "pdf") await exportPdf();
    else await exportImage(format);
    const duplexText = state.duplex ? " Vorder- und Rückseite wurden exakt gleich positioniert." : "";
    setStatus(`Fertig exportiert.${duplexText}`, "success");
  } catch (error) {
    console.error(error);
    setStatus("Export fehlgeschlagen. Prüfe die Datei oder versuche eine geringere DPI-Zahl.", "error");
  } finally {
    button.disabled = false;
  }
}

function bindEvents() {
  $("#file-input").addEventListener("change", (event) => addFiles(event.target.files));
  const dropzone = $("#dropzone");
  ["dragenter", "dragover"].forEach((eventName) => dropzone.addEventListener(eventName, (event) => { event.preventDefault(); dropzone.classList.add("drag-over"); }));
  ["dragleave", "drop"].forEach((eventName) => dropzone.addEventListener(eventName, (event) => { event.preventDefault(); dropzone.classList.remove("drag-over"); }));
  dropzone.addEventListener("drop", (event) => addFiles(event.dataTransfer.files));

  $("#asset-list").addEventListener("click", (event) => {
    const select = event.target.closest(".asset-select");
    const remove = event.target.closest(".asset-remove");
    if (select) { activeAssetId = select.dataset.assetId; renderAssetList(); updatePreview(); }
    if (remove) removeAsset(remove.dataset.assetId);
  });
  $("#asset-list").addEventListener("change", (event) => {
    if (event.target.matches(".pdf-page input")) changePdfPage(event.target.dataset.assetId, Number(event.target.value));
  });

  $("#paper-preset").addEventListener("change", applyPaperPreset);
  $("#orientation").addEventListener("change", rotatePaper);
  $("#unit").addEventListener("change", () => {
    syncStateFromInputs();
    state.unit = $("#unit").value;
    refreshDimensionInputs();
    updatePreview();
  });
  $$(".dimension-input").forEach((input) => input.addEventListener("input", () => {
    if (["paper-width", "paper-height"].includes(input.id)) updatePaperPresetFromDimensions();
    updatePreview();
  }));
  ["columns", "rows", "fill-mode", "fit-mode", "center-grid", "show-grid", "show-safe-area", "cut-marks", "cut-mark-mode", "duplex", "back-rotate", "dpi", "duplex-flip"].forEach((id) => {
    $("#" + id).addEventListener("input", updatePreview);
    $("#" + id).addEventListener("change", updatePreview);
  });
  $("#auto-fit").addEventListener("click", autoFit);
  $("#export-button").addEventListener("click", exportLayout);
}

bindEvents();
refreshDimensionInputs();
updatePreview();
