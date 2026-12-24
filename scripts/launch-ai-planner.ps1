param(
  [int]$Port = 3100,
  [string]$Branch = "main",
  [switch]$SkipBrowser
)

$ErrorActionPreference = "Continue"
$RepoDir = Split-Path -Parent $PSScriptRoot
$StateDir = Join-Path $env:LOCALAPPDATA "AI-Planner"
$LogFile = Join-Path $StateDir "launcher.log"
$ServerOutLog = Join-Path $StateDir "server.log"
$ServerErrLog = Join-Path $StateDir "server-err.log"
$ProfileDir = Join-Path $StateDir "browser-profile"
$BuildStampFile = Join-Path $RepoDir ".next\.ai-planner-build-sha"
$Url = "http://127.0.0.1:$Port"

if (-not (Test-Path $StateDir)) {
  New-Item -ItemType Directory -Path $StateDir -Force | Out-Null
}

function Write-LauncherLog {
  param([string]$Message)
  try {
    $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    Add-Content -Path $LogFile -Value "[$ts] $Message" -Encoding UTF8
  } catch {
  }
}

function Test-ServerReady {
  try {
    $req = [System.Net.HttpWebRequest]::Create("$Url/api/settings")
    $req.Method = "GET"
    $req.Timeout = 800
    $req.ReadWriteTimeout = 800
    $res = $req.GetResponse()
    $res.Close()
    return $true
  } catch {
    return $false
  }
}

function Find-AppBrowser {
  $candidates = @(
    (Join-Path $env:ProgramFiles "Google\Chrome\Application\chrome.exe"),
    (Join-Path ${env:ProgramFiles(x86)} "Google\Chrome\Application\chrome.exe"),
    (Join-Path $env:LOCALAPPDATA "Google\Chrome\Application\chrome.exe"),
    (Join-Path ${env:ProgramFiles(x86)} "Microsoft\Edge\Application\msedge.exe"),
    (Join-Path $env:ProgramFiles "Microsoft\Edge\Application\msedge.exe")
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path $c)) {
      return $c
    }
  }
  return $null
}

