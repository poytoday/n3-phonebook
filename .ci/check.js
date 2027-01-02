#!/usr/bin/env node
/*
 * N3 Connect · ตรวจโค้ดอัตโนมัติ (I-37) — Node ล้วน ไม่มี npm package
 * ใช้:  node .ci/check.js            ตรวจทั้ง repo
 *       node .ci/check.js a.js b.js  ตรวจเฉพาะไฟล์ที่ระบุ (K2 ยังเทียบกับทุกไฟล์ในบอทเดียวกัน)
 * ผล:   ❌ = exit 1 (GitHub Actions แดง) · ⚠️ = เตือนอย่างเดียว
 * กติกา: ไม่พิมพ์ค่าที่เจอเต็มๆ (ปิดเป็น 47••58) กันข้อมูลไปโผล่ใน log
 */
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ALLOW_FILE = path.join(ROOT, '.ci', 'allow.txt');
const SKIP_DIRS = new Set(['.git', 'node_modules', '.ci']);
const TEXT_EXT = new Set(['.js', '.gs', '.html', '.htm', '.json', '.css', '.md', '.txt', '.yml', '.yaml', '.xml', '.csv']);
const SECRET_FILES = [/^\.clasprc\.json$/i, /^credentials.*\.json$/i, /^\.env(\..*)?$/i, /^client_secret.*\.json$/i];
const BOT_DIRS = ['public', 'admin'];

const results = [];   // {level:'fail'|'warn', rule, file, line, msg}
const rel = p => path.relative(ROOT, p).split(path.sep).join('/');
const mask = v => { const s = String(v); return s.length <= 4 ? '••' : s.slice(0, 2) + '••' + s.slice(-2); };
const add = (level, rule, file, line, msg) => results.push({ level, rule, file, line, msg });

// ---------- allow.txt ----------
// บรรทัดละ 1 รายการ:  ไฟล์:รหัสกติกา:ข้อความ  # เหตุผล · ผู้อนุมัติ · วันที่
//   ไฟล์ = path เทียบจาก root (ใช้ * แทนชื่อใดก็ได้) · ข้อความ = ค่าที่เจอ หรือ ข้อความบางส่วนในบรรทัดนั้น
function loadAllow() {
  if (!fs.existsSync(ALLOW_FILE)) return [];
  return fs.readFileSync(ALLOW_FILE, 'utf8').split(/\r?\n/).map(l => l.replace(/\s+#.*$/, '').trim())
    .filter(l => l && !l.startsWith('#')).map(l => {
      const a = l.indexOf(':'), b = l.indexOf(':', a + 1);
      if (a < 0 || b < 0) return null;
      const file = l.slice(0, a).trim(), rule = l.slice(a + 1, b).trim().toUpperCase(), text = l.slice(b + 1).trim();
      const re = new RegExp('^' + file.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
      return { re, rule, text };
    }).filter(Boolean);
}
const ALLOW = loadAllow();
const allowed = (file, rule, value, lineText) => ALLOW.some(a =>
  a.re.test(file) && (a.rule === rule || a.rule === '*') &&
  (a.text === '*' || a.text === String(value) || (a.text && lineText && lineText.includes(a.text))));

// ---------- รายการไฟล์ ----------
function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name), out); }
    else if (e.isFile()) out.push(path.join(dir, e.name));
  }
  return out;
}
const ALL = walk(ROOT, []);
const argFiles = process.argv.slice(2).map(f => path.resolve(f)).filter(f => fs.existsSync(f));
const TARGET = argFiles.length ? argFiles : ALL;
const isText = f => TEXT_EXT.has(path.extname(f).toLowerCase());
const read = f => fs.readFileSync(f, 'utf8');
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;
const lineText = (src, n) => src.split('\n')[n - 1] || '';

