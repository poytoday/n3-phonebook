#!/usr/bin/env bash
# PostToolUse (Edit|Write) · รัน .ci/check.js กับไฟล์ที่เพิ่งแก้ แล้วรายงานผล (ไม่บล็อก — ไฟล์ถูกแก้ไปแล้ว)
# พบ ❌ → exit 2 ให้ Claude เห็นผลใน stderr ทันที · ค่าที่เจอถูกปิดเป็น 47••58 โดย check.js
f=$(node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const t=JSON.parse(s).tool_input||{};process.stdout.write(String(t.file_path||""))}catch(e){}})')
root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
[ -z "$f" ] || [ -z "$root" ] || [ ! -f "$root/.ci/check.js" ] || [ ! -f "$f" ] && exit 0
case "$f" in *.js|*.gs|*.html|*.htm|*.json|*.md|*.txt) ;; *) exit 0 ;; esac
case "$(cd "$(dirname "$f")" && pwd)/" in "$root"/*) ;; *) exit 0 ;; esac
out=$(node "$root/.ci/check.js" "$f" 2>&1); rc=$?
[ $rc -eq 0 ] && exit 0
printf '%s\n' "ตัวตรวจ .ci/check.js พบปัญหาในไฟล์ที่เพิ่งแก้ (ยังไม่ได้ commit):" "$out" >&2
exit 2
