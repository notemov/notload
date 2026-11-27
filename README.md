<div align="center">
  <img src="icon.png" alt="notload logo" width="96" height="96" />
  <h1>notload</h1>
  <p>Windows 10/11 için Tauri v2, Rust ve React tabanlı koyu temalı, yüksek performanslı video ve ses indirme uygulaması.</p>

  <p>
    <a href="https://github.com/notemov/notload/releases/latest">
      <img src="https://img.shields.io/badge/notload%20Kurulum%20(Windows%20.exe)-v2.1.0-6366F1?style=for-the-badge&logo=windows" alt="notload Kurulum Windows" />
    </a>
  </p>
  <p>
    <a href="https://github.com/notemov/notload/releases/download/v2.1.0/notload-kurulum-mobile.apk">
      <img src="https://img.shields.io/badge/notload%20Kurulum%20Mobile%20(Android%20.apk)-v2.1.0-10B981?style=for-the-badge&logo=android" alt="notload Kurulum Mobile" />
    </a>
  </p>
</div>

---

## Özellikler

- **Geniş Platform Desteği:** YouTube, TikTok, Instagram, X, Twitch, Reddit ve `yt-dlp` tarafından desteklenen diğer platformlardan video ve ses indirme.
- **Akıllı Kalite ve FPS Seçimi:** Kaynağın sunduğu gerçek çözünürlük ve FPS seçeneklerini (`4K • 60 FPS`, `2K • 60 FPS`, `1080p • 60 FPS` vb.) tahmini boyut ve kodek bilgisiyle listeleme.
- **Sadece Ses Modu:** `MP3 (320 kbps)`, `M4A (AAC)` ve `WAV (Kayıpsız)` formatlarında kapak görseli ve meta veri gömülü ses indirme.
- **Kesit Alma (Zaman Aralığı):** Çift tutamaçlı görsel zaman kaydırıcısı ve senkronize Başlangıç/Bitiş kutularıyla videonun yalnızca istenen saniye aralığını indirme.
- **Akıllı Pano & Sürükle-Bırak:** Pencere odaklandığında panodaki linki algılama; tarayıcıdan bağlantı veya `.txt` dosyası sürükleyip bırakarak otomatik analiz başlatma.
- **Canlı Takip & Temiz İptal:** Anlık indirme yüzdesi, hız, kalan süre takibi; iptal edildiğinde alt süreç ağacını (`yt-dlp` / `ffmpeg`) ve yarım kalan `.part` dosyalarını temizleme.
- **Son İndirilenler Geçmişi:** İndirilen dosyaları listeleme, tek tıkla Windows Explorer'da gösterme veya açma.
- **Tek Tıkla Motor Güncelleme:** Başlık çubuğundan `yt-dlp -U` ile indirme motorunu güncelleme.

---

## Kurulum

### Hazır Kurulum Paketi (Windows)

1. [Releases](https://github.com/notemov/notload/releases/latest) sayfasından `notload_1.0.0_x64-setup.exe` dosyasını indirin ve çalıştırın (`yt-dlp` ve `ffmpeg` içine gömülüdür).

### notload Kurulum Mobile (Android)

1. [notload-kurulum-mobile.apk](https://github.com/notemov/notload/releases/download/v2.1.0/notload-kurulum-mobile.apk) dosyasını telefonunuza indirip kurun (`yt-dlp` ve `ffmpeg` gömülüdür).

---

## Kaynaktan Derleme

### Gereksinimler

- [Node.js](https://nodejs.org/) (v18+)
- [Rust & Cargo](https://rustup.rs/)
- `yt-dlp` ve `ffmpeg`

### Adımlar

```powershell
git clone https://github.com/notemov/notload.git
cd notload
npm install
```

Geliştirme modunda çalıştırmak için:

```powershell
npm run tauri dev
```

Windows kurulum `.exe` paketi oluşturmak için:

```powershell
npm run tauri build -- --bundles nsis
```

---

## Teknoloji Yığını

- **Masaüstü Çekirdeği:** Tauri v2 (Rust)
- **Arayüz:** React 18, TypeScript, Vite, Tailwind CSS v4, Lucide React
- **Medya Motoru:** `yt-dlp` & `ffmpeg`