// ---------- ตัดคอมเมนต์ / สตริง (ใช้กับ K2 และ H1) ----------
// คืนข้อความที่ความยาวเท่าเดิม แต่คอมเมนต์/เนื้อสตริง/regex ถูกแทนด้วยช่องว่าง (บรรทัดคงที่)
function blankJs(src, keepStrings) {
  const out = src.split('');
  const n = src.length; let i = 0; let prevSig = '';
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  const regexOk = () => prevSig === '' || /[(,=:[!&|?{};+\-*%<>~^]$/.test(prevSig) || /\b(return|typeof|case|do|else|in|of|new|delete|void|throw)$/.test(prevSig);
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { const e = src.indexOf('\n', i); const end = e < 0 ? n : e; blank(i, end); i = end; continue; }
    if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); const end = e < 0 ? n : e + 2; blank(i, end); i = end; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n && src[j] !== c) { if (src[j] === '\\') j++; else if (c !== '`' && src[j] === '\n') break; j++; }
      if (!keepStrings) blank(i + 1, j);
      i = j + 1; prevSig = 'x'; continue;
    }
    if (c === '/' && regexOk()) {
      let j = i + 1, cls = false;
      while (j < n && src[j] !== '\n') { if (src[j] === '\\') { j += 2; continue; } if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break; j++; }
      if (src[j] === '/') { blank(i + 1, j); j++; while (/[a-z]/i.test(src[j] || '')) j++; i = j; prevSig = 'x'; continue; }
    }
    if (!/\s/.test(c)) prevSig = (/[\w$]/.test(c) ? (prevSig.match(/[\w$]*$/)[0] + c) : c);
    i++;
  }
  return out.join('');
}

// ---------- K1 ไวยากรณ์ ----------
function k1(file) {
  const r = cp.spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (r.status !== 0) {
    const m = (r.stderr || '').match(/:(\d+)\n/);
    const why = ((r.stderr || '').split('\n').find(l => /Error/.test(l)) || 'syntax error').trim().slice(0, 120);
    add('fail', 'K1', rel(file), m ? +m[1] : 0, 'ไวยากรณ์ผิด: ' + why);
  }
}

// ---------- K2 ชื่อระดับบนสุด ----------
function topNames(src) {
  const s = blankJs(src, false); const names = [];
  // ไล่ token: นับวงเล็บ · ระดับบนสุด (depth 0) เก็บ function/class/const/let/var
  // const a = 1, b = 2 → เก็บทั้ง a และ b · จบ declaration เมื่อเจอ ; หรือคำสั่งประกาศใหม่ที่ระดับบนสุด
  let depth = 0, inDecl = null, expectName = false;
  const re = /\b(function\*?|async\s+function|class|const|let|var)\s+([A-Za-z_$][\w$]*)|[{}()[\];,]|[A-Za-z_$][\w$]*/g;
  let m;
  while ((m = re.exec(s))) {
    const t = m[0];
    if (t === '{' || t === '(' || t === '[') { depth++; continue; }
    if (t === '}' || t === ')' || t === ']') { depth = Math.max(0, depth - 1); continue; }
    if (depth !== 0) continue;
    if (t === ';') { inDecl = null; expectName = false; continue; }
    if (m[1]) {
      const kind = /function/.test(m[1]) ? 'function' : m[1];
      names.push({ name: m[2], kind, line: lineOf(s, m.index) });
      inDecl = (kind === 'const' || kind === 'let' || kind === 'var') ? kind : null; expectName = false;
      continue;
    }
    if (t === ',') { if (inDecl) expectName = true; continue; }
    if (expectName) {
      expectName = false;
      if (/^\s*(=|,|;|$)/m.test(s.slice(re.lastIndex, re.lastIndex + 40))) names.push({ name: t, kind: inDecl, line: lineOf(s, m.index) });
    }
  }
  return names;
}
function k2(dir) {
  const files = ALL.filter(f => rel(f).startsWith(dir + '/') && /\.(js|gs)$/.test(f));
  const seen = new Map();
  for (const f of files) for (const n of topNames(read(f))) {
    const list = seen.get(n.name) || []; list.push({ file: rel(f), ...n }); seen.set(n.name, list);
  }
  const targets = new Set(TARGET.map(rel));
  for (const [name, list] of seen) {
    if (list.length < 2) continue;
    if (argFiles.length && !list.some(x => targets.has(x.file))) continue;
    const where = list.map(x => `${x.file.split('/').pop()}:${x.line}(${x.kind})`).join(' · ');
    const hasConst = list.some(x => x.kind === 'const' || x.kind === 'let' || x.kind === 'class');
    const why = hasConst ? 'const/let ซ้ำ = บอทล่มทั้งโปรเจกต์' : 'function ซ้ำ = ตัวหลังทับตัวแรกเงียบๆ';
    const first = list[0];
    if (!allowed(first.file, 'K2', name, '')) add('fail', 'K2', first.file, first.line, `ชื่อ \`${name}\` ซ้ำ ${list.length} ที่ (${why}): ${where}`);
  }
}

