# 🎫 Ticket Bot (discord.js v14 + MongoDB + Web Dashboard)

Discord sunucun için tam teşekküllü bir Ticket Bot: modern web paneli, reopen (yeniden aç), tag sistemi, özel alanlar (custom fields), hızlı yanıtlar, güvenli transcript ve gelişmiş loglama. Node.js + discord.js v14 + MongoDB üzerinde çalışır, Express tabanlı bir dashboard ile yönetilir.

## 🚀 Özellikler

- Slash komutları (v14) ve butonlar
- Ticket paneli (select menu + modal)
- Reopen (unclose): kapalı ticket’ı geri aç
- Lock/Unlock, Rename, Add/Remove user, Priority
- Tags: add/remove/list/clear
- Quick Replies: hazır mesaj şablonları
- Transcript: HTML transcript oluşturma, log kanalına ek, DM opsiyonlu
- Kapanınca silme yerine arşiv kategorisine taşıma seçeneği
- Otomatik kapanış (inaktivite süresine göre)
- Cooldown ve birden fazla açık ticket kuralı
- Web Dashboard:
  - Sunucu ayarları (log, kapalı kategori, cooldown, auto close, archive, DM transcripts)
  - Departman yönetimi (rol, kategori, emoji, açıklama, custom fields)
  - Ticket listesi, filtreler, lock/unlock/close/reopen, tags yönetimi
  - Panel gönderimi
  - Quick replies yönetimi
- MongoDB ile kalıcı veritabanı
- Hata dayanıklılığı: log/transcript gönderimlerindeki hatalara karşı fallback

---

## 🧰 Gereksinimler

- Node.js 18.17+ (LTS önerilir)
- MongoDB (Atlas veya local)

---

## ⚙️ Kurulum

1) Depoyu klonla
```bash
git clone https://github.com/twnx10/ticket-web.git
cd ticket-web
```

2) Bağımlılıkları yükle
```bash
npm install
```

3) .env dosyanı doldur

4) Slash komutlarını yükle
- Geliştirme sırasında hızlı olsun istiyorsan .env’de GUILD_ID doldur.
```bash
npm run deploy
```

5) Botu başlat
```bash
npm start
```

6) Web panel
- http://localhost:3000 adresine git
- Discord ile giriş yap
- Botun bulunduğu ve yönetebildiğin sunucularda dashboard’u kullan

7) Discord içinde ilk yapılandırma
- Departman ekle
  - Komutla: /ticket department add ...
  - Veya dashboard’dan “Departmanlar” bölümünden
- Ticket panelini gönder: /ticket panel channel:#kanal
- Ayarlar:
  - /ticket settings set-log #log
  - /ticket settings set-closed-category #arsiv
  - /ticket settings archive true (kapatınca silme yerine arşivle)

---

## 🧩 Komutlar

- /ticket open department:<key|ad> [reason] — Ticket aç
- /ticket close [delete:true/false] — Ticket kapat (delete verilmezse ayarı kullanır; arşiv/ sil)
- /ticket reopen — Kapalı ticket’ı yeniden aç
- /ticket lock — Ticketı kilitle (sahip yazamaz)
- /ticket unlock — Kilidi kaldır
- /ticket add @kullanıcı — Ticket’a kullanıcı ekle
- /ticket remove @kullanıcı — Ticket’tan kullanıcıyı çıkar
- /ticket rename <yeni-ad> — Kanal adını güncelle (prefix korunur)
- /ticket priority <low|normal|high|urgent> — Öncelik ayarla

Tag yönetimi:
- /ticket tag add <name>
- /ticket tag remove <name>
- /ticket tag clear
- /ticket tag list

Hızlı yanıt:
- /ticket reply <key> — Quick reply içeriklerini kanala gönder

Departman yönetimi:
- /ticket department add key name support_role category [emoji] [description]
- /ticket department remove key
- /ticket department list

Sunucu ayarları:
- /ticket settings set-log #channel
- /ticket settings set-closed-category #category
- /ticket settings set-cooldown 5m | 0
- /ticket settings set-auto-close 48h | 0
- /ticket settings allow-multiple true|false
- /ticket settings dm-transcripts true|false
- /ticket settings archive true|false
- /ticket settings quickreply-add key title content
- /ticket settings quickreply-remove key
- /ticket settings quickreply-list

Notlar:
- Kapatırken arşivlemek için closedCategory ve archive ayarlanmalı.
- Reopen: Arşivdeki kanalı geri taşır. Kanal silinmişse DB’deki bilgilerle yeniden oluşturur.

