const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const pages = fs.readdirSync(dist).filter(name => name.endsWith('.html'));
if (!pages.includes('index.html')) throw new Error('Built site is missing index.html.');

const missing = [];
for (const page of pages) {
    const source = fs.readFileSync(path.join(dist, page), 'utf8');
    const references = source.matchAll(/\b(?:src|href)=["']([^"'#]+)["']/gi);
    for (const [, reference] of references) {
        if (/^(?:[a-z]+:)?\/\//i.test(reference) || reference.startsWith('mailto:') || reference.startsWith('data:')) {
            continue;
        }
        const cleanReference = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
        const target = path.resolve(dist, cleanReference);
        if (!target.startsWith(`${dist}${path.sep}`) && target !== dist) {
            missing.push(`${page}: unsafe path ${reference}`);
        } else if (!fs.existsSync(target)) {
            missing.push(`${page}: missing ${reference}`);
        }
    }
}

if (missing.length) {
    throw new Error(`Broken built-site references:\n${missing.join('\n')}`);
}
console.log(`Checked ${pages.length} HTML pages and their local asset links.`);
