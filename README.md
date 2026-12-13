# Atles Textile — sayt

Oddiy HTML/CSS/JS sayt. Uni build qilish shart emas. Kontakt formasi arizalarni Telegram botga yuboradi.

## 1. Telegram bot tayyorlash

1. Telegram'da **@BotFather** → `/newbot` buyrug'ini bering. Bot nomini kiriting va **token**ni nusxalab oling.
2. Arizalar keladigan joyni tanlang:
   - **Shaxsiy chat:** botingizga `/start` yozing.
   - **Guruh:** botni guruhga qo'shing va guruhga istalgan xabar yozing.
3. Brauzerda `https://api.telegram.org/bot<TOKEN>/getUpdates` manzilini oching va `"chat":{"id": ...}` qiymatini toping. Bu **chat_id**. Guruh id'si `-100...` bilan boshlanadi.

## 2a. PHP hosting (cPanel yoki oddiy hosting)

1. Barcha fayllarni `public_html` papkasiga yuklang. `server.js` kerak emas.
2. `api/config.example.php` faylidan nusxa olib, nomini `api/config.php` qiling. Ichiga token va chat_id ni yozing.
3. Tayyor. Forma `api/send.php` ga murojaat qiladi. `api/.htaccess` esa `config.php` ni tashqaridan ochishni bloklaydi.

> Nginx + PHP-FPM ishlatilsa, `.htaccess` ishlamaydi. Uning o'rniga nginx sozlamasiga quyidagini qo'shing:
> `location = /api/config.php { deny all; }`

## 2b. VPS (Node.js, PHP'siz)

```bash
# serverda (Node 18+)
cd /var/www/atles
TELEGRAM_BOT_TOKEN="123:AA..." TELEGRAM_CHAT_ID="-100123456" PORT=3000 node server.js
# doimiy ishlashi uchun: pm2 start server.js --name atles  (env bilan)
```

Nginx sozlamasi (domen + HTTPS):

```nginx
server {
  server_name atles.uz www.atles.uz;
  location / { proxy_pass http://127.0.0.1:3000; proxy_set_header X-Forwarded-For $remote_addr; }
}
```

So'ngra HTTPS sertifikatini oling: `certbot --nginx -d atles.uz -d www.atles.uz`.

## Xavfsizlik

- Tokenni hech qachon `app.js` yoki boshqa ochiq faylga yozmang.
- `api/config.php` ni git'ga qo'shmang.
- Spamga qarshi himoya: yashirin "honeypot" maydon va bitta IP'dan 20 soniyada 1 ta xabar cheklovi.

## Rang tanlash bo'limi: yangi mahsulot rasmi qo'shish

Har bir rasm uchun kiyim maskasi kerak (`assets/pN-mask.png`). Maskani Mac'da shunday yasaysiz:

```bash
swift tools/makemask.swift assets/p9.jpg assets/p9-mask.png
```

Keyin `app.js` dagi `PRODUCTS` va `STUDIO` ro'yxatlariga yangi mahsulotni qo'shing. Eng yaxshi natija oddiy, bir xil rangli fonda olingan rasmlarda chiqadi.
