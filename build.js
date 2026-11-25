const fs = require('fs');
const path = require('path');

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatPrice(num) {
  return Number(num).toLocaleString('en-US');
}

function buildHtml(baseDir = __dirname) {
  const dataPath = path.join(baseDir, 'data.json');
  const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

  const sarSvgPath = path.join(baseDir, 'assets', 'sar_symbol.svg');
  let sarSvg = fs.readFileSync(sarSvgPath, 'utf8');
  sarSvg = sarSvg
    .replace(/<\?xml[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<title>[\s\S]*?<\/title>/g, '')
    .replace(/width="[^"]*"/, 'width="0.95em"')
    .replace(/height="[^"]*"/, 'height="1.06em"')
    .replace('<svg ', '<svg class="sar-icon" aria-hidden="true" ');

  const colKeys = Object.keys(data.columns)
    .map((k) => Number(k))
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => a - b);
  const colCount = colKeys.length;
  const rows = data.rows || ['D', 'C', 'B', 'A'];
  const labels = {
    price: 'السعر',
    area: 'المساحة',
    rooms: 'عدد الغرف',
    areaUnit: 'م²',
    sold: 'مباع',
    reserved: 'محجوز',
    available: 'متاح',
    floorHeader: 'الدور',
    ...(data.labels || {}),
  };

  // Adaptive sizing for variable column counts (e.g. 7 vs 8+ columns)
  const isDense = colCount >= 8;
  const unitFontSize = isDense ? '22px' : '24px';
  const priceFontSize = isDense ? '15.5px' : '18px';
  const specFontSize = isDense ? '16.5px' : '18.5px';
  const sectionFontSize = isDense ? '16.5px' : '18.5px';

  // Section header pills: span across their assigned columns
  // In RTL CSS Grid: column 1 is the right-hand row-label rail, unit cols start at line 2
  const sectionsHtml = (data.sections || [])
    .map((sec) => {
      const cols = sec.columns || [];
      const minCol = Math.min(...cols);
      const maxCol = Math.max(...cols);
      const startLine = minCol + 1;
      const span = maxCol - minCol + 1;
      const statusClass = sec.status ? `section-pill--${sec.status}` : '';
      const narrowClass = span === 1 ? 'section-pill--narrow' : '';
      return `<div class="section-pill ${statusClass} ${narrowClass}" style="grid-column: ${startLine} / span ${span};">
        <span>${escapeHtml(sec.name)}</span>
      </div>`;
    })
    .join('\n          ');

  // Unit grid rows (top to bottom: D, C, B, A)
  const unitRowsHtml = rows
    .map((rowLetter) => {
      const cells = colKeys
        .map((colNum) => {
          const code = `${rowLetter}${colNum}`;
          const status = (data.units && data.units[code]) || 'available';
          const statusLabel =
            status === 'sold'
              ? labels.sold
              : status === 'reserved'
              ? labels.reserved
              : labels.available;
          return `<div class="unit-cell unit-cell--${escapeHtml(status)}" data-unit="${escapeHtml(code)}" title="${escapeHtml(code)} - ${escapeHtml(statusLabel)}">
            <span class="unit-code">${escapeHtml(code)}</span>
          </div>`;
        })
        .join('\n          ');

      return `<div class="row-rail-badge"><span>${escapeHtml(rowLetter)}</span></div>
          ${cells}`;
    })
    .join('\n          ');

  // Column specs rows: Price, Area, Rooms
  const priceCellsHtml = colKeys
    .map((colNum) => {
      const col = data.columns[String(colNum)] || {};
      return `<div class="spec-cell spec-cell--price">
        <span class="price-wrap" dir="ltr">${sarSvg}<span class="num">${escapeHtml(formatPrice(col.price || 0))}</span></span>
      </div>`;
    })
    .join('\n            ');

  const areaCellsHtml = colKeys
    .map((colNum) => {
      const col = data.columns[String(colNum)] || {};
      return `<div class="spec-cell">
        <span class="area-wrap"><span class="num">${escapeHtml(col.area || '')}</span> <span class="unit-suffix">${escapeHtml(labels.areaUnit)}</span></span>
      </div>`;
    })
    .join('\n            ');

  const roomsCellsHtml = colKeys
    .map((colNum) => {
      const col = data.columns[String(colNum)] || {};
      return `<div class="spec-cell">
        <span class="rooms-val">${escapeHtml(col.rooms || '')}</span>
      </div>`;
    })
    .join('\n            ');

  // Annexes table
  const annexes = data.annexes || [];
  const annexCount = annexes.length || 1;
  const annexHeadersHtml = annexes
    .map(
      (a) => `<div class="annex-head-cell"><span>${escapeHtml(a.name)}</span></div>`
    )
    .join('\n            ');

  const annexPricesHtml = annexes
    .map(
      (a) => `<div class="spec-cell spec-cell--price">
        <span class="price-wrap" dir="ltr">${sarSvg}<span class="num">${escapeHtml(formatPrice(a.price || 0))}</span></span>
      </div>`
    )
    .join('\n            ');

  const annexAreasHtml = annexes
    .map(
      (a) => `<div class="spec-cell">
        <span class="area-wrap"><span class="num">${escapeHtml(a.area || '')}</span> <span class="unit-suffix">${escapeHtml(labels.areaUnit)}</span></span>
      </div>`
    )
    .join('\n            ');

  const annexRoomsHtml = annexes
    .map(
      (a) => `<div class="spec-cell">
        <span class="rooms-val">${escapeHtml(a.rooms || '')}</span>
      </div>`
    )
    .join('\n            ');

  const titleText = `${data.titlePrefix ? data.titlePrefix + ' ' : ''}${data.building || ''}`.trim();
  const bgPath = data.background || 'assets/building_dusk.png';
  const logoPath = data.logo || 'assets/logo_reversed.svg';

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1080, initial-scale=1.0" />
  <title>${escapeHtml(titleText)}</title>
  <link rel="stylesheet" href="assets/fonts/fonts.css" />
  <style>
    :root {
      --cols: ${colCount};
      --annex-cols: ${annexCount};
      --rail-w: 96px;
      --unit-font-size: ${unitFontSize};
      --price-font-size: ${priceFontSize};
      --spec-font-size: ${specFontSize};
      --section-font-size: ${sectionFontSize};
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html, body {
      width: 1080px;
      height: 1920px;
      overflow: hidden;
      background: #070e1d;
      font-family: 'Tajawal', 'IBM Plex Sans Arabic', sans-serif;
      color: #ffffff;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
    }

    .canvas {
      position: relative;
      width: 1080px;
      height: 1920px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 52px 30px 46px;
    }

    /* Full-bleed architectural background */
    .bg-photo {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center 44%;
      transform: scale(1.03);
      z-index: 0;
    }

    /* Atmospheric twilight gradient overlay for legibility while letting warm lights glow */
    .bg-overlay {
      position: absolute;
      inset: 0;
      z-index: 1;
      background:
        radial-gradient(ellipse 80% 35% at 50% 8%, rgba(6, 14, 32, 0.72) 0%, rgba(6, 14, 32, 0) 100%),
        linear-gradient(
          180deg,
          rgba(7, 15, 32, 0.78) 0%,
          rgba(10, 20, 42, 0.40) 24%,
          rgba(10, 20, 40, 0.44) 68%,
          rgba(6, 13, 28, 0.84) 100%
        );
    }

    .content {
      position: relative;
      z-index: 2;
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
    }

    /* Header: Floating Logo + Liquid Glass Title Pill */
    .header {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 22px;
      margin-top: 6px;
    }

    .logo-img {
      height: 186px;
      width: auto;
      display: block;
      filter: drop-shadow(0 10px 28px rgba(0, 0, 0, 0.58));
    }

    .title-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 13px 52px 15px;
      border-radius: 999px;
      background: linear-gradient(
        145deg,
        rgba(255, 255, 255, 0.22) 0%,
        rgba(255, 255, 255, 0.08) 50%,
        rgba(255, 255, 255, 0.14) 100%
      );
      border: 1px solid rgba(255, 255, 255, 0.40);
      box-shadow:
        inset 0 1.5px 1px rgba(255, 255, 255, 0.62),
        inset 0 -1px 1px rgba(255, 255, 255, 0.14),
        0 14px 38px rgba(4, 10, 26, 0.45);
      backdrop-filter: blur(24px) saturate(185%) brightness(1.06);
      -webkit-backdrop-filter: blur(24px) saturate(185%) brightness(1.06);
    }

    .title-pill h1 {
      font-size: 46px;
      font-weight: 800;
      line-height: 1.15;
      color: #ffffff;
      text-shadow: 0 2px 12px rgba(4, 10, 26, 0.48);
    }

    /* Main Liquid Glass Platter (holds Sections, Units, Specs cleanly aligned) */
    .main-tray {
      width: 100%;
      padding: 20px 18px 18px;
      border-radius: 36px;
      background: linear-gradient(
        160deg,
        rgba(12, 22, 44, 0.30) 0%,
        rgba(10, 18, 38, 0.44) 100%
      );
      border: 1px solid rgba(255, 255, 255, 0.30);
      box-shadow:
        inset 0 1.5px 1.5px rgba(255, 255, 255, 0.44),
        inset 0 -1px 1px rgba(255, 255, 255, 0.10),
        0 28px 64px rgba(3, 8, 20, 0.50);
    }

    /* Unified N-col + right rail grid for Section Headers and Unit Cells */
    .matrix-grid {
      display: grid;
      grid-template-columns: var(--rail-w) repeat(var(--cols), minmax(0, 1fr));
      gap: 11px 9px;
      align-items: stretch;
    }

    .rail-corner {
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 17px;
      background: linear-gradient(155deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.06) 100%);
      border: 1px solid rgba(255, 255, 255, 0.24);
      box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.35);
      font-size: 16px;
      font-weight: 700;
      color: rgba(255, 255, 255, 0.84);
      backdrop-filter: blur(18px) saturate(165%);
      -webkit-backdrop-filter: blur(18px) saturate(165%);
    }

    .section-pill {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 58px;
      padding: 8px 10px;
      border-radius: 18px;
      text-align: center;
      background: linear-gradient(
        155deg,
        rgba(255, 255, 255, 0.86) 0%,
        rgba(236, 243, 255, 0.68) 100%
      );
      border: 1px solid rgba(255, 255, 255, 0.94);
      box-shadow:
        inset 0 1.5px 1px rgba(255, 255, 255, 1),
        inset 0 -1px 1px rgba(180, 200, 235, 0.25),
        0 8px 22px rgba(4, 10, 24, 0.26);
      backdrop-filter: blur(22px) saturate(180%) brightness(1.06);
      -webkit-backdrop-filter: blur(22px) saturate(180%) brightness(1.06);
    }

    .section-pill span {
      font-size: var(--section-font-size);
      font-weight: 800;
      color: #0d1c36;
      line-height: 1.25;
    }

    .section-pill--narrow {
      padding: 6px 4px;
    }

    .section-pill--narrow span {
      font-size: 15.5px;
      line-height: 1.22;
    }

    .section-pill--sold {
      background: linear-gradient(155deg, rgba(238, 52, 48, 0.82) 0%, rgba(186, 20, 22, 0.72) 100%);
      border-color: rgba(255, 165, 165, 0.68);
      box-shadow:
        inset 0 1.5px 1px rgba(255, 215, 215, 0.58),
        0 8px 22px rgba(150, 14, 16, 0.35);
    }

    .section-pill--sold span {
      color: #ffffff;
    }

    .row-rail-badge {
      display: flex;
      align-items: center;
      justify-content: center;
      height: 64px;
      border-radius: 17px;
      background: linear-gradient(155deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.06) 100%);
      border: 1px solid rgba(255, 255, 255, 0.24);
      box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.36);
      backdrop-filter: blur(18px) saturate(165%);
      -webkit-backdrop-filter: blur(18px) saturate(165%);
      font-family: 'IBM Plex Sans Arabic', 'Tajawal', sans-serif;
      font-size: 20px;
      font-weight: 700;
      color: rgba(255, 255, 255, 0.88);
    }

    .unit-cell {
      display: flex;
      align-items: center;
      justify-content: center;
      height: 64px;
      border-radius: 17px;
      position: relative;
      overflow: hidden;
      backdrop-filter: blur(22px) saturate(180%) brightness(1.05);
      -webkit-backdrop-filter: blur(22px) saturate(180%) brightness(1.05);
    }

    .unit-cell::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0) 48%);
      pointer-events: none;
    }

    .unit-code {
      position: relative;
      z-index: 1;
      font-family: 'IBM Plex Sans Arabic', 'Tajawal', sans-serif;
      font-size: var(--unit-font-size);
      font-weight: 700;
      letter-spacing: 0.4px;
      direction: ltr;
    }

    /* Unit Status Tinted Liquid Glass */
    .unit-cell--available {
      background: linear-gradient(
        155deg,
        rgba(255, 255, 255, 0.84) 0%,
        rgba(235, 243, 255, 0.66) 100%
      );
      border: 1px solid rgba(255, 255, 255, 0.94);
      box-shadow:
        inset 0 1.5px 1px rgba(255, 255, 255, 1),
        inset 0 -1px 1px rgba(180, 200, 235, 0.24),
        0 8px 20px rgba(4, 10, 24, 0.24);
    }
    .unit-cell--available .unit-code {
      color: #0d1c36;
    }

    .unit-cell--sold {
      background: linear-gradient(
        155deg,
        rgba(236, 48, 44, 0.80) 0%,
        rgba(182, 18, 22, 0.70) 100%
      );
      border: 1px solid rgba(255, 165, 165, 0.66);
      box-shadow:
        inset 0 1.5px 1px rgba(255, 220, 220, 0.58),
        inset 0 -1px 1px rgba(120, 8, 12, 0.35),
        0 8px 22px rgba(145, 12, 16, 0.34);
    }
    .unit-cell--sold .unit-code {
      color: #ffffff;
      text-shadow: 0 1px 4px rgba(80, 6, 8, 0.45);
    }

    .unit-cell--reserved {
      background: linear-gradient(
        155deg,
        rgba(48, 172, 82, 0.80) 0%,
        rgba(22, 122, 52, 0.70) 100%
      );
      border: 1px solid rgba(168, 248, 190, 0.66);
      box-shadow:
        inset 0 1.5px 1px rgba(220, 255, 230, 0.58),
        inset 0 -1px 1px rgba(10, 60, 24, 0.35),
        0 8px 22px rgba(14, 92, 36, 0.34);
    }
    .unit-cell--reserved .unit-code {
      color: #ffffff;
      text-shadow: 0 1px 4px rgba(8, 52, 20, 0.45);
    }

    /* Per-Column Specs Glass Panel */
    .specs-panel {
      margin-top: 16px;
      border-radius: 24px;
      overflow: hidden;
      background: linear-gradient(
        150deg,
        rgba(255, 255, 255, 0.19) 0%,
        rgba(255, 255, 255, 0.06) 50%,
        rgba(255, 255, 255, 0.13) 100%
      );
      border: 1px solid rgba(255, 255, 255, 0.38);
      box-shadow:
        inset 0 1.5px 1px rgba(255, 255, 255, 0.54),
        inset 0 -1px 1px rgba(255, 255, 255, 0.12),
        0 14px 36px rgba(3, 8, 22, 0.36);
      backdrop-filter: blur(26px) saturate(185%) brightness(1.06);
      -webkit-backdrop-filter: blur(26px) saturate(185%) brightness(1.06);
    }

    .specs-grid {
      display: grid;
      grid-template-columns: var(--rail-w) repeat(var(--cols), minmax(0, 1fr));
    }

    .specs-row {
      display: contents;
    }

    .specs-row:not(:last-child) > div {
      border-bottom: 1px solid rgba(255, 255, 255, 0.16);
    }

    .spec-label {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 17px 6px;
      font-size: 16.5px;
      font-weight: 700;
      color: rgba(255, 255, 255, 0.94);
      background: rgba(255, 255, 255, 0.09);
      border-left: 1px solid rgba(255, 255, 255, 0.24);
      text-align: center;
      white-space: nowrap;
    }

    .spec-cell {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 17px 5px;
      font-size: var(--spec-font-size);
      font-weight: 600;
      color: #ffffff;
      text-align: center;
      text-shadow: 0 1px 4px rgba(4, 10, 24, 0.35);
    }

    .spec-cell:not(:last-child) {
      border-left: 1px solid rgba(255, 255, 255, 0.13);
    }

    .spec-cell--price {
      font-weight: 700;
      font-size: var(--price-font-size);
    }

    .price-wrap {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      white-space: nowrap;
    }

    .sar-icon {
      display: inline-block;
      flex-shrink: 0;
      vertical-align: middle;
      opacity: 0.95;
      transform: translateY(-0.5px);
    }

    .num {
      font-family: 'IBM Plex Sans Arabic', 'Tajawal', sans-serif;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.1px;
    }

    .area-wrap {
      display: inline-flex;
      align-items: baseline;
      gap: 4px;
      white-space: nowrap;
      font-family: 'IBM Plex Sans Arabic', 'Tajawal', sans-serif;
    }

    .unit-suffix {
      font-size: 0.92em;
      color: rgba(255, 255, 255, 0.92);
    }

    .rooms-val {
      white-space: nowrap;
    }

    /* Annexes Liquid Glass Card */
    .annex-card {
      width: 88%;
      border-radius: 30px;
      padding: 18px;
      background: linear-gradient(
        155deg,
        rgba(14, 24, 48, 0.32) 0%,
        rgba(10, 18, 36, 0.46) 100%
      );
      border: 1px solid rgba(255, 255, 255, 0.30);
      box-shadow:
        inset 0 1.5px 1.5px rgba(255, 255, 255, 0.44),
        inset 0 -1px 1px rgba(255, 255, 255, 0.10),
        0 24px 56px rgba(3, 8, 20, 0.48);
    }

    .annex-panel {
      border-radius: 22px;
      overflow: hidden;
      background: linear-gradient(
        150deg,
        rgba(255, 255, 255, 0.19) 0%,
        rgba(255, 255, 255, 0.06) 50%,
        rgba(255, 255, 255, 0.13) 100%
      );
      border: 1px solid rgba(255, 255, 255, 0.38);
      box-shadow:
        inset 0 1.5px 1px rgba(255, 255, 255, 0.54),
        0 12px 32px rgba(3, 8, 20, 0.32);
      backdrop-filter: blur(26px) saturate(185%) brightness(1.06);
      -webkit-backdrop-filter: blur(26px) saturate(185%) brightness(1.06);
    }

    .annex-grid {
      display: grid;
      grid-template-columns: 126px repeat(var(--annex-cols), minmax(0, 1fr));
    }

    .annex-row {
      display: contents;
    }

    .annex-row:not(:last-child) > div {
      border-bottom: 1px solid rgba(255, 255, 255, 0.16);
    }

    .annex-head-corner {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px 8px;
      font-size: 16px;
      font-weight: 800;
      color: rgba(255, 255, 255, 0.92);
      background: rgba(255, 255, 255, 0.13);
      border-left: 1px solid rgba(255, 255, 255, 0.24);
      white-space: nowrap;
    }

    .annex-head-cell {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px 10px;
      font-size: 19px;
      font-weight: 800;
      color: #ffffff;
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.06) 100%);
      text-align: center;
      text-shadow: 0 1px 4px rgba(4, 10, 24, 0.4);
    }

    .annex-head-cell:not(:last-child) {
      border-left: 1px solid rgba(255, 255, 255, 0.14);
    }

    .annex-panel .spec-label {
      font-size: 17px;
      padding: 16px 8px;
    }

    .annex-panel .spec-cell {
      font-size: 20px;
      padding: 16px 10px;
    }

    .annex-panel .spec-cell--price {
      font-size: 21px;
    }

    /* Legend Dock */
    .legend-dock {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 38px;
      padding: 16px 44px;
      border-radius: 999px;
      background: linear-gradient(
        145deg,
        rgba(255, 255, 255, 0.20) 0%,
        rgba(255, 255, 255, 0.08) 100%
      );
      border: 1px solid rgba(255, 255, 255, 0.38);
      box-shadow:
        inset 0 1.5px 1px rgba(255, 255, 255, 0.58),
        inset 0 -1px 1px rgba(255, 255, 255, 0.12),
        0 18px 42px rgba(3, 8, 22, 0.46);
      backdrop-filter: blur(26px) saturate(185%) brightness(1.06);
      -webkit-backdrop-filter: blur(26px) saturate(185%) brightness(1.06);
    }

    .legend-item {
      display: flex;
      align-items: center;
      gap: 12px;
      font-size: 22px;
      font-weight: 700;
      color: #ffffff;
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
    }

    .legend-swatch {
      width: 24px;
      height: 44px;
      border-radius: 9px;
      position: relative;
      overflow: hidden;
    }

    .legend-swatch::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, rgba(255,255,255,0.32) 0%, rgba(255,255,255,0) 50%);
    }

    .legend-swatch--sold {
      background: linear-gradient(155deg, rgba(236, 48, 44, 0.90) 0%, rgba(182, 18, 22, 0.80) 100%);
      border: 1px solid rgba(255, 165, 165, 0.72);
      box-shadow: inset 0 1px 1px rgba(255,215,215,0.6), 0 4px 12px rgba(180,20,24,0.4);
    }

    .legend-swatch--reserved {
      background: linear-gradient(155deg, rgba(48, 172, 82, 0.90) 0%, rgba(22, 122, 52, 0.80) 100%);
      border: 1px solid rgba(168, 248, 190, 0.72);
      box-shadow: inset 0 1px 1px rgba(215,255,225,0.6), 0 4px 12px rgba(20,120,46,0.4);
    }

    .legend-swatch--available {
      background: linear-gradient(155deg, rgba(255, 255, 255, 0.92) 0%, rgba(235, 243, 255, 0.76) 100%);
      border: 1px solid rgba(255, 255, 255, 0.98);
      box-shadow: inset 0 1px 1px rgba(255,255,255,1), 0 4px 12px rgba(0,0,0,0.25);
    }
  </style>
