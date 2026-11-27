const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const pagesDir = path.join(root, 'pages');
const assetsDir = path.join(root, 'assets');
const outputDir = path.join(root, 'dist');

if (!fs.existsSync(pagesDir) || !fs.existsSync(assetsDir)) {
    throw new Error('Expected pages/ and assets/ source folders.');
}
if (path.dirname(outputDir) !== root || path.basename(outputDir) !== 'dist') {
    throw new Error('Refusing to build outside the project dist/ folder.');
}

if (fs.existsSync(outputDir)) fs.rmSync(outputDir, { recursive: true, force: true });
fs.mkdirSync(outputDir, { recursive: true });

for (const name of fs.readdirSync(pagesDir)) {
    if (name.toLowerCase().endsWith('.html')) {
        fs.copyFileSync(path.join(pagesDir, name), path.join(outputDir, name));
    }
}
fs.cpSync(assetsDir, path.join(outputDir, 'assets'), { recursive: true });

console.log(`Built ${fs.readdirSync(outputDir).length} site entries in dist/.`);
