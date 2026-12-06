# Rotary Sürdürülebilirlik Atölyesi – canlı katılım uygulaması

Kahoot benzeri, kendi sunucunuzda çalışan uygulama. Katılımcı sınırı yok, süre sınırı yok.

- Katılımcılar: `https://rotary-atolye.onrender.com` (QR kod bu adrese götürür)
- Sunucu (sunum) ekranı: `https://rotary-atolye.onrender.com/sunucu`

## Render'a yükleme (yaklaşık 10 dakika)

1. github.com'da ücretsiz hesap açın, "New repository" ile `rotary-atolye` adlı boş bir depo oluşturun.
2. Bu klasördeki dosyaları depoya yükleyin (depo sayfasında "Add file > Upload files"; `node_modules` klasörü yok, gerekmiyor).
3. render.com'da hesap açın (GitHub ile giriş yapabilirsiniz). "New +" > "Web Service" > GitHub deponuzu seçin.
4. Ayarlar:
   - Name: `rotary-atolye` (adres rotary-atolye.onrender.com olur; alınmışsa Render sonuna ek yapar, o zaman o adresi kullanın)
   - Runtime: Node
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance Type: Free
5. "Environment Variables" bölümünde `HOST_PASSWORD` adıyla kendi sunucu şifrenizi yazın (varsayılan `rotary2026` tahmin edilebilir, mutlaka değiştirin).
6. "Create Web Service" deyin. Birkaç dakika sonra adres yayına girer.

## Atölye günü

1. Etkinlikten en geç 10 dakika önce `/sunucu` adresini açın, şifreyi girin. (Ücretsiz Render, 15 dakika kullanılmayınca uyur; ilk açılış 1 dakika sürebilir.)
2. Ekranda QR kod ve 4 haneli kod görünür. Katılımcılar QR'ı okutur, takma ad yazar.
3. "Soruları başlat" > her soruda "Yanıtları göster" > "Sonraki soru".
4. Sonunda endeks ekranda görünür. "Yanıtları indir" ve "Özeti indir" ile iki CSV dosyası alın.
5. Dosyaları kaydettikten sonra "Yeni oturum"u kullanın. Veriler sunucu belleğinde tutulur; sunucu yeniden başlarsa silinir, bu yüzden dosyaları mutlaka indirin.

## Notlar

- Sunum ekranı yenilenirse oturum kaybolmaz (aynı tarayıcıda otomatik devam eder). Katılımcı telefonları da yenilenince aynı takma adla devam eder.
- Puan anahtarı yalnızca sunucuda (`questions.json`) durur, telefonlara gönderilmez. Hız puanı yoktur.
- Endeks: toplam puan ÷ (katılımcı × 40) × 100. Yalnızca 10 soruyu da yanıtlayanlar hesaba katılır.
- CSV dosyaları noktalı virgülle ayrılır ve Excel'de Türkçe karakterlerle açılır.
- Önemli gün için güvence isterseniz Render'da bir aylığına "Starter" planı (uyumaz) seçebilirsiniz.
- Bilgisayarınızda denemek için: `npm install`, ardından `npm start`, sonra tarayıcıda `http://localhost:3000/sunucu`.
