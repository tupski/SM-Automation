[CmdletBinding()]
param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]] $AppArguments
)

$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$npmCommand = Get-Command 'npm.cmd' -CommandType Application -ErrorAction Stop
$environmentNames = @('ELECTRON_RUN_AS_NODE', 'ELECTRON_NO_ATTACH_CONSOLE')
$savedEnvironment = @{}

foreach ($name in $environmentNames) {
    $item = Get-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue
    if ($null -ne $item) {
        $savedEnvironment[$name] = $item.Value
    }
}

Push-Location -LiteralPath $projectRoot
try {
    foreach ($name in $environmentNames) {
        Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue
    }

    & $npmCommand.Source start -- @AppArguments
    $appExitCode = $LASTEXITCODE
}
finally {
    foreach ($name in $environmentNames) {
        Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue
        if ($savedEnvironment.ContainsKey($name)) {
            Set-Item -LiteralPath "Env:$name" -Value $savedEnvironment[$name]
        }
    }
    Pop-Location
}

exit $appExitCode
