/**
 * The Windows PowerShell script that reads the text of PNG images. For each line of its input, an image in base64,
 * it writes a line with a `TextReading` as JSON, and it ends when its input closes. It has no double quote, since Windows would need it escaped on the command line.
 */
export const TEXT_SCRIPT = `
$ErrorActionPreference = 'Stop'
$failure = $null
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
  $null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
  } | Select-Object -First 1
  function Wait-Operation($operation, $type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
    $task.Wait()
    $task.Result
  }
  $english = New-Object Windows.Globalization.Language 'en-US'
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($english)
  if ($null -eq $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
  if ($null -eq $engine) { throw 'Windows has no language with text recognition installed' }
} catch {
  $failure = $_.Exception.Message
}
while ($null -ne ($image = [Console]::In.ReadLine())) {
  try {
    if ($null -ne $failure) { throw $failure }
    $bytes = [Convert]::FromBase64String($image)
    $memory = New-Object System.IO.MemoryStream (, $bytes)
    $stream = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($memory)
    $decoder = Wait-Operation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Wait-Operation ($decoder.GetSoftwareBitmapAsync(
      [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,
      [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Wait-Operation ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $lines = @(foreach ($line in $result.Lines) {
      $top = ($line.Words | ForEach-Object { $_.BoundingRect.Top } | Measure-Object -Minimum).Minimum
      $bottom = ($line.Words | ForEach-Object { $_.BoundingRect.Bottom } | Measure-Object -Maximum).Maximum
      @{ text = $line.Text; top = $top; bottom = $bottom }
    })
    $reading = @{ lines = $lines }
  } catch {
    $reading = @{ error = $_.Exception.Message }
  }
  [Console]::Out.WriteLine((ConvertTo-Json -Compress $reading))
}
`;
