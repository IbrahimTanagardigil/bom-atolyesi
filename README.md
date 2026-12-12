# BOM Atölyesi (Yerel)

BOM dosyasını açın, tedarikçi tekliflerini kıyaslayın ve sipariş listesi hazırlayın. Uygulama bilgisayarınızda çalışır. BOM, çalışma dosyaları, şema ve PCB dosyaları tarayıcınızda işlenir.

## Çalıştırma

Python 3.10 veya sonrası gerekir. Uygulama ek Python paketi gerektirmez.

- **Windows** üzerinde `Baslat.cmd` dosyasını açın.
- **Linux ve macOS** üzerinde proje dizininden `python3 run.py` çalıştırın.
- Tarayıcı adresi [http://127.0.0.1:8796/](http://127.0.0.1:8796/). Başka port için `python3 run.py --port 8800` kullanın.

XLSX veya CSV yükleyin. BOM düzenleme, manuel teklif, sipariş tablosu, JSON kayıt ve yeniden açma, Excel/CSV aktarımı ile şema ve PCB görüntüleme tarayıcıdan kullanılabilir.

## Otomatik tedarikçi araması

1. Chrome’da `chrome://extensions` veya Edge’de `edge://extensions` sayfasını açın.
2. Geliştirici modunu açıp **Paketlenmemiş öğe yükle** ile `extension` klasörünü seçin.
3. Uygulama sayfasını yenileyin, tedarikçileri seçin ve **Ürünleri ara** düğmesine basın.

Eklenti tedarikçi sayfalarını tarayıcıda okur. Özdisan SMD direnç aramasında kılıf, direnç değeri ve stok filtreleri kullanılır. MLCC aramasında kapasitans, kılıf, gerilim ve stok filtreleri kullanılır. Gerekli adedi karşılayan stoklar öne gelir. Karşılaştırmada tolerans gösterilir ve daha geniş tolerans teknik teyit gerektirir. Yalnızca stok yoksa veya teknik bilgi eksikse mevcut adayları inceleyebilir ve teklifi elle güncelleyebilirsiniz. Tedarikçi, sayfada giriş veya erişim doğrulaması isteyebilir.

Önceki çalışmanızı farklı bir tarayıcı veya portta açmak için **Çalışmayı JSON kaydet** ve **Çalışma aç** seçeneklerini kullanın.

## Geliştirme

| Konum | İçerik |
| --- | --- |
| `web/index.html`, `web/styles.css` | Uygulama arayüzü |
| `web/js/` | BOM kuralları, arama, karşılaştırma, dosya işlemleri ve PCB görünümü |
| `extension/` | Chromium tabanlı tarayıcılar için tedarikçi bağlantısı |
| `web/vendor/` | PDF.js, yardımcı font ve CMap dosyaları ile fflate |
| `run.py` | Yalnızca yerel adreste çalışan statik sunucu |

Kontrolleri çalıştırmak için uygulama dizininde `python -m unittest discover -s tests` ve `node --test tests/*.test.mjs` kullanın. Geliştirme için Node.js 20 veya sonrası önerilir. Uygulamayı çalıştırmak için Node.js gerekmez. JavaScript dosyaları `index.html` içinde bağımlılık sırasına göre yüklenir.

Sürüm bilgisinin kaynağı `VERSION` dosyasıdır. Değişiklikleri `CHANGELOG.md` dosyasına ekleyin, testleri çalıştırın ve yayın commit’ini `vX.Y.Z` biçiminde etiketleyin. Tarayıcı eklentisi değiştiğinde `extension/manifest.json` içindeki eklenti sürümünü de artırın.

BOM dosyaları ve diğer proje verileri çalışma dizininin dışında saklanabilir. Açık kaynak bağımlılıkların lisansları `THIRD_PARTY_LICENSES.txt` dosyasındadır. Uygulamanın kendi kaynak kodu için ayrı bir lisans seçilmemiştir.
