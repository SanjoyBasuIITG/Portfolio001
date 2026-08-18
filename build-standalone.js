const fs = require('fs');
const path = require('path');

function base64Encode(file) {
  const bitmap = fs.readFileSync(file);
  const ext = path.extname(file).replace('.', '');
  const mime = ext === 'jpg' ? 'jpeg' : ext === 'svg' ? 'svg+xml' : ext;
  return `data:image/${mime};base64,${bitmap.toString('base64')}`;
}

async function build() {
  let html = fs.readFileSync('index.html', 'utf8');

  // 1. Inline CSS
  const css = fs.readFileSync('assets/css/style.css', 'utf8');
  html = html.replace('<link rel="stylesheet" href="assets/css/style.css">', () => `<style>${css}</style>`);

  // 2. Inline GL modules
  const objectsGl = fs.readFileSync('assets/js/objects-gl.js', 'utf8');
  const sceneGl = fs.readFileSync('assets/js/scene-gl.js', 'utf8');

  const objectsRegex = /<script\s+type="module"\s+src="assets\/js\/objects-gl\.js"[^>]*><\/script>/g;
  html = html.replace(objectsRegex, () => `<script type="module">${objectsGl}</script>`);

  const sceneRegex = /<script\s+type="module"\s+src="assets\/js\/scene-gl\.js"[^>]*><\/script>/g;
  html = html.replace(sceneRegex, () => `<script type="module">${sceneGl}</script>`);

  // 3. Inline Motion JS
  const motionJs = fs.readFileSync('assets/js/motion.js', 'utf8');
  const motionRegex = /<script\s+src="assets\/js\/motion\.js"[^>]*><\/script>/g;
  html = html.replace(motionRegex, () => `<script>${motionJs}</script>`);

  // 4. Base64 encode images
  const imgRegex = /<img([^>]+)src="([^"]+)"([^>]*)>/g;
  html = html.replace(imgRegex, (match, p1, src, p3) => {
    if (src.startsWith('http') || src.startsWith('data:')) return match;
    try {
      const fullPath = path.join(__dirname, src);
      if (fs.existsSync(fullPath)) {
        const b64 = base64Encode(fullPath);
        return `<img${p1}src="${b64}"${p3}>`;
      }
    } catch (e) {
      console.error("Failed to encode", src);
    }
    return match;
  });

  // Also replace favicon
  const favRegex = /<link rel="icon" href="([^"]+)">/g;
  html = html.replace(favRegex, (match, src) => {
    if (src.startsWith('http') || src.startsWith('data:')) return match;
    try {
      const fullPath = path.join(__dirname, src);
      if (fs.existsSync(fullPath)) {
        const b64 = base64Encode(fullPath);
        return `<link rel="icon" href="${b64}">`;
      }
    } catch (e) {}
    return match;
  });

  fs.writeFileSync('portfolio-final.html', html);
  console.log("Successfully built portfolio-final.html!");
}

build().catch(console.error);
