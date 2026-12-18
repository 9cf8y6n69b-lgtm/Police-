# Teem Leo Bot

## التشغيل (Node 18 أو أحدث)
1. انسخ `.env.example` الى `.env` وعبّي: التوكن، ايدي حسابك، روم النسخ الاحتياطي، كلمة مرور اللوحة
2. `npm install` ثم `npm start`
3. Developer Portal: فعّل Server Members + Message Content + Presence غير لازم
4. اعط البوت Administrator، ورتبته لازم تكون فوق الرتب اللي يتحكم فيها
5. اللوحة: http://localhost:3000 (او البورت اللي حطيته)

## ايموجيات البوت (الازرار والنجاح)
ارفعها في Developer Portal > Applications > Emojis بهذي الاسماء بالضبط:
success, claim, close, rename, summon, transfer, transcript, ticket, accept, decline, color, role
اللي ما ترفعه ينعرض الزر بنص بدون ايموجي.

## البداية السريعة
- `!help` كل الاوامر
- `!setlog all #روم` ثم `!setlog list` لانواع اللوقات
- `!setwelcome #روم` و `!testwelcome` و `!welcomepos x y قطر`
- `!setblacklist` و `!setprison #فويس` (يجهزون الرتب والرومات)
- رتب الالوان: سمّها 1..15 ولونها ثم `!colors`
- التكت: `!ticketset requests #روم` ثم `!ticketcat add ...` ثم `!ticketpanel`
- `!rules` ارسال القوانين بصورك

## إضافات Teem Leo
- `!rr add <ايدي الرسالة> <ايموجي> <رتبة>` رتب بالرياكشن، `!rr remove`، `!rr list`
- `!top` / `!topchat` / `!topvoice` توب الشات والفويس
- `!button` تصميم إمبد/صورة + زر (رابط أو رتبة أو رد)
- `!mute` `!unmute` `!nuke` `!lockall` `!unlockall` `!hideall` `!showall` `!createroles a, b, c`
- `!nukeall` حذف كل الرومات والرتب (للمالك 1345715711095472280 فقط، مع تأكيد)
- الداشبورد: صفحة Teem Leo (رتب الرياكشن، إمبد + زر، التوب)
- الايموجيات الجديدة tl_*.png ترتفع تلقائياً وتنحذف القديمة w_*
- مهم: فعّل Message Reactions من الإنتنتس إن لزم، ورتبة البوت فوق الرتب اللي يتحكم فيها
