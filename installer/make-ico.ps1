# Genera deck-knj.ico (formato ICO con PNG embebido) desde public/icons/icon-512.png
$png = [IO.File]::ReadAllBytes("$PSScriptRoot\..\public\icons\icon-512.png")
$ms = New-Object IO.MemoryStream
$bw = New-Object IO.BinaryWriter($ms)
$bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]1)
$bw.Write([Byte]0); $bw.Write([Byte]0); $bw.Write([Byte]0); $bw.Write([Byte]0)
$bw.Write([UInt16]1); $bw.Write([UInt16]32)
$bw.Write([UInt32]$png.Length); $bw.Write([UInt32]22)
$bw.Write($png); $bw.Flush()
[IO.File]::WriteAllBytes("$PSScriptRoot\deck-knj.ico", $ms.ToArray())
