#!/usr/bin/env python3
"""Build this thin Android client with official Android SDK tools and Java 17+.
No web build, web dependencies, database changes or credentials are required.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import zipfile
from urllib.parse import urlparse

parser = argparse.ArgumentParser()
parser.add_argument('--sdk', required=True, type=Path)
parser.add_argument('--signing', required=True, type=Path, help='Private JSON outside the source tree')
parser.add_argument('--output', type=Path, default=Path('Checklist_Paiva.apk'))
args = parser.parse_args()
root = Path(__file__).resolve().parent
sdk = args.sdk.resolve()
tools = sdk / 'build-tools/36.0.0'
platform = sdk / 'platforms/android-36/android.jar'
build = root / 'build/manual'
if build.exists(): shutil.rmtree(build)
build.mkdir(parents=True)
gen = build / 'generated'
classes = build / 'classes'
dex = build / 'dex'
for directory in [gen, classes, dex]: directory.mkdir()
site = next(line[4:].strip() for line in (root/'site.properties').read_text().splitlines() if line.startswith('url='))
uri = urlparse(site)
if uri.scheme != 'https' or not uri.hostname or uri.username or uri.password or uri.query or uri.fragment:
    raise ValueError('Set url to the confirmed HTTPS Site address, without credentials, query or fragment.')
config = gen/'br/com/paiva/checklist/BuildConfig.java'
config.parent.mkdir(parents=True)
config.write_text('package br.com.paiva.checklist; public final class BuildConfig { public static final String SITE_URL = '+json.dumps(site)+'; }\n')

def run(command, env=None):
    subprocess.run([str(x) for x in command], check=True, env=env)

java = shutil.which('java')
if not java: raise RuntimeError('Java 17 or newer is required.')
run([tools/'aapt2','compile','--dir',root/'app/src/main/res','-o',build/'resources.zip'])
run([tools/'aapt2','link','-I',platform,'--manifest',root/'app/src/main/AndroidManifest.xml','--java',gen,'-o',build/'unsigned.apk',build/'resources.zip'])
sources = sorted((root/'app/src/main/java').rglob('*.java')) + sorted(gen.rglob('*.java'))
run([java,'-m','jdk.compiler/com.sun.tools.javac.Main','-source','8','-target','8','-Xlint:-options','-encoding','UTF-8','-classpath',platform,'-d',classes,*sources])
run([java,'-cp',tools/'lib/d8.jar','com.android.tools.r8.D8','--release','--min-api','26','--lib',platform,'--output',dex,*sorted(classes.rglob('*.class'))])
with zipfile.ZipFile(build/'unsigned.apk','a',zipfile.ZIP_DEFLATED) as apk:
    for file in dex.glob('*.dex'): apk.write(file,file.name)
run([tools/'zipalign','-p','-f','4',build/'unsigned.apk',build/'aligned.apk'])
private = json.loads(args.signing.read_text())
keystore = (args.signing.resolve().parent/private['keystore']).resolve()
env = dict(os.environ, PAIVA_STORE_PASSWORD=private['store_password'], PAIVA_KEY_PASSWORD=private['key_password'])
output = args.output.resolve()
output.parent.mkdir(parents=True,exist_ok=True)
run([java,'-jar',tools/'lib/apksigner.jar','sign','--ks',keystore,'--ks-key-alias',private['alias'],'--ks-pass','env:PAIVA_STORE_PASSWORD','--key-pass','env:PAIVA_KEY_PASSWORD','--out',output,build/'aligned.apk'],env)
run([java,'-jar',tools/'lib/apksigner.jar','verify','--verbose',output])
run([tools/'zipalign','-c','4',output])
print('APK:',output)
