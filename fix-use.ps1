$files = @('companies/companies-page','projects/projects-page','repair/repair-page','jobs/jobs-page','disputes/disputes-page')
foreach ($n in $files) {
  $p = "superadmin/src/app/features/admin/pages/$n.scss"
  $c = Get-Content $p -Raw
  $needle = "@use '../shared/shared';"
  $first = $c.IndexOf($needle)
  $second = $c.IndexOf($needle, $first + 1)
  if ($second -ge 0) { $c = $c.Remove($second, $needle.Length + 2) }
  Set-Content -Path $p -Value $c -Encoding UTF8 -NoNewline
  $c2 = Get-Content $p -Raw
  $useCount = [regex]::Matches($c2, [regex]::Escape($needle)).Count
  Write-Output "$n use=$useCount len=$($c2.Length)"
}
