param([switch]$SmokeTest)
$ErrorActionPreference = 'Stop'
$packageRoot = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$localRoot = Join-Path $packageRoot '.desktop-local'
$appRoot = Join-Path $packageRoot 'app'
$nodePath = Join-Path $packageRoot 'runtime\node.exe'
$hostPath = Join-Path $packageRoot 'desktop-host\KakaWindow.exe'
$mutex = $null
$locked = $false
$windowProcess = $null
$exitCode = 0
try {
    foreach ($required in @($nodePath, $hostPath, (Join-Path $appRoot 'server.mjs'))) {
        if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "便携包文件不完整：$required" }
    }
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $identity = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($packageRoot.ToLowerInvariant()))).Replace('-', '').Substring(0, 24) }
    finally { $sha.Dispose() }
    $mutex = New-Object Threading.Mutex($false, ('Local\KakaDeaiDesktop-' + $identity))
    try { $locked = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $locked = $true }
    if (-not $locked) {
        Add-Type -AssemblyName System.Windows.Forms
        [Windows.Forms.MessageBox]::Show('当前目录的 KAKA 消痕工坊已在运行，请切换到已有窗口。', 'KAKA 消痕工坊') | Out-Null
        exit 0
    }
    New-Item -ItemType Directory -Path $localRoot -Force | Out-Null
    $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0)
    $listener.Start()
    try { $port = $listener.LocalEndpoint.Port } finally { $listener.Stop() }
    $url = 'http://127.0.0.1:' + $port + '/'
    # This environment is limited to the desktop child process.
    $env:NO_PROXY = 'localhost,127.0.0.1,::1'
    $env:no_proxy = $env:NO_PROXY
    $settings = @{
        root = $packageRoot; title = 'KAKA 消痕工坊'; url = $url
        health_url = ($url + 'api/health'); data_dir = (Join-Path $appRoot 'data')
        logs_dir = (Join-Path $localRoot 'logs'); storage_dir = (Join-Path $localRoot 'webview')
        icon = (Join-Path $packageRoot 'desktop\kaka.ico')
        width = 1500; height = 960; min_width = 1080; min_height = 680
        services = @(@{
            name = 'kaka-deai'; port = $port; cwd = $appRoot
            command = @($nodePath, 'server.mjs')
            env = @{ PORT = [string]$port; LLM_API_KEY = ''; ZHUQUE_KEY = ''; NO_PROXY = 'localhost,127.0.0.1,::1' }
        })
    }
    $configPath = Join-Path $localRoot 'window.json'
    [IO.File]::WriteAllText($configPath, ($settings | ConvertTo-Json -Depth 8), (New-Object Text.UTF8Encoding($false)))
    # This is the user-requested interactive desktop window; hiding it suppresses WebView2's main form.
    $windowProcess = Start-Process -FilePath $hostPath -ArgumentList ('--config "' + $configPath + '"') -WorkingDirectory $packageRoot -WindowStyle Normal -PassThru
    if (-not $SmokeTest) { $windowProcess.WaitForExit(); $exitCode = $windowProcess.ExitCode }
    else {
        $client = New-Object Net.WebClient
        $client.Proxy = $null
        $client.Encoding = [Text.Encoding]::UTF8
        $ready = $false
        $lastProbeError = ''
        try {
            for ($i = 0; $i -lt 100; $i++) {
                $windowProcess.Refresh()
                if ($windowProcess.HasExited) { throw '窗口进程提前退出' }
                try {
                    $health = $client.DownloadString($url + 'api/health') | ConvertFrom-Json
                    $state = $client.DownloadString($url + 'api/state') | ConvertFrom-Json
                    if ($health.ok -and $windowProcess.MainWindowHandle -ne [IntPtr]::Zero) { $ready = $true; break }
                } catch { $lastProbeError = $_.Exception.Message }
                Start-Sleep -Milliseconds 400
            }
            if (-not $ready) { throw ('独立窗口或本地服务启动超时：' + $lastProbeError) }
            if ($state.llmConfigured -or $state.zhuqueConfigured) { throw '测试包意外包含已配置密钥' }
            Start-Sleep -Seconds 2
            Add-Type -AssemblyName System.Drawing
            Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class KakaCapture {
 [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left,Top,Right,Bottom; }
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
}
'@
            $rect = New-Object KakaCapture+RECT
            [KakaCapture]::GetWindowRect($windowProcess.MainWindowHandle, [ref]$rect) | Out-Null
            $bitmap = New-Object Drawing.Bitmap(($rect.Right-$rect.Left),($rect.Bottom-$rect.Top))
            $graphics = [Drawing.Graphics]::FromImage($bitmap)
            $dc = $graphics.GetHdc()
            try { $captured = [KakaCapture]::PrintWindow($windowProcess.MainWindowHandle,$dc,2) }
            finally { $graphics.ReleaseHdc($dc); $graphics.Dispose() }
            try { $bitmap.Save((Join-Path $localRoot 'window-smoke.png'),[Drawing.Imaging.ImageFormat]::Png) } finally { $bitmap.Dispose() }
            $report = @{ nativeWindow = $true; title = $windowProcess.MainWindowTitle; health = $health.ok; modelConfigured = $state.llmConfigured; detectorConfigured = $state.zhuqueConfigured; paidCalls = 0; port = $port; windowCaptureSucceeded = $captured }
            $windowProcess.CloseMainWindow() | Out-Null
            if (-not $windowProcess.WaitForExit(15000)) { throw '窗口未在关闭后正常退出' }
            $probe = New-Object Net.Sockets.TcpClient
            try { $probe.Connect('127.0.0.1',$port); $released = $false } catch { $released = $true } finally { $probe.Close() }
            if (-not $released) { throw '关闭窗口后仍有测试服务监听' }
            $report.portReleased = $released
            [IO.File]::WriteAllText((Join-Path $localRoot 'smoke-report.json'),($report | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
        } finally { $client.Dispose() }
    }
} catch {
    $exitCode = 1
    New-Item -ItemType Directory -Path $localRoot -Force | Out-Null
    [IO.File]::WriteAllText((Join-Path $localRoot 'startup-error.txt'), $_.Exception.ToString(), (New-Object Text.UTF8Encoding($false)))
    if (-not $SmokeTest) {
        Add-Type -AssemblyName System.Windows.Forms
        [Windows.Forms.MessageBox]::Show(('启动失败，请查看 ' + (Join-Path $localRoot 'startup-error.txt')), 'KAKA 消痕工坊') | Out-Null
    }
} finally {
    if ($windowProcess -and -not $windowProcess.HasExited) {
        $ownedChildren = @(Get-CimInstance Win32_Process -Filter ('ParentProcessId = ' + $windowProcess.Id) -ErrorAction SilentlyContinue | Where-Object { $_.ExecutablePath -eq $nodePath })
        $windowProcess.CloseMainWindow() | Out-Null
        if (-not $windowProcess.WaitForExit(8000)) { $windowProcess.Kill(); $windowProcess.WaitForExit() }
        foreach ($child in $ownedChildren) {
            $stillOwned = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + $child.ProcessId) -ErrorAction SilentlyContinue
            if ($stillOwned -and $stillOwned.ParentProcessId -eq $windowProcess.Id -and $stillOwned.ExecutablePath -eq $nodePath) { Stop-Process -Id $child.ProcessId -ErrorAction SilentlyContinue }
        }
    }
    if ($locked) { $mutex.ReleaseMutex() }
    if ($mutex) { $mutex.Dispose() }
}
exit $exitCode
