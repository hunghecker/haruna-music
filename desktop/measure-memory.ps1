param(
    [Parameter(Mandatory=$true)][int]$RootProcessId,
    [ValidateRange(1,30)][int]$Samples=5,
    [ValidateRange(1,10)][int]$IntervalSeconds=2
)
$ErrorActionPreference='Stop'
$measurements=@()
for($sample=0; $sample -lt $Samples; $sample++) {
    $inventory=@(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name)
    if(-not ($inventory | Where-Object ProcessId -eq $RootProcessId)){throw "Root process $RootProcessId has exited"}
    $descendants=[System.Collections.Generic.HashSet[int]]::new()
    $null=$descendants.Add($RootProcessId)
    do {
        $changed=$false
        foreach($entry in $inventory) {
            if($descendants.Contains([int]$entry.ParentProcessId)) {
                if($descendants.Add([int]$entry.ProcessId)){$changed=$true}
            }
        }
    } while($changed)
    $privateWorkingSet=@{}
    Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Property IDProcess,WorkingSetPrivate | ForEach-Object {$privateWorkingSet[[int]$_.IDProcess]=[double]$_.WorkingSetPrivate}
    $rows=@(foreach($entry in $inventory) {
        if($descendants.Contains([int]$entry.ProcessId)) {
            $process=Get-Process -Id $entry.ProcessId -ErrorAction SilentlyContinue
            if($process) {
                [pscustomobject]@{Name=$entry.Name;Id=$entry.ProcessId;WorkingSetMiB=[math]::Round($process.WorkingSet64/1MB,2);PrivateMiB=[math]::Round($process.PrivateMemorySize64/1MB,2);PrivateWorkingSetMiB=[math]::Round($privateWorkingSet[[int]$entry.ProcessId]/1MB,2)}
            }
        }
    })
    $app=@($rows | Where-Object Name -ne 'DynamicRust.exe')
    $measurements += [pscustomobject]@{
        Sample=$sample+1
        ProcessCount=$app.Count
        WorkingSetMiB=[math]::Round(($app | Measure-Object WorkingSetMiB -Sum).Sum,2)
        PrivateMiB=[math]::Round(($app | Measure-Object PrivateMiB -Sum).Sum,2)
        PrivateWorkingSetMiB=[math]::Round(($app | Measure-Object PrivateWorkingSetMiB -Sum).Sum,2)
        Processes=$rows
    }
    if($sample+1 -lt $Samples){Start-Sleep -Seconds $IntervalSeconds}
}
[pscustomobject]@{
    RootProcessId=$RootProcessId
    MeanWorkingSetMiB=[math]::Round(($measurements | Measure-Object WorkingSetMiB -Average).Average,2)
    MeanPrivateMiB=[math]::Round(($measurements | Measure-Object PrivateMiB -Average).Average,2)
    MeanPrivateWorkingSetMiB=[math]::Round(($measurements | Measure-Object PrivateWorkingSetMiB -Average).Average,2)
    Samples=$measurements
} | ConvertTo-Json -Depth 6
