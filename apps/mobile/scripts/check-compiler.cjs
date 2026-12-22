#!/usr/bin/env node
/**
 * Fails when the React Compiler skips (bails out of) any component or hook in `src/`.
 *
 * A skipped component is not memoized: on Android (Hermes, ~10× slower than a desktop browser) that is
 * exactly what makes games and screens stutter, so every component must compile. Run it with
 * `npm run check:compiler` (whole app) or `node scripts/check-compiler.cjs <files…>` (just those).
 * It uses the same compiler options as `babel.config.js`. Docs: docs/performance.md.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const req = (id) => require(require.resolve(id, { paths: [root, path.dirname(require.resolve('babel-preset-expo', { paths: [root] }))] }));
const babel = req('@babel/core');
const compiler = req('babel-plugin-react-compiler');

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const files = [];
if (args.length) files.push(...args.map((f) => path.resolve(f)));
else
  (function walk(dir) {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) {
        if (name !== '__checks__' && name !== 'node_modules') walk(p);
      } else if (/\.tsx?$/.test(name) && !/\.d\.ts$/.test(name)) files.push(p);
    }
  })(path.join(root, 'src'));

const problems = [];
for (const file of files) {
  const rel = path.relative(root, file);
  const code = fs.readFileSync(file, 'utf8');
  try {
    babel.transformSync(code, {
      filename: file,
      babelrc: false,
      configFile: false,
      parserOpts: { plugins: ['typescript', 'jsx'] },
      plugins: [
        [
          compiler,
          {
            panicThreshold: 'none',
            eslintSuppressionRules: ['react-hooks/rules-of-hooks'],
            logger: {
              logEvent(_fn, ev) {
                if (ev.kind !== 'CompileError' && ev.kind !== 'PipelineError') return;
                const d = ev.detail || {};
                const reason = String(d.reason || d.options?.reason || ev.data || 'unknown').split('\n')[0];
                const desc = String(d.description || d.options?.description || '').split('\n')[0].split('. ')[0].slice(0, 90);
                const loc = d.primaryLocation?.()?.start ?? d.loc?.start ?? d.options?.details?.[0]?.loc?.start ?? ev.fnLoc?.start;
                const line = loc?.line ?? '?';
                const src = typeof line === 'number' ? code.split('\n')[line - 1]?.trim().slice(0, 110) : '';
                problems.push({ file: rel, line, reason: desc ? `${reason} ${desc}` : reason, src });
              },
            },
          },
        ],
      ],
    });
  } catch (e) {
    problems.push({ file: rel, line: '?', reason: String(e.message).split('\n')[0], src: '' });
  }
}

if (!problems.length) {
  console.log(`React Compiler: ${files.length} archivos, todos los componentes se optimizan ✅`);
  process.exit(0);
}
const seen = new Set();
for (const p of problems) {
  const key = `${p.file}:${p.line}:${p.reason}`;
  if (seen.has(key)) continue;
  seen.add(key);
  console.log(`${p.file}:${p.line}  ${p.reason}${p.src ? `\n    ${p.src}` : ''}`);
}
const nFiles = new Set(problems.map((p) => p.file)).size;
console.error(`\nReact Compiler: ${seen.size} problema(s) en ${nFiles} archivo(s). Ver docs/performance.md para los arreglos típicos.`);
process.exit(1);
