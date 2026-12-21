// The Arabic dictionary against the source. Every text passed to t() must have an entry, an entry must
// take the same {variables} as its English key, and nothing in the dictionary may be left over.
// (Text that lives in the game's catalogues is checked by catalog.check.ts.)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import ts from 'typescript';
import { ar } from '@/i18n/ar';
import type { Vars } from '@/i18n';

const root = new URL('../src/', import.meta.url).pathname;
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = `${dir}${f}`; return statSync(p).isDirectory() ? (f === 'i18n' ? [] : files(`${p}/`)) : /\.tsx?$/.test(f) && !f.endsWith('.d.ts') ? [p] : []; });

const used = new Map<string, string>(); // key -> where it is passed to t()
const literals = new Set<string>();     // every string in the source: keys reached through a variable show up here
// the text itself, or each text a condition chooses between: t(late ? 'Late' : 'On time')
const texts = (a: ts.Expression | undefined): string[] => (!a ? [] : ts.isStringLiteral(a) ? [a.text]
  : ts.isParenthesizedExpression(a) || ts.isAsExpression(a) || ts.isNonNullExpression(a) ? texts(a.expression)
    : ts.isConditionalExpression(a) ? [...texts(a.whenTrue), ...texts(a.whenFalse)]
      : ts.isBinaryExpression(a) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.QuestionQuestionToken].includes(a.operatorToken.kind) ? [...texts(a.left), ...texts(a.right)] : []);
for (const file of files(root)) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const walk = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) literals.add(node.text);
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ['t', 'tx', 'msg'].includes(node.expression.text)) {
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      for (const text of texts(node.arguments[0])) used.set(text, `${file.replace(root, '')}:${line}`);
    }
    ts.forEachChild(node, walk);
  };
  walk(source);
}

let bad = 0;
const fail = (m: string): void => { bad++; console.log('  FAIL', m); };
const vars = (s: string): string => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
// a key needs no entry when it has no words of its own ("{a} XP", "#{id}")
const wordless = (k: string): boolean => !/[A-Za-z]{2}/.test(k.replace(/\{\w+\}/g, '').replace(/\bXP\b/g, ''));

for (const [key, where] of used) if (!(key in ar) && !wordless(key)) fail(`no Arabic for ${JSON.stringify(key)} (${where})`);
for (const [key, value] of Object.entries(ar)) {
  if (!literals.has(key)) fail(`dictionary entry is not in the source: ${JSON.stringify(key)}`);
  if (typeof value === 'string') { if (vars(key) !== vars(value)) fail(`variables differ: ${JSON.stringify(key)} → ${value}`); continue; }
  // a function entry: try it with the numbers Arabic grammar treats differently
  for (const n of [0, 1, 2, 3, 11, 25, 103, '1,330']) {
    let out: unknown; try { out = value(new Proxy({}, { get: (_, k) => (typeof k === 'string' ? n : undefined) }) as Vars); } catch (e) { out = `threw ${e}`; }
    if (typeof out !== 'string' || /undefined|NaN|threw/.test(out)) { fail(`${JSON.stringify(key)} with ${n} gives ${out}`); break; }
  }
}
// the dictionary is written in parts that are merged: the same key in two parts would silently lose one
const seen = new Map<string, string>();
for (const f of readdirSync(`${root}i18n`).filter((x) => /^ar-.*\.ts$/.test(x) && x !== 'ar-count.ts')) {
  for (const m of readFileSync(`${root}i18n/${f}`, 'utf8').matchAll(/^\s+(['"])((?:\\.|(?!\1).)*)\1:/gm)) {
    const key = m[2].replace(/\\'/g, "'");
    if (seen.has(key)) fail(`${JSON.stringify(key)} is in both ${seen.get(key)} and ${f}`); else seen.set(key, f);
  }
}
console.log(`${Object.keys(ar).length} dictionary entries · ${used.size} texts passed to t() directly`);
console.log(bad ? `${bad} problem(s)` : 'all good');
process.exit(bad ? 1 : 0);