// ---------- K3 token / คีย์ · K4 ข้อมูลบุคคล ----------
const K3_PATTERNS = [
  [/AIza[0-9A-Za-z_-]{30,}/g, 'คีย์ Google/Gemini'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/g, 'GitHub token'],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, 'GitHub token'],
  [/-----BEGIN[A-Z ]*-----/g, 'กุญแจ PEM'],
  [/Bearer\s+[A-Za-z0-9._~+/=-]{30,}/g, 'Bearer token ฝังในโค้ด'],
  [/(?:channel_?secret|client_?secret|liff_?secret)\s*[:=]\s*['"][A-Za-z0-9]{20,}['"]/gi, 'secret ฝังในโค้ด'],
  [/[A-Za-z0-9+/_-]{100,}={0,2}/g, 'สตริงคล้าย token ยาว ≥100 ตัว'],
];
const TH_MONTH = '(?:ม\\.?ค\\.?|ก\\.?พ\\.?|มี\\.?ค\\.?|เม\\.?ย\\.?|พ\\.?ค\\.?|มิ\\.?ย\\.?|ก\\.?ค\\.?|ส\\.?ค\\.?|ก\\.?ย\\.?|ต\\.?ค\\.?|พ\\.?ย\\.?|ธ\\.?ค\\.?|มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)';
const DATE_RE = new RegExp(`\\b\\d{1,2}\\s*(?:[/.-]\\s*\\d{1,2}\\s*[/.-]|${TH_MONTH})\\s*\\d{2,4}\\b`);
function scanText(file, src, ruleTok, rulePii) {
  const f = rel(file);
  for (const [re, label] of K3_PATTERNS) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(src))) {
      const ln = lineOf(src, m.index), lt = lineText(src, ln);
      if (label.startsWith('สตริงคล้าย') && /integrity\s*=|sha(256|384|512)-|data:image\//.test(lt)) continue;
      if (!allowed(f, ruleTok, m[0], lt)) add('fail', ruleTok, f, ln, `${label} (${mask(m[0])})`);
    }
  }
  // เลข 6–7 หลักโดด (รหัสพนักงาน 6 หลัก · ลูกจ้าง 7 หลัก) ที่ไม่ลงท้าย 000 · ไม่นับสีแบบ #123456
  const re6 = /(?<![\w.#$\/-])\d{6,7}(?![\w.])/g; let m;
  while ((m = re6.exec(src))) {
    if (/000$/.test(m[0])) continue;
    const ln = lineOf(src, m.index), lt = lineText(src, ln);
    if (!allowed(f, rulePii, m[0], lt)) add('fail', rulePii, f, ln, `เลข ${m[0].length} หลักโดด รูปแบบรหัสพนักงาน/ลูกจ้าง (${mask(m[0])})`);
  }
  const reTel = /(?<![\d\w])0[689]\d[- ]?\d{3}[- ]?\d{4}(?!\d)/g;
  while ((m = reTel.exec(src))) {
    const ln = lineOf(src, m.index), lt = lineText(src, ln);
    if (!allowed(f, rulePii, m[0], lt)) add('fail', rulePii, f, ln, `เบอร์มือถือ (${mask(m[0].replace(/\D/g, ''))})`);
  }
  src.split('\n').forEach((lt, i) => {
    // วันที่ต้องอยู่หลังคำ "วันเกิด" ไม่เกิน 25 ตัว (กันคอมเมนต์ที่มีวันที่รายงานอยู่ในบรรทัดเดียวกัน)
    const at = lt.indexOf('วันเกิด');
    if (at >= 0 && DATE_RE.test(lt.slice(at, at + 7 + 25)) && !allowed(f, rulePii, 'วันเกิด', lt))
      add('fail', rulePii, f, i + 1, 'คำ "วันเกิด" คู่กับวันที่จริง');
  });
}

// ---------- K5 ขนาดไฟล์ · K6 WX_STORY_VER ----------
function git(args) { const r = cp.spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); return r.status === 0 ? r.stdout : null; }
function baseFor() {
  // ในเครื่อง: มีไฟล์แก้ค้าง → เทียบกับ HEAD · ไม่มี → เทียบ HEAD กับ commit ก่อน
  if (git(['rev-parse', 'HEAD']) == null) return null;
  const dirty = (git(['status', '--porcelain']) || '').trim();
  if (dirty) return { base: 'HEAD', head: null };
  if (git(['rev-parse', 'HEAD~1']) == null) return null;
  return { base: 'HEAD~1', head: 'HEAD' };
}
function k5k6() {
  const b = baseFor(); if (!b) return;
  const changed = (git(b.head ? ['diff', '--name-only', b.base, b.head] : ['diff', '--name-only', b.base]) || '').split('\n').filter(Boolean);
  const show = (ref, p) => git(['show', `${ref}:${p}`]);
  for (const p of changed) {
    if (!/\.(js|gs|html)$/.test(p)) continue;
    const old = show(b.base, p); if (old == null) continue;
    const cur = b.head ? show(b.head, p) : (fs.existsSync(path.join(ROOT, p)) ? read(path.join(ROOT, p)) : null);
    if (cur == null) { add('warn', 'K5', p, 0, 'ไฟล์ถูกลบ'); continue; }
    const a = Buffer.byteLength(old), c = Buffer.byteLength(cur);
    if (Math.max(a, c) > 2048 && Math.abs(c - a) / a > 0.4)
      add('warn', 'K5', p, 0, `ขนาดเปลี่ยน ${a.toLocaleString()} → ${c.toLocaleString()} ไบต์ (${c > a ? '+' : ''}${Math.round((c - a) / a * 100)}%) · ตรวจว่า editor ไม่ได้บันทึกทับ`);
    if (/50_Weather\.(js|gs)$/.test(p)) {
      const v = s => (s.match(/WX_STORY_VER\s*=\s*['"]([^'"]+)['"]/) || [])[1];
      if (v(old) && v(old) === v(cur)) add('warn', 'K6', p, 0, `50_Weather เปลี่ยนแต่ WX_STORY_VER ยังเป็น ${v(cur)} (trigger จะไม่ติดตั้งใหม่)`);
    }
  }
}

