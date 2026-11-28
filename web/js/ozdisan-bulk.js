const BOMOzdisanBulk = (() => {
  const cellText = value => String(value ?? '').trim()
  const normalize = value => cellText(value)
    .replace(/ı/g, 'i')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')

  function columns(header = []) {
    const names = header.map(normalize)
    return {
      supplier: names.indexOf('tedarikci'),
      product: names.findIndex(name => ['urun kodu', 'uretici urun kodu'].includes(name)),
      quantity: names.indexOf('siparis adedi'),
      reference: names.findIndex(name => ['musteri referansi', 'musteri referans numarasi'].includes(name)),
    }
  }

  function hasOrderColumns({ supplier, product, quantity }) {
    return supplier >= 0 && product >= 0 && quantity >= 0
  }

  function convert(matrix) {
    const index = columns(matrix[0])
    if (!hasOrderColumns(index)) {
      throw new Error('Tedarikçi, Ürün Kodu ve Sipariş Adedi sütunlarını içeren bir sipariş listesi seçin.')
    }

    const lines = []
    const invalidRows = []
    for (const [rowIndex, row] of matrix.slice(1).entries()) {
      if (!['ozdisan', 'ozdisan elektronik'].includes(normalize(row[index.supplier]))) continue
      const product = cellText(row[index.product])
      const quantity = cellText(row[index.quantity])
      const reference = cellText(row[index.reference])
      const count = Number(quantity)
      if (!product || /['\p{Cc}\p{Zl}\p{Zp}]/u.test(product + reference) ||
          !/^\d+$/.test(quantity) || !Number.isSafeInteger(count) || count < 1) {
        invalidRows.push(rowIndex + 2)
        continue
      }
      lines.push(`${count}'${product}'${reference}`)
    }

    if (invalidRows.length) {
      throw new Error(`Ürün kodu, sipariş adedi veya müşteri referansını kontrol edin. Satırlar: ${invalidRows.join(', ')}.`)
    }
    return { text: lines.join('\n'), count: lines.length }
  }

  async function convertFile(file, { readXlsx, parseCsv }) {
    if (file.size > 15e6) throw new Error('Dosya en fazla 15 MB olabilir.')
    if (/\.(csv|tsv)$/i.test(file.name)) return convert(parseCsv(await file.text()))
    if (!/\.xlsx$/i.test(file.name)) throw new Error('XLSX, CSV veya TSV dosyası seçin.')

    const sheets = (await readXlsx(file)).filter(sheet => hasOrderColumns(columns(sheet.matrix[0])))
    const namedOrderSheet = sheets.find(sheet => normalize(sheet.name) === 'siparis')
    if (namedOrderSheet) return convert(namedOrderSheet.matrix)
    if (sheets.length === 1) return convert(sheets[0].matrix)
    if (!sheets.length) {
      throw new Error('Excel dosyasında Tedarikçi, Ürün Kodu ve Sipariş Adedi sütunlarını içeren bir sayfa bulunamadı.')
    }
    throw new Error('Birden çok sipariş sayfası bulundu. Dönüştürülecek sayfayı ayrı bir dosya olarak kaydedin.')
  }

  return { convert, convertFile }
})()
