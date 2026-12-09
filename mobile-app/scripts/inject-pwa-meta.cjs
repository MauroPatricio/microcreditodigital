const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const PUBLIC_DIR = path.join(ROOT, 'public');
const ASSETS_DIR = path.join(ROOT, 'assets');

function copyIfExists(src, dest) {
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    return true;
  }
  return false;
}

function main() {
  if (!fs.existsSync(DIST_DIR)) {
    console.error('[inject-pwa-meta] Pasta dist/ não encontrada.');
    process.exit(1);
  }

  copyIfExists(path.join(PUBLIC_DIR, 'manifest.json'), path.join(DIST_DIR, 'manifest.json'));
  copyIfExists(path.join(PUBLIC_DIR, 'sw.js'), path.join(DIST_DIR, 'sw.js'));
  if (!copyIfExists(path.join(PUBLIC_DIR, 'icon-192.png'), path.join(DIST_DIR, 'icon-192.png'))) {
    copyIfExists(path.join(ASSETS_DIR, 'icon.png'), path.join(DIST_DIR, 'icon-192.png'));
  }
  if (!copyIfExists(path.join(PUBLIC_DIR, 'icon-512.png'), path.join(DIST_DIR, 'icon-512.png'))) {
    copyIfExists(path.join(ASSETS_DIR, 'icon.png'), path.join(DIST_DIR, 'icon-512.png'));
  }
  if (!copyIfExists(path.join(PUBLIC_DIR, 'apple-touch-icon.png'), path.join(DIST_DIR, 'apple-touch-icon.png'))) {
    copyIfExists(path.join(ASSETS_DIR, 'icon.png'), path.join(DIST_DIR, 'apple-touch-icon.png'));
  }
  copyIfExists(path.join(ASSETS_DIR, 'favicon.png'), path.join(DIST_DIR, 'favicon.png'));

  const indexPath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(indexPath)) {
    console.error('[inject-pwa-meta] dist/index.html não encontrado.');
    process.exit(1);
  }

  let html = fs.readFileSync(indexPath, 'utf8');

  html = html.replace(/<html\s+lang="en"/i, '<html lang="pt-MZ"');

  if (!html.includes('viewport-fit=cover')) {
    html = html.replace(
      /(<meta\s+name="viewport"\s+content="[^"]*)(")/i,
      '$1, viewport-fit=cover$2'
    );
  }

  const themeTag = html.includes('name="theme-color"')
    ? ''
    : '\n  <meta name="theme-color" content="#1D4ED8" />';

  const pwaHeadTags = `
  <link rel="manifest" href="/manifest.json" />${themeTag}
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  <meta name="apple-mobile-web-app-title" content="TaquiMola" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />`;

  if (!html.includes('rel="manifest"')) {
    html = html.replace('</head>', `${pwaHeadTags}\n</head>`);
  }

  const swScript = `
  <script>
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/' })
          .then(function (reg) {
            if (reg && typeof reg.update === 'function') {
              reg.update().catch(function () {});
            }
          })
          .catch(function (err) {
            console.warn('SW register failed:', err);
          });
      });
    }
  </script>`;

  if (!html.includes("serviceWorker.register('/sw.js')")) {
    html = html.replace('</body>', `${swScript}\n</body>`);
  }

  fs.writeFileSync(indexPath, html, 'utf8');
  console.log('[inject-pwa-meta] Metadados PWA e sw.js injetados com sucesso em dist/index.html');
}

main();