</head>
<body>
  <div class="canvas">
    <img class="bg-photo" src="${escapeHtml(bgPath)}" alt="" />
    <div class="bg-overlay"></div>

    <div class="content">
      <header class="header">
        <img class="logo-img" src="${escapeHtml(logoPath)}" alt="Logo" />
        <div class="title-pill">
          <h1>${escapeHtml(titleText)}</h1>
        </div>
      </header>

      <section class="main-tray" aria-label="جدول الوحدات">
        <div class="matrix-grid">
          <div class="rail-corner"><span>${escapeHtml(labels.floorHeader)}</span></div>
          ${sectionsHtml}
          ${unitRowsHtml}
        </div>

        <div class="specs-panel">
          <div class="specs-grid">
            <div class="specs-row">
              <div class="spec-label">${escapeHtml(labels.price)}</div>
              ${priceCellsHtml}
            </div>
            <div class="specs-row">
              <div class="spec-label">${escapeHtml(labels.area)}</div>
              ${areaCellsHtml}
            </div>
            <div class="specs-row">
              <div class="spec-label">${escapeHtml(labels.rooms)}</div>
              ${roomsCellsHtml}
            </div>
          </div>
        </div>
      </section>

      <section class="annex-card" aria-label="الملاحق">
        <div class="annex-panel">
          <div class="annex-grid">
            <div class="annex-row">
              <div class="annex-head-corner">${escapeHtml(data.annexesTitle || 'الملاحق')}</div>
              ${annexHeadersHtml}
            </div>
            <div class="annex-row">
              <div class="spec-label">${escapeHtml(labels.price)}</div>
              ${annexPricesHtml}
            </div>
            <div class="annex-row">
              <div class="spec-label">${escapeHtml(labels.area)}</div>
              ${annexAreasHtml}
            </div>
            <div class="annex-row">
              <div class="spec-label">${escapeHtml(labels.rooms)}</div>
              ${annexRoomsHtml}
            </div>
          </div>
        </div>
      </section>

      <footer class="legend-dock" aria-label="دليل الألوان">
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--sold"></span>
          <span>${escapeHtml(labels.sold)}</span>
        </div>
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--reserved"></span>
          <span>${escapeHtml(labels.reserved)}</span>
        </div>
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--available"></span>
          <span>${escapeHtml(labels.available)}</span>
        </div>
      </footer>
    </div>
  </div>
</body>
</html>
`;

  const outHtmlPath = path.join(baseDir, 'table.html');
  fs.writeFileSync(outHtmlPath, html, 'utf8');
  return outHtmlPath;
}

if (require.main === module) {
  const out = buildHtml(__dirname);
  console.log('Built:', out);
}

module.exports = { buildHtml };
