<div align="center">
  <img src="icon.png" alt="notload logo" width="96" height="96" />
  <h1>notload</h1>
  <p>Windows 10/11 ve Apple MacBook (macOS) bilgisayarlar için Tauri v2, Rust ve React tabanlı, yüksek performanslı video ve ses indirme uygulaması.</p>

  <p>
    <a href="https://github.com/notemov/notload/releases/latest">
      <img src="https://img.shields.io/badge/notload%20Kurulum%20(Windows%20.exe)-v2.3.0-6366F1?style=for-the-badge&logo=windows" alt="notload Kurulum Windows" />
    </a>
  </p>
  <p>
    <a href="https://github.com/notemov/notload/releases/latest">
      <img src="https://img.shields.io/badge/notload%20Kurulum%20Apple%20Bilgisayar%20(macOS%20.dmg)-v2.3.0-000000?style=for-the-badge&logo=apple" alt="notload Kurulum Apple MacBook" />
    </a>
  </p>
  <p>
    <a href="https://github.com/notemov/notload/releases/download/v2.1.0/notload-kurulum-mobile.apk">
      <img src="https://img.shields.io/badge/notload%20Kurulum%20Mobile%20(Android%20.apk)-v2.1.0-10B981?style=for-the-badge&logo=android" alt="notload Kurulum Mobile" />
    </a>
  </p>
</div>

---

## Kurulum

### Windows Bilgisayarlar (Windows 10 / 11)

1. [Releases](https://github.com/notemov/notload/releases/latest) sayfasından `notload_2.3.0_x64-setup.exe` dosyasını indirin ve çalıştırın (`yt-dlp` ve `ffmpeg` içine gömülüdür).

### Apple Bilgisayarlar (macOS / MacBook — M1, M2, M3, M4 & Intel)

> **Not:** Bu sürüm yalnızca **Apple bilgisayarlar (MacBook, iMac, Mac mini)** içindir (iPhone/iPad telefonlar için değildir).

1. [Releases](https://github.com/notemov/notload/releases/latest) sayfasından `notload_2.3.0_universal.dmg` dosyasını indirin (tek paket hem **Apple Silicon M1 / M2 / M3 / M4** hem **Intel** MacBook'larda çalışır).
2. `.dmg` dosyasını açıp **notload** uygulamasını **Uygulamalar (Applications)** klasörüne sürükleyin (`yt-dlp` ve `ffmpeg` içine gömülüdür).
3. v2.3.0 paketinde Apple noter onayı eksik. macOS bu paketi engelleyebilir. Bu durumda aşağıdaki kaynaktan derleme adımlarını kullanın veya onaylı sürümü bekleyin.
4. İlk indirmede macOS **İndirilenler** klasörüne erişim izni sorarsa **İzin Ver**'e basın.

### Android Telefonlar (Mobil)

1. [notload-kurulum-mobile.apk](https://github.com/notemov/notload/releases/download/v2.1.0/notload-kurulum-mobile.apk) dosyasını Android telefonunuza indirip kurun.

---

## Özellikler

- **Geniş Platform Desteği:** YouTube, TikTok, Instagram, X, Twitch, Reddit ve `yt-dlp` tarafından desteklenen diğer platformlardan video ve ses indirme.
- **Akıllı Kalite ve FPS Seçimi:** `144p`–`MAKS` (`4K/8K`) çözünürlükler ve bağımsız `Orijinal / 24 / 30 / 60 / 120 FPS` seçimi.
- **Sadece Ses Modu:** `MP3 (320 kbps)`, `M4A (AAC)` ve `WAV (Kayıpsız)` formatlarında kapak görseli ve meta veri gömülü ses indirme.
- **Kesit Alma (Zaman Aralığı):** Çift tutamaçlı görsel zaman kaydırıcısı ile yalnızca istenen saniye aralığını indirme.
- **Canlı Geri Sayım & Kuyruk:** İndirme öncesi tahmini süre, indirme sırasında canlı saniye geri sayımı ve çoklu indirme kuyruğu.

---

## Kaynaktan Derleme

### MacBook (macOS) Üzerinde Derleme

```bash
brew install node rust yt-dlp ffmpeg
git clone https://github.com/notemov/notload.git
cd notload
mkdir -p src-tauri/resources/bin
cp "$(which yt-dlp)" src-tauri/resources/bin/yt-dlp
cp "$(which ffmpeg)" src-tauri/resources/bin/ffmpeg
npm install
npm run tauri build -- --bundles dmg
```

### Mac dağıtımı (bakımcılar)

GitHub Actions için `APPLE_CERTIFICATE` (özel anahtarı içeren Developer ID Application .p12 dosyasının Base64 biçimi), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY` (Developer ID Application sertifikasının tam adı), `APPLE_TEAM_ID`, `APPLE_ID` ve `APPLE_PASSWORD` (uygulamaya özel parola) değerlerini yalnızca Actions Secrets bölümüne ekleyin.

Elle başlatılan derleme varsayılan olarak yerel test paketi üretir. `signed_mac` seçilirse imza ve noter onayı da denenir. Etiketli sürümlerde yalnızca Apple denetimini ve açılış testini geçen DMG yayımlanır.

### Windows Üzerinde Derleme

```powershell
git clone https://github.com/notemov/notload.git
cd notload
npm install
npm run tauri build -- --bundles nsis
```
