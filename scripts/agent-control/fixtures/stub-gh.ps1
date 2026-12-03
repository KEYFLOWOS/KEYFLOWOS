# Test stub for `gh`, used by the worker proofs (tests/worker*.spec.mjs and
# tests/windows/worker-*.spec.mjs) so the worker's real tick can run against a
# recorded control channel with no network.
#
#   auth status                        -> exit 0
#   issue view <n> ... --json comments -> the comments of control-room issue <n>:
#       $env:KF_STUB_COMMENTS_<n> when set (one file per issue);
#       otherwise $env:KF_STUB_COMMENTS for the active issue (the last entry
#       of ../control-room.json) and for any issue outside the ledger, and an
#       empty list for an earlier ledger issue, so a single recorded channel
#       is not read twice. Without a ledger file, $env:KF_STUB_COMMENTS for all.
#       An issue listed in $env:KF_STUB_UNREADABLE (comma-separated) exits 1.
#       Each view appends the issue number as one line to $env:KF_STUB_GH_VIEW_LOG
#       when that is set.
#   issue comment ... --body-file <f>  -> appends {args, body} as one JSON line
#                                         to $env:KF_STUB_GH_LOG
# Anything else exits 9, so an unexpected call is visible rather than silent.

$a = @($args)
if ($a[0] -eq 'auth') { exit 0 }
if ($a[0] -eq 'issue' -and $a[1] -eq 'view') {
  $n = [string]$a[2]
  if ($env:KF_STUB_GH_VIEW_LOG) { Add-Content -Path $env:KF_STUB_GH_VIEW_LOG -Value $n -Encoding utf8 }
  if ($env:KF_STUB_UNREADABLE -and (@($env:KF_STUB_UNREADABLE -split ',' | ForEach-Object { $_.Trim() }) -contains $n)) {
    [Console]::Error.WriteLine("HTTP 502: issue $n unreadable (stub)")
    exit 1
  }
  $own = [Environment]::GetEnvironmentVariable("KF_STUB_COMMENTS_$n")
  if ($own) { Get-Content -Path $own -Raw; exit 0 }
  $ledgerFile = Join-Path (Join-Path $PSScriptRoot '..') 'control-room.json'
  if (Test-Path $ledgerFile) {
    $ledger = @((Get-Content -Path $ledgerFile -Raw | ConvertFrom-Json).ledger | ForEach-Object { [string]$_ })
    if (($ledger -contains $n) -and ($n -ne $ledger[-1])) { '{"comments":[]}'; exit 0 }
  }
  Get-Content -Path $env:KF_STUB_COMMENTS -Raw
  exit 0
}
if ($a[0] -eq 'issue' -and $a[1] -eq 'comment') {
  $i = [array]::IndexOf($a, '--body-file')
  # ReadAllText, not Get-Content: 5.1 serializes Get-Content's PS metadata too.
  $body = [System.IO.File]::ReadAllText($a[$i + 1])
  Add-Content -Path $env:KF_STUB_GH_LOG -Value (@{ args = ($a -join ' '); body = $body } | ConvertTo-Json -Compress) -Encoding utf8
  exit 0
}
exit 9
