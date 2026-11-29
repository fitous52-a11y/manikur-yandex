$ErrorActionPreference = 'Stop'

# Initialize YDB with default services and settings using the current yc profile.
# The PIN is read as a SecureString and is not written to the repository.
$ycPath = Join-Path $env:TEMP 'manikur-yandex-yc\bin\yc.exe'
if (-not (Test-Path -LiteralPath $ycPath)) {
    $ycCommand = Get-Command yc.exe -ErrorAction Stop
    $ycPath = $ycCommand.Source
}

$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
if ($nodeCommand) {
    $nodePath = $nodeCommand.Source
} else {
    $bundledNode = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
    if (Test-Path -LiteralPath $bundledNode) {
        $nodePath = $bundledNode
    } else {
        throw 'Node.js was not found. Install Node.js or use the bundled Codex runtime.'
    }
}

$functionDirectory = Join-Path $PSScriptRoot 'function'
$securePin = Read-Host 'Enter a 6-8 digit master PIN (input is hidden)' -AsSecureString
$pinPointer = [IntPtr]::Zero

try {
    $pinPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePin)
    $env:INITIAL_MASTER_PIN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pinPointer)
    if ($env:INITIAL_MASTER_PIN -notmatch '^\d{6,8}$') {
        throw 'PIN must contain 6 to 8 digits.'
    }

    $tokenOutput = & $ycPath iam create-token
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not get a temporary token from Yandex Cloud CLI.'
    }
    $env:YDB_ACCESS_TOKEN_CREDENTIALS = ($tokenOutput -join "`n").Trim()
    if ([string]::IsNullOrWhiteSpace($env:YDB_ACCESS_TOKEN_CREDENTIALS)) {
        throw 'Yandex Cloud CLI returned an empty token.'
    }

    $env:ENDPOINT = 'grpcs://ydb.serverless.yandexcloud.net:2135'
    $env:DATABASE = '/ru-central1/b1gfoosu720vranirkep/etn2edhp1j5ccbqleh82'
    Push-Location $functionDirectory
    try {
        & $nodePath seed.js
        if ($LASTEXITCODE -ne 0) {
            throw 'Database seeding failed.'
        }
    }
    finally {
        Pop-Location
    }
}
finally {
    Remove-Item Env:INITIAL_MASTER_PIN, Env:YDB_ACCESS_TOKEN_CREDENTIALS, Env:ENDPOINT, Env:DATABASE -ErrorAction SilentlyContinue
    if ($pinPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pinPointer)
    }
    if ($securePin) {
        $securePin.Dispose()
    }
}
