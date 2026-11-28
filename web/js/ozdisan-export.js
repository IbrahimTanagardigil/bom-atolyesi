{
  const dialog = $('ozdisanBulkDialog')
  const input = $('ozdisanBulkInput')
  const status = $('ozdisanBulkStatus')
  const output = $('ozdisanBulkText')
  const help = $('ozdisanBulkHelp')
  const copy = $('ozdisanBulkCopy')
  const save = $('ozdisanBulkDownload')
  let generation = 0

  function showOutput(message, text = '') {
    status.textContent = message
    output.value = text
    output.hidden = help.hidden = copy.disabled = save.disabled = !text
  }

  function showConversion(result, source) {
    const message = result.count
      ? `${source} · ${result.count} Özdisan satırı hazır.`
      : `${source} · Özdisan sipariş satırı bulunamadı.`
    showOutput(message, result.text)
  }

  $('ozdisanBulkBtn').onclick = () => {
    generation++
    input.value = ''
    try {
      showConversion(BOMOzdisanBulk.convert(orderTableMatrix()), 'Görünen sipariş tablosu')
    } catch (error) {
      showOutput(error.message)
    }
    dialog.showModal()
  }

  input.onchange = async () => {
    const file = input.files[0]
    if (!file) return
    const request = ++generation
    showOutput('Sipariş listesi okunuyor…')
    try {
      const result = await BOMOzdisanBulk.convertFile(file, { readXlsx: F.readXLSX, parseCsv: B.parseCSV })
      if (dialog.open && request === generation) showConversion(result, file.name)
    } catch (error) {
      if (dialog.open && request === generation) showOutput(error.message)
    } finally {
      if (request === generation) input.value = ''
    }
  }

  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(output.value)
      toast('Özdisan toplu ekleme metni kopyalandı.')
    } catch {
      toast('Panoya erişilemedi. Metni TXT olarak indirebilirsiniz.')
    }
  }

  save.onclick = () => download(
    new Blob([output.value], { type: 'text/plain;charset=utf-8' }),
    'Ozdisan_Toplu_Ekleme.txt'
  )
}
