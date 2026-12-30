$p='tests/audit-regressions.test.js'
$s=[System.IO.File]::ReadAllText($p)
$s=$s.Replace('title="Pengaturan & Operasi"','title="Pengaturan &amp; Operasi"')
[System.IO.File]::WriteAllText($p,$s)
