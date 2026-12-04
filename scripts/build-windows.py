"""Build a portable Windows x64 package without including live user data."""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import urllib.request
import urllib.parse
import zipfile

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--window-host',required=True,type=Path,help='Verified PyInstaller onedir window host directory')
    parser.add_argument('--node',type=Path,default=Path(shutil.which('node') or 'node.exe'))
    parser.add_argument('--output',required=True,type=Path)
    args=parser.parse_args()
    source=Path(__file__).resolve().parent.parent
    version=json.loads((source/'package.json').read_text(encoding='utf-8'))['version']
    stem=f'KAKA-DeAI-Studio-v{version}-windows-x64'
    package=args.output/stem
    assert not package.exists(),'Refusing to overwrite an existing build'
    assert args.node.is_file() and args.window_host.is_dir()
    node_info=json.loads(subprocess.check_output([str(args.node),'-p','JSON.stringify({version:process.version,arch:process.arch,platform:process.platform})'],text=True))
    assert node_info['platform']=='win32' and node_info['arch']=='x64'
    package.mkdir(parents=True)
    for folder in ('lib','public','docs','scripts'):
        shutil.copytree(source/folder,package/'app'/folder)
    for name in ('server.mjs','package.json','README.md','COPYRIGHT.md','THIRD_PARTY_NOTICES.md','PUBLISHING.md','SECURITY.md','.env.example'):
        shutil.copy2(source/name,package/'app'/name)
    shutil.copytree(source/'desktop',package/'desktop')
    shutil.copytree(args.window_host,package/'desktop-host')
    original=next((p for p in (package/'desktop-host').glob('*.exe') if p.name in ('KakaWindow.exe','InfiniteCanvasWindow.exe')),None)
    assert original,'Cannot find verified desktop host EXE'
    if original.name!='KakaWindow.exe':original.rename(original.with_name('KakaWindow.exe'))
    (package/'runtime').mkdir()
    shutil.copy2(args.node,package/'runtime/node.exe')
    licenses=package/'licenses';licenses.mkdir()
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    def fetch(url):
        raw=url.startswith('https://raw.githubusercontent.com/')
        if raw:
            owner,repo,ref,relative=url.removeprefix('https://raw.githubusercontent.com/').split('/',3)
            url=f'https://api.github.com/repos/{owner}/{repo}/contents/{relative}?ref={urllib.parse.quote(ref)}'
        with opener.open(urllib.request.Request(url,headers={'User-Agent':'KaKa-desktop-builder'}),timeout=25) as response:
            data=response.read()
            return base64.b64decode(json.loads(data)['content']) if raw else data
    version_node=node_info['version']
    sums=fetch(f'https://nodejs.org/dist/{version_node}/SHASUMS256.txt').decode()
    official=next(line.split()[0] for line in sums.splitlines() if line.split()[-1]=='win-x64/node.exe')
    assert hashlib.sha256(args.node.read_bytes()).hexdigest()==official,'Node executable does not match official release hash'
    upstream={
      'NodeJS-LICENSE.txt':f'https://raw.githubusercontent.com/nodejs/node/{version_node}/LICENSE',
      'Python-LICENSE.txt':'https://raw.githubusercontent.com/python/cpython/v3.12.10/LICENSE',
      'Python-third-party-notices.rst':'https://raw.githubusercontent.com/python/cpython/v3.12.10/Doc/license.rst',
      'CFFI-LICENSE.txt':'https://raw.githubusercontent.com/python-cffi/cffi/main/LICENSE',
      'libffi-LICENSE.txt':'https://raw.githubusercontent.com/libffi/libffi/master/LICENSE',
      'OpenSSL-LICENSE.txt':'https://raw.githubusercontent.com/openssl/openssl/openssl-3.0/LICENSE.txt',
      'setuptools-LICENSE.txt':'https://raw.githubusercontent.com/pypa/setuptools/main/LICENSE',
      'PyInstaller-COPYING.txt':'https://raw.githubusercontent.com/pyinstaller/pyinstaller/develop/COPYING.txt',
      'Microsoft-VC-Runtime-terms.html':'https://visualstudio.microsoft.com/license-terms/vs2022-cruntime/',
      'WebView2-SDK-License.html':'https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3856.49/License',
    }
    def download(item):
        name,url=item;data=fetch(url);(licenses/name).write_bytes(data);return name
    with ThreadPoolExecutor(max_workers=4) as pool:
        for name in pool.map(download,upstream.items()):print('license '+name,flush=True)
    internal=package/'desktop-host/_internal'
    for folder in internal.glob('*.dist-info'):
        directory=folder/'licenses'
        if directory.is_dir():shutil.copytree(directory,licenses/folder.name)
    (licenses/'README.txt').write_text('Runtime components retain their original licenses. Node.js license includes bundled dependency notices. Python version is 3.12.10; pywebview 6.2.1 (BSD-3-Clause), pythonnet 3.2.1 (MIT), clr_loader 0.3.1 and CFFI/libffi retain the included upstream notices. Microsoft Edge WebView2 SDK, VC/UCRT runtime libraries and .NET Framework are Microsoft components; see Microsoft license documents included here. The WebView2 browser runtime itself is not bundled. KaKa notices do not replace any third-party rights.\n',encoding='utf-8')
    # Convert the supplied brand asset into the Windows icon format without changing the original PNG.
    icon_script='''Add-Type -AssemblyName System.Drawing
$original=[Drawing.Image]::FromFile($args[0])
$bitmap=New-Object Drawing.Bitmap($original,256,256)
try {
  $memory=New-Object IO.MemoryStream
  $bitmap.Save($memory,[Drawing.Imaging.ImageFormat]::Png)
  $png=$memory.ToArray()
  $stream=[IO.File]::Create($args[1]);$writer=New-Object IO.BinaryWriter($stream)
  try { $writer.Write([uint16]0);$writer.Write([uint16]1);$writer.Write([uint16]1);$writer.Write([byte]0);$writer.Write([byte]0);$writer.Write([byte]0);$writer.Write([byte]0);$writer.Write([uint16]1);$writer.Write([uint16]32);$writer.Write([uint32]$png.Length);$writer.Write([uint32]22);$writer.Write($png) } finally {$writer.Dispose();$stream.Dispose()}
  $memory.Dispose()
} finally {$bitmap.Dispose();$original.Dispose()}
'''
    icon_tool=args.output/'make-icon.ps1';icon_tool.write_text(icon_script,encoding='utf-8-sig')
    subprocess.run(['powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File',str(icon_tool),str(source/'public/kaka-logo.png'),str(package/'desktop/kaka.ico')],check=True)
    csc=Path(r'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe')
    subprocess.run([str(csc),'/nologo','/target:winexe','/platform:x64','/codepage:65001','/reference:System.Windows.Forms.dll',f'/win32icon:{package / "desktop/kaka.ico"}',f'/out:{package / "KAKA消痕工坊.exe"}',str(source/'desktop/Launcher.cs')],check=True)
    vbs='''Option Explicit
Dim fso, root, shell, script
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)
script = fso.BuildPath(root, "desktop\\创建桌面快捷方式.ps1")
Set shell = CreateObject("WScript.Shell")
shell.Run "powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File """ & script & """", 0, True
'''
    (package/'创建桌面快捷方式.vbs').write_text(vbs,encoding='utf-16')
    shutil.copy2(source/'desktop/README.md',package/'使用说明.md')
    for name in ('COPYRIGHT.md','THIRD_PARTY_NOTICES.md'):shutil.copy2(source/name,package/name)
    manifest={'version':version,'node':node_info,'nodeOfficialHashVerified':True,'files':[{'path':p.relative_to(package).as_posix(),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size} for p in sorted(package.rglob('*')) if p.is_file()]}
    (args.output/'portable-build-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'package':str(package),'files':len(manifest['files']),'nodeOfficialHashVerified':True},ensure_ascii=False),flush=True)

if __name__=='__main__':main()
