// Lets plain Node load the app's .ts/.tsx (type stripping, JSX, «@/» and missing extensions), with react-native
// and react-native-svg replaced by stand-ins that print SVG. Only for scripts/gym.
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const shim = pathToFileURL(path.join(root, 'scripts/gym/shims.mjs')).href;
const SHIMMED = new Set(['react-native', 'react-native-svg', 'react-native-reanimated', '@/ui']);

const fileFor = (base) => ['', '.ts', '.tsx', '/index.ts'].map((ext) => base + ext).find((f) => /\.(tsx?|json|mjs)$/.test(f) && existsSync(f));

registerHooks({
  resolve(specifier, context, next) {
    if (SHIMMED.has(specifier)) return { url: shim, shortCircuit: true };
    const base = specifier.startsWith('@/')
      ? path.join(root, 'src', specifier.slice(2))
      : specifier.startsWith('.') && context.parentURL?.startsWith('file:') && !context.parentURL.includes('node_modules')
        ? path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier)
        : null;
    const file = base && fileFor(base);
    return file ? { url: pathToFileURL(file).href, shortCircuit: true } : next(specifier, context);
  },
  load(url, context, next) {
    if (!/\.tsx?$/.test(url)) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023, jsx: ts.JsxEmit.ReactJSX, verbatimModuleSyntax: false },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