// ---------- H1–H4 หน้าเว็บ ----------
function stripHtmlComments(s) { return s.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' ')); }
function h(file) {
  const f = rel(file); const raw = read(file); const src = stripHtmlComments(raw);
  const code = blankJs(src, true).replace(/(^|[^:\\])\/\/[^\n]*/g, (m, p) => p + m.slice(p.length).replace(/[^\n]/g, ' '));
  const H1 = /\.\s*innerHTML\b|\.\s*outerHTML\b|\binsertAdjacentHTML\b|\bdocument\.write(ln)?\s*\(|\bx-html\b/g; let m;
  while ((m = H1.exec(code))) {
    const ln = lineOf(code, m.index), lt = lineText(raw, ln);
    if (!allowed(f, 'H1', m[0].replace(/\s/g, ''), lt)) add('fail', 'H1', f, ln, `ใช้ ${m[0].replace(/\s/g, '')} (ให้ใช้ textContent / x-text)`);
  }
  const tagRe = /<(script|link)\b[^>]*>/gi;
  while ((m = tagRe.exec(src))) {
    const tag = m[0]; const isScript = /^<script/i.test(tag);
    const url = (tag.match(isScript ? /\bsrc\s*=\s*["']([^"']+)["']/i : /\bhref\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (!url || !/^(https?:)?\/\//i.test(url)) continue;
    if (!isScript && !/rel\s*=\s*["']?stylesheet/i.test(tag)) continue;
    const ln = lineOf(src, m.index), lt = lineText(raw, ln), host = url.replace(/^(https?:)?\/\//i, '').split('/')[0];
    if (/fonts\.googleapis\.com/i.test(host)) continue; // Google Fonts CSS เปลี่ยนตามเบราว์เซอร์ ใส่ SRI ไม่ได้
    const probs = [];
    if (!/\bintegrity\s*=/i.test(tag)) probs.push('ไม่มี integrity');
    if (!/\bcrossorigin\b/i.test(tag)) probs.push('ไม่มี crossorigin');
    if (/@latest\b/i.test(url) || !/\d+\.\d+\.\d+/.test(url)) probs.push('ไม่ล็อกเวอร์ชันเต็ม');
    if (probs.length && !allowed(f, 'H2', host, lt)) add('fail', 'H2', f, ln, `${host}: ${probs.join(' · ')}`);
  }
  const H4 = /\b(?:href|src|action|formaction)\s*=\s*["']\s*javascript:/gi;
  while ((m = H4.exec(src))) { const ln = lineOf(src, m.index); if (!allowed(f, 'H4', 'javascript:', lineText(raw, ln))) add('fail', 'H4', f, ln, 'ลิงก์ javascript:'); }
  scanText(file, raw, 'H3', 'H3');
}

// ---------- รัน ----------
const hasBots = BOT_DIRS.some(d => fs.existsSync(path.join(ROOT, d)));
for (const f of TARGET) {
  const name = path.basename(f), r = rel(f);
  if (SECRET_FILES.some(re => re.test(name))) add('fail', hasBots ? 'K3' : 'H3', r, 0, 'ไฟล์ความลับไม่ควรอยู่ใน repo');
  if (!isText(f)) continue;
  const ext = path.extname(f).toLowerCase();
  if (ext === '.html' || ext === '.htm') { h(f); continue; }
  if (hasBots && /\.(js|gs)$/.test(f) && BOT_DIRS.some(d => r.startsWith(d + '/'))) { k1(f); scanText(f, read(f), 'K3', 'K4'); continue; }
  scanText(f, read(f), hasBots ? 'K3' : 'H3', hasBots ? 'K4' : 'H3');
}
if (hasBots) { for (const d of BOT_DIRS) if (fs.existsSync(path.join(ROOT, d))) k2(d); if (!argFiles.length) k5k6(); }

// ---------- รายงาน ----------
const fails = results.filter(r => r.level === 'fail'), warns = results.filter(r => r.level === 'warn');
const rows = results.sort((a, b) => a.level.localeCompare(b.level) || a.rule.localeCompare(b.rule) || a.file.localeCompare(b.file) || a.line - b.line)
  .map(r => `| ${r.level === 'fail' ? '❌' : '⚠️'} | ${r.rule} | ${r.file} | ${r.line || '-'} | ${r.msg.replace(/\|/g, '\\|')} |`);
const head = `## ตรวจโค้ด N3 Connect (I-37) — ${fails.length ? `❌ ${fails.length} รายการ` : '✅ ผ่าน'}${warns.length ? ` · ⚠️ เตือน ${warns.length}` : ''}\n` +
  `ตรวจ ${TARGET.length} ไฟล์ · ข้อยกเว้นใน .ci/allow.txt ${ALLOW.length} รายการ\n`;
const table = rows.length ? `\n| ผล | กติกา | ไฟล์ | บรรทัด | เหตุผล |\n|---|---|---|---|---|\n${rows.join('\n')}\n` : '';
const summary = head + table;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
for (const r of results) if (process.env.GITHUB_ACTIONS) console.log(`::${r.level === 'fail' ? 'error' : 'warning'} file=${r.file},line=${r.line || 1},title=${r.rule}::${r.msg}`);
process.exit(fails.length ? 1 : 0);