---

## 🖥️ Web Dashboard

- Discord OAuth2 ile giriş
- Sunucu seçimi (Manage Guild/Administrator yetkin olan)
- Ayarlar:
  - Log kanalı, kapalı kategori, cooldown, auto close, archive, DM transcripts, quick replies
- Departmanlar:
  - Ekle/Sil
  - Custom fields: reason’a ek olarak 4 adede kadar input alanı (short/paragraph, required, max length)
- Ticketlar:
  - Listele ve filtrele (status, tag, ownerId)
  - Lock/Unlock/Close/Reopen
  - Tag ekle/çıkar
  - Kanala git bağlantıları
- Panel gönder: Seçili metin kanalına menülü ticket paneli gönder

Giriş: http://localhost:3000

---

## 🛠️ Sorun Giderme

- Slash komutları görünmüyor:
  - npm run deploy çalıştırıldı mı?
  - GUILD_ID ile tek sunucuya deploy ettin mi? Global deploy 1 saat sürebilir.
  - Botun permissions ve intents ayarlı mı?

- Log mesajı/transcript gitmiyor:
  - /ticket settings set-log ile log kanalı ayarlı mı?
  - Botun Embed Links ve Attach Files yetkileri var mı?
  - Transcript çok büyük olabilir: kodda boyut kontrolü var, yine de logda “eklenemedi” notu görünebilir.

- Reopen çalışmıyor:
  - Kategori/izinler uygun mu?
  - Kanal silindiyse bot yeniden oluşturur; Manage Channels yetkisi gerektiğini unutma.

- Otomatik kapanış çalışmıyor:
  - Message Content intent açık mı?
  - Botun messageCreate event’i alabilmesi için gerekli izinler mevcut mu?

- Dashboard giriş olmuyor:
  - OAUTH_CALLBACK_URL, CLIENT_ID, CLIENT_SECRET doğru mu?
  - Redirect URI Developer Portal’da eklendi mi?

---

## 🧑‍💻 Geliştirme

- Başlat: npm run dev (nodemon ile)
- Komut eklerken src/commands/ticket.js ve src/events/interactionCreate.js içinde aynı komut adına dikkat et
- UI için Tailwind + DaisyUI CDN kullanılıyor
- PM2 ile servis olarak çalıştırma (opsiyonel):
```bash
npm i -g pm2
pm2 start "npm start" --name ticket-web
pm2 save
```

---

## 📁 Proje Yapısı

```
.
├─ src/
│  ├─ commands/
│  │  └─ ticket.js
│  ├─ events/
│  │  ├─ interactionCreate.js
│  │  ├─ messageCreate.js
│  │  └─ ready.js
│  ├─ lib/
│  │  ├─ db.js
│  │  ├─ tickets.js
│  │  └─ transcript.js
│  ├─ models/
│  │  ├─ Counter.js
│  │  ├─ Department.js
│  │  ├─ GuildConfig.js
│  │  └─ Ticket.js
│  ├─ web/
│  │  ├─ server.js
│  │  └─ views/
│  │     ├─ dashboard.ejs
│  │     └─ home.ejs
│  ├─ deploy-commands.js
│  └─ index.js
├─ package.json
├─ .env
└─ README.md
```

## 📷 Görsel

![gorsel](https://media.discordapp.net/attachments/1406643541580714054/1411648662328574054/Screenshot_1.png?ex=68b56bc4&is=68b41a44&hm=67ecbd66b230633bb5748d1476794bf1aae2141036222c62ac802b39846c4933&=&format=webp&quality=lossless&width=1673&height=864)
![gorsel](https://media.discordapp.net/attachments/1406643541580714054/1411648662714716220/Screenshot_2.png?ex=68b56bc4&is=68b41a44&hm=4bc99835eb2d6c330dee778985e434038fde4e75754060124676ed2da755ad54&=&format=webp&quality=lossless&width=1675&height=864)
![gorsel](https://media.discordapp.net/attachments/1406643541580714054/1411648663112912996/Screenshot_3.png?ex=68b56bc4&is=68b41a44&hm=15af273bc21da863d83f20ca2d1e4dd979e3664f76114c14e645b36e61b6835f&=&format=webp&quality=lossless&width=1675&height=864)
![gorsel](https://media.discordapp.net/attachments/1406643541580714054/1411648663477944420/Screenshot_4.png?ex=68b56bc4&is=68b41a44&hm=101f5e5c281b1ff98234aa56453ed8e36093a120060012ea1b769900cae47af7&=&format=webp&quality=lossless&width=1668&height=864)