function Open-AppWindow {
  param([string]$BrowserExe)
  if (-not (Test-Path $ProfileDir)) {
    New-Item -ItemType Directory -Path $ProfileDir -Force | Out-Null
  }
  $args = @(
    "--user-data-dir=`"$ProfileDir`"",
    "--app=$Url",
    "--disable-features=Translate",
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1360,860"
  )
  return Start-Process -FilePath $BrowserExe -ArgumentList $args -PassThru
}

# Lazy dark progress dialog (only shown when pull/install/build is actually needed)
$script:ProgressForm = $null
$script:ProgressLabel = $null

function Ensure-ProgressWindow {
  param([string]$InitialText)
  if ($script:ProgressForm -ne $null) {
    Set-ProgressStatus $InitialText
    return
  }
  try {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    [System.Windows.Forms.Application]::EnableVisualStyles()

    $form = New-Object System.Windows.Forms.Form
    $form.Text = "AI-Planner"
    $form.Size = New-Object System.Drawing.Size(390, 128)
    $form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
    $form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
    $form.MaximizeBox = $false
    $form.MinimizeBox = $false
    $form.ControlBox = $false
    $form.TopMost = $true
    $form.BackColor = [System.Drawing.Color]::FromArgb(17, 19, 23)

    $title = New-Object System.Windows.Forms.Label
    $title.Text = "AI-Planner"
    $title.Font = New-Object System.Drawing.Font("Segoe UI", 12, [System.Drawing.FontStyle]::Bold)
    $title.ForeColor = [System.Drawing.Color]::FromArgb(249, 115, 22)
    $title.Location = New-Object System.Drawing.Point(20, 16)
    $title.Size = New-Object System.Drawing.Size(340, 24)
    $form.Controls.Add($title)

    $label = New-Object System.Windows.Forms.Label
    $label.Text = $InitialText
    $label.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Regular)
    $label.ForeColor = [System.Drawing.Color]::FromArgb(229, 231, 235)
    $label.Location = New-Object System.Drawing.Point(20, 44)
    $label.Size = New-Object System.Drawing.Size(340, 22)
    $form.Controls.Add($label)

    $bar = New-Object System.Windows.Forms.ProgressBar
    $bar.Style = [System.Windows.Forms.ProgressBarStyle]::Marquee
    $bar.MarqueeAnimationSpeed = 28
    $bar.Location = New-Object System.Drawing.Point(20, 72)
    $bar.Size = New-Object System.Drawing.Size(340, 10)
    $form.Controls.Add($bar)

    $script:ProgressForm = $form
    $script:ProgressLabel = $label
    $form.Show()
    [System.Windows.Forms.Application]::DoEvents()
  } catch {
    Write-LauncherLog "Progress window unavailable: $($_.Exception.Message)"
  }
}

function Set-ProgressStatus {
  param([string]$Text)
  Write-LauncherLog $Text
  if ($script:ProgressLabel -ne $null) {
    $script:ProgressLabel.Text = $Text
    [System.Windows.Forms.Application]::DoEvents()
  }
}

function Close-ProgressWindow {
  if ($script:ProgressForm -ne $null) {
    try {
      $script:ProgressForm.Close()
      $script:ProgressForm.Dispose()
    } catch {
    }
    $script:ProgressForm = $null
    $script:ProgressLabel = $null
  }
}

function Show-ErrorDialog {
  param([string]$Message)
  Close-ProgressWindow
  Write-LauncherLog "ERROR: $Message"
  try {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show(
      "$Message`n`nLog: $LogFile",
      "AI-Planner",
      [System.Windows.Forms.MessageBoxButtons]::OK,
      [System.Windows.Forms.MessageBoxIcon]::Error
    ) | Out-Null
  } catch {
  }
}

function Invoke-HiddenCommand {
  param(
    [string]$FilePath,
    [string]$Arguments,
    [string]$WorkingDirectory,
    [int]$TimeoutMs = 0,
    [hashtable]$ExtraEnv = @{}
  )
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $FilePath
  $psi.Arguments = $Arguments
  $psi.WorkingDirectory = $WorkingDirectory
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  foreach ($k in $ExtraEnv.Keys) {
    $psi.EnvironmentVariables[$k] = $ExtraEnv[$k]
  }

  $proc = New-Object System.Diagnostics.Process
  $proc.StartInfo = $psi
  $null = $proc.Start()
  $outTask = $proc.StandardOutput.ReadToEndAsync()
  $errTask = $proc.StandardError.ReadToEndAsync()

  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  while (-not $proc.HasExited) {
    if ($script:ProgressForm -ne $null) {
      [System.Windows.Forms.Application]::DoEvents()
    }
    if ($TimeoutMs -gt 0 -and $sw.ElapsedMilliseconds -ge $TimeoutMs) {
      try {
        & taskkill /PID $proc.Id /T /F 2>$null | Out-Null
      } catch {
      }
      return @{ ExitCode = -1; TimedOut = $true; Output = ""; Error = "Timed out" }
    }
    Start-Sleep -Milliseconds 100
  }
  $proc.WaitForExit()
  $stdout = $outTask.GetAwaiter().GetResult()
  $stderr = $errTask.GetAwaiter().GetResult()
  return @{
    ExitCode = $proc.ExitCode
    TimedOut = $false
    Output = $stdout
    Error = $stderr
  }
}

function Stop-ProcessTree {
  param([int]$ProcessId)
  if ($ProcessId -le 0) { return }
  try {
    & taskkill /PID $ProcessId /T /F 2>$null | Out-Null
  } catch {
  }
}

Write-LauncherLog "=== Launcher started (Repo=$RepoDir, Port=$Port, Branch=$Branch) ==="

# If server is already running on the target port, just open the App Mode window and leave it alive
if (Test-ServerReady) {
  Write-LauncherLog "Server already running at $Url; opening app window only."
  if (-not $SkipBrowser) {
    $browserExe = Find-AppBrowser
    if ($browserExe) {
      Open-AppWindow -BrowserExe $browserExe | Out-Null
    } else {
      Start-Process $Url | Out-Null
    }
  }
  exit 0
}

# Verify node and git availability
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Show-ErrorDialog "Node.js tidak ditemukan di PATH. Pastikan Node.js sudah terinstall."
  exit 1
}
$gitCmd = Get-Command git -ErrorAction SilentlyContinue

# Step 1: Fast offline-safe update check (3 second timeout)
if ($gitCmd) {
  $fetchRes = Invoke-HiddenCommand -FilePath $gitCmd.Source -Arguments "fetch --quiet origin $Branch" -WorkingDirectory $RepoDir -TimeoutMs 3000 -ExtraEnv @{ GIT_TERMINAL_PROMPT = "0" }
  if ($fetchRes.TimedOut -or $fetchRes.ExitCode -ne 0) {
    Write-LauncherLog "Update check skipped (offline or timeout)."
  } else {
    $curBranchRes = Invoke-HiddenCommand -FilePath $gitCmd.Source -Arguments "branch --show-current" -WorkingDirectory $RepoDir -TimeoutMs 3000
    $curBranch = $curBranchRes.Output.Trim()
    $dirtyRes = Invoke-HiddenCommand -FilePath $gitCmd.Source -Arguments "status --porcelain" -WorkingDirectory $RepoDir -TimeoutMs 3000
    $isClean = [string]::IsNullOrWhiteSpace($dirtyRes.Output)

    if ($curBranch -eq $Branch -and $isClean) {
      $localSha = (Invoke-HiddenCommand -FilePath $gitCmd.Source -Arguments "rev-parse HEAD" -WorkingDirectory $RepoDir -TimeoutMs 3000).Output.Trim()
      $remoteSha = (Invoke-HiddenCommand -FilePath $gitCmd.Source -Arguments "rev-parse origin/$Branch" -WorkingDirectory $RepoDir -TimeoutMs 3000).Output.Trim()

      if ($localSha -and $remoteSha -and $localSha -ne $remoteSha) {
        Ensure-ProgressWindow "Mengunduh pembaruan terbaru..."
        $oldLock = (Invoke-HiddenCommand -FilePath $gitCmd.Source -Arguments "rev-parse HEAD:package-lock.json" -WorkingDirectory $RepoDir -TimeoutMs 3000).Output.Trim()

        $pullRes = Invoke-HiddenCommand -FilePath $gitCmd.Source -Arguments "pull --ff-only origin $Branch" -WorkingDirectory $RepoDir -TimeoutMs 60000 -ExtraEnv @{ GIT_TERMINAL_PROMPT = "0" }
        Write-LauncherLog "git pull exit=$($pullRes.ExitCode) out=$($pullRes.Output.Trim()) err=$($pullRes.Error.Trim())"

        if ($pullRes.ExitCode -eq 0) {
          $newLock = (Invoke-HiddenCommand -FilePath $gitCmd.Source -Arguments "rev-parse HEAD:package-lock.json" -WorkingDirectory $RepoDir -TimeoutMs 3000).Output.Trim()
          $hasModules = Test-Path (Join-Path $RepoDir "node_modules")
          if ((-not $hasModules) -or ($oldLock -ne $newLock)) {
            Set-ProgressStatus "Memperbarui dependensi (npm install)..."
            $installRes = Invoke-HiddenCommand -FilePath "cmd.exe" -Arguments "/c npm install --no-audit --no-fund" -WorkingDirectory $RepoDir -TimeoutMs 180000
            Write-LauncherLog "npm install exit=$($installRes.ExitCode)"
            if ($installRes.ExitCode -ne 0) {
              Write-LauncherLog "npm install error: $($installRes.Error)"
              Show-ErrorDialog "Gagal memperbarui dependensi (npm install)."
              exit 1
            }
          }
        } else {
          Write-LauncherLog "git pull failed; continuing with local version."
        }
      }
    } else {
      Write-LauncherLog "Auto-pull skipped (branch=$curBranch, clean=$isClean)."
    }
  }
}

# Step 2: Smart build check (rebuild only when HEAD commit changed or .next/BUILD_ID missing)
$currentSha = ""
if ($gitCmd) {
  $currentSha = (Invoke-HiddenCommand -FilePath $gitCmd.Source -Arguments "rev-parse HEAD" -WorkingDirectory $RepoDir -TimeoutMs 3000).Output.Trim()
}
$builtSha = ""
if (Test-Path $BuildStampFile) {
  $builtSha = (Get-Content -Path $BuildStampFile -Raw -ErrorAction SilentlyContinue).Trim()
}
$buildIdPath = Join-Path $RepoDir ".next\BUILD_ID"
$hasBuild = Test-Path $buildIdPath

if ((-not $hasBuild) -or ($currentSha -and $builtSha -ne $currentSha)) {
  Ensure-ProgressWindow "Membangun ulang AI-Planner (sekali saja)..."
  $buildRes = Invoke-HiddenCommand -FilePath "cmd.exe" -Arguments "/c npm run build" -WorkingDirectory $RepoDir -TimeoutMs 300000
  Write-LauncherLog "npm run build exit=$($buildRes.ExitCode)"
  if ($buildRes.ExitCode -ne 0) {
    Write-LauncherLog "build stderr: $($buildRes.Error)"
    Write-LauncherLog "build stdout tail: $($buildRes.Output.Substring([Math]::Max(0, $buildRes.Output.Length - 1500)))"
    Show-ErrorDialog "Build AI-Planner gagal. Periksa log untuk detail error."
    exit 1
  }
  if ($currentSha) {
    Set-Content -Path $BuildStampFile -Value $currentSha -Encoding ASCII -NoNewline
  }
}

# Step 3: Start hidden production server on dedicated port
$nextBin = Join-Path $RepoDir "node_modules\next\dist\bin\next"
if (-not (Test-Path $nextBin)) {
  Show-ErrorDialog "Dependensi Next.js tidak ditemukan. Jalankan npm install di folder proyek."
  exit 1
}

if ($script:ProgressForm -ne $null) {
  Set-ProgressStatus "Menyalakan server AI-Planner..."
}

$serverProc = Start-Process -FilePath $nodeCmd.Source -ArgumentList "`"$nextBin`"", "start", "-p", "$Port", "-H", "127.0.0.1" -WorkingDirectory $RepoDir -WindowStyle Hidden -PassThru -RedirectStandardOutput $ServerOutLog -RedirectStandardError $ServerErrLog
Write-LauncherLog "Started server PID=$($serverProc.Id) on $Url"

try {
  $ready = $false
  for ($i = 0; $i -lt 100; $i++) {
    if ($serverProc.HasExited) {
      break
    }
    if (Test-ServerReady) {
      $ready = $true
      break
    }
    if ($script:ProgressForm -ne $null) {
      [System.Windows.Forms.Application]::DoEvents()
    }
    Start-Sleep -Milliseconds 150
  }

  Close-ProgressWindow

  if (-not $ready) {
    Show-ErrorDialog "Server AI-Planner gagal menyala di port $Port."
    exit 1
  }

  Write-LauncherLog "Server ready at $Url"

  if ($SkipBrowser) {
    Write-LauncherLog "SkipBrowser set; stopping server and exiting 0."
    exit 0
  }

  # Step 4: Open Browser in clean App Mode and wait until window closes
  $browserExe = Find-AppBrowser
  if ($browserExe) {
    Write-LauncherLog "Launching browser App Mode: $browserExe"
    $browserProc = Open-AppWindow -BrowserExe $browserExe
    $browserProc.WaitForExit()

    # Wait briefly if a sibling process using the dedicated browser-profile is still alive
    $profileEscaped = $ProfileDir.ToLower()
    for ($waitRound = 0; $waitRound -lt 3600; $waitRound++) {
      $alive = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
        $_.CommandLine -and $_.CommandLine.ToLower().Contains($profileEscaped) -and $_.Name -match "^(chrome|msedge)\.exe$"
      }
      if (-not $alive) {
        break
      }
      Start-Sleep -Seconds 1
    }
  } else {
    Start-Process $Url | Out-Null
    Write-LauncherLog "No Chromium browser found; opened default browser."
    Start-Sleep -Seconds 5
  }
} finally {
  Close-ProgressWindow
  if ($serverProc -and -not $serverProc.HasExited) {
    Write-LauncherLog "Stopping server PID=$($serverProc.Id)"
    Stop-ProcessTree -ProcessId $serverProc.Id
  }
  Write-LauncherLog "=== Launcher exited cleanly ==="
}
