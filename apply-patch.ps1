# Run from the khata-live repo root:  .\apply-patch.ps1
$ErrorActionPreference = 'Stop'

function Edit-File {
  param([string]$Path, [string]$Anchor, [string[]]$NewLines, [string]$Where, [string]$Marker)
  $full = (Resolve-Path $Path).Path
  $text = [System.IO.File]::ReadAllText($full)
  if ($text.Contains($Marker)) { Write-Host "already applied: $Path ($Marker)"; return }
  $idx = $text.IndexOf($Anchor)
  if ($idx -lt 0) { throw "Anchor not found in ${Path}: $Anchor" }
  $eol = $text.IndexOf("`n", $idx)
  $nl = if ($eol -gt 0 -and $text[$eol - 1] -eq "`r") { "`r`n" } else { "`n" }
  $block = $NewLines -join $nl
  if ($Where -eq 'after') { $text = $text.Insert($idx + $Anchor.Length, $nl + $block) }
  else { $text = $text.Insert($idx, $block + $nl) }
  [System.IO.File]::WriteAllText($full, $text, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "patched: $Path"
}

# 1. server wiring
Edit-File 'src/server/app.ts' "import { decryptSecret, encryptSecret } from './crypto.ts';" @("import { registerPushRoutes } from './pushRoutes.ts';", "import { notifyAfterEntry } from './push.ts';") 'after' 'registerPushRoutes'
Edit-File 'src/server/app.ts' '  // Centralized error handler: never leak stack traces or internal details' @('  registerPushRoutes(app);', '') 'before' 'registerPushRoutes(app);'
Edit-File 'src/server/app.ts' '      res.status(201).json({ entry: mapEntry(created) });' @('      void notifyAfterEntry(u.shopId, u.name, mapEntry(created)).catch(() => undefined);', '') 'before' 'notifyAfterEntry(u.shopId'

# 2. service worker: load the push handlers
Edit-File 'vite.config.ts' 'maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,' @("          importScripts: ['push-sw.js'],") 'after' "importScripts: ['push-sw.js']"

# 3. app shell
Edit-File 'src/App.tsx' "import { apiFetch, ApiClientError } from './lib/api.ts';" @("import { useResumeRefresh } from './hooks/useResumeRefresh.ts';", "import NotificationPrompt from './components/NotificationPrompt.tsx';", "import { removePushSubscription } from './lib/push.ts';") 'after' 'useResumeRefresh'
Edit-File 'src/App.tsx' '  const handleAuthenticated = async () => {' @('  useResumeRefresh({ enabled: Boolean(user && shop), refreshData: loadSession });', '') 'before' 'useResumeRefresh({'
Edit-File 'src/App.tsx' "      await apiFetch('/api/auth/logout', { method: 'POST' });" @('      await removePushSubscription().catch(() => undefined);') 'before' 'removePushSubscription().catch'
Edit-File 'src/App.tsx' '    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-[#090D16] dark:text-slate-100">' @('      <NotificationPrompt locale={locale} />') 'after' '<NotificationPrompt'

Write-Host ''
Write-Host 'Patched. Now run:'
Write-Host '  npm install web-push'
Write-Host '  npm install -D @types/web-push'
Write-Host '  npm run lint'
