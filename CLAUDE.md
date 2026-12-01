# n3-phonebook — หน้า LIFF ของบอท N3 Connect (GitHub Pages · repo สาธารณะ)

| หน้า | แชตเจ้าของ | ข้อมูลจาก |
|---|---|---|
| index.html (สมุดโทร) | สมุดโทร | 20_Liff `liffPhonebook` |
| wx.html (แผนที่อากาศ) | พื้นที่/อากาศ | 20_Liff `op:'wxmap'` |
| news.html (ข่าว) | ข่าว | 20_Liff `op:'news'` |

## กติกา
- **repo นี้เปิดสาธารณะ** — ห้ามรายชื่อ เบอร์ รหัสพนักงาน token LIFF/Channel secret ในไฟล์ (ข้อมูลมาจาก API หลัง verify token เท่านั้น · LIFF ID / Channel ID ใส่ได้)
- ข้อความจาก API แสดงด้วย `x-text` / `textContent` เท่านั้น · ห้าม `innerHTML` `x-html` `document.write`
- สคริปต์จาก CDN: ล็อกเวอร์ชันเต็ม + `integrity` (SRI) + `crossorigin` · อัปเวอร์ชันต้องเปลี่ยน URL + SRI คู่กัน
- ลิงก์ภายนอกรับเฉพาะ `https://` · เปิดด้วย `liff.openWindow({external:true})` · ห้าม `javascript:`
- แก้เฉพาะหน้าของแชตตัวเอง · แก้น้อยที่สุด · ก่อน commit: `node .ci/check.js <ไฟล์ที่แก้>`
- commit แล้ว **ผู้ใช้ `git push` เอง** · Pages ขึ้นเองภายใน ~1 นาที
- คิวงาน/สถานะสดอยู่ในบอร์ด claude.ai `claude/pm-status.md` ไม่อยู่ใน repo — ไม่แน่ใจให้ถามผู้ใช้
