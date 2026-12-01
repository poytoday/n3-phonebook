#!/usr/bin/env bash
# PreToolUse (Bash) · กติกา F1 — บล็อกคำสั่งที่เขียนทับ/รันบอทจริง หรือแตะไฟล์ล็อกอิน
# กันซ้ำกับ deny ใน settings.json เผื่อคำสั่งต่างรูป (npx clasp · bash -c "…" · /path/clasp)
# exit 2 = บล็อก (ข้อความใน stderr ส่งกลับให้ Claude) · ใช้ node ล้วน ไม่ต้องมี jq
cmd=$(node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(String((JSON.parse(s).tool_input||{}).command||""))}catch(e){}})')
[ -z "$cmd" ] && exit 0
block() { echo "⛔ ถูกบล็อกตามกติกา F1 (N3 Connect): $1 · deploy ทำมือใน editor Apps Script · ผู้ใช้เป็นคน git push เอง" >&2; exit 2; }
if printf '%s' "$cmd" | grep -Eq '(^|[^[:alnum:]_-])clasp([[:space:]]+[^[:space:];&|]+)*[[:space:]]+(push|deploy|run|run-function|create-deployment|update-deployment)([^[:alnum:]_-]|$)'; then
  block "ห้าม clasp push / deploy / run"
fi
printf '%s' "$cmd" | grep -q 'installHeads' && block "ห้ามรัน installHeads"
printf '%s' "$cmd" | grep -q '\.clasprc' && block "ห้ามแตะไฟล์ล็อกอิน .clasprc.json"
if printf '%s' "$cmd" | grep -Eq '(^|[^[:alnum:]_-])git([[:space:]]+[^[:space:];&|]+)*[[:space:]]+push([[:space:]][^;&|]*)?[[:space:]](-f|--force|--force-with-lease)([=[:space:]]|$)'; then
  block "ห้าม git push แบบ force"
fi
exit 0
