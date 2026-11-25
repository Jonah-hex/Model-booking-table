const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { PDFDocument } = require('pdf-lib');
const { buildHtml } = require('./build');

async function main() {
  const baseDir = __dirname;
  const outDir = path.join(baseDir, 'output');
  fs.mkdirSync(outDir, { recursive: true });

  const htmlPath = buildHtml(baseDir);
  const pngPath = path.join(outDir, 'table.png');
  const pdfPath = path.join(outDir, 'table.pdf');

  const chromePath =
    process.env.CHROME_PATH ||
    ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) =>
      fs.existsSync(p)
    );

  if (!chromePath) {
    throw new Error('Could not find Chrome/Chromium binary. Set CHROME_PATH.');
  }

  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--font-render-hinting=none',
    ],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({
      width: 1080,
      height: 1920,
      deviceScaleFactor: 2,
    });

    await page.goto('file://' + htmlPath, { waitUntil: 'networkidle0' });
    await page.evaluate(async () => {
      await document.fonts.ready;
      const imgs = Array.from(document.images);
      await Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise((res) => {
                img.onload = res;
                img.onerror = res;
              })
        )
      );
    });
    await new Promise((r) => setTimeout(r, 250));

    await page.screenshot({
      path: pngPath,
      type: 'png',
      clip: { x: 0, y: 0, width: 1080, height: 1920 },
    });
    console.log('Exported PNG:', pngPath);
  } finally {
    await browser.close();
  }

  // Generate single-page high-res PDF preserving exact Liquid Glass blur & specular effects
  const pngBytes = fs.readFileSync(pngPath);
  const pdfDoc = await PDFDocument.create();
  const pngImage = await pdfDoc.embedPng(pngBytes);
  // 540 x 960 pt = 7.5 x 13.33 in (288 DPI from 2160 x 3840 px PNG)
  const pageWidth = 540;
  const pageHeight = 960;
  const pdfPage = pdfDoc.addPage([pageWidth, pageHeight]);
  pdfPage.drawImage(pngImage, {
    x: 0,
    y: 0,
    width: pageWidth,
    height: pageHeight,
  });

  const pdfBytes = await pdfDoc.save();
  fs.writeFileSync(pdfPath, pdfBytes);
  console.log('Exported PDF:', pdfPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
