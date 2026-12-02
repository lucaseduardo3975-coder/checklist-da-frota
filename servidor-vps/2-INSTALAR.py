#!/usr/bin/env python3
"""First installation on a dedicated VPS. Refuses to overwrite existing data."""
import getpass
import json
import os
from pathlib import Path
import pwd
import re
import shutil
import subprocess
import tempfile

ROOT = Path('/opt/checklist-da-frota')
DATA = Path('/var/lib/checklist-frota')
WEB = Path('/opt/checklist-web')

def run(args, **kwargs):
    return subprocess.run([str(x) for x in args], check=True, **kwargs)

def domain_name(value):
    value = value.strip().lower()
    if len(value) > 253 or not re.fullmatch(r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}', value):
        raise ValueError('Informe o dominio, sem https://, porta ou caminho.')
    return value

def account(name):
    try:
        pwd.getpwnam(name)
    except KeyError:
        run(['useradd', '--system', '--user-group', '--no-create-home', '--home-dir', '/nonexistent', '--shell', '/usr/sbin/nologin', name])

def owned(path, name, mode):
    path.mkdir(parents=True, exist_ok=True)
    user = pwd.getpwnam(name)
    os.chown(path, user.pw_uid, user.pw_gid)
    path.chmod(mode)

def unit(description, user, directory, command, writable, extra=''):
    return f'''[Unit]
Description={description}
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
Type=simple
User={user}
Group={user}
WorkingDirectory={directory}
Environment=NODE_ENV=production
Environment=TZ=America/Sao_Paulo
{extra}
ExecStart={command}
Restart=on-failure
RestartSec=5
TimeoutStopSec=30
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ReadWritePaths={writable}

[Install]
WantedBy=multi-user.target
'''

def main():
    if os.geteuid() != 0:
        raise RuntimeError('Execute com sudo na VPS.')
    if Path(__file__).resolve().parent.parent != ROOT:
        raise RuntimeError('Extraia o projeto em /opt/checklist-da-frota.')
    if DATA.exists() or WEB.exists() or Path('/etc/systemd/system/checklist-api.service').exists():
        raise RuntimeError('Instalacao anterior encontrada. Os dados foram preservados; nao execute novamente sem conferir o ponto de falha.')
    if any(p.name != '.env.example' for p in ROOT.glob('.env*')):
        raise RuntimeError('Use o ZIP limpo: arquivos .env de outra instalacao nao devem ser copiados.')
    for executable in ['node', 'npm', 'pnpm', 'runuser', 'systemctl', 'pg_isready']:
        if not shutil.which(executable):
            raise RuntimeError(f'Instale as dependencias primeiro: falta {executable}.')
    node = shutil.which('node')
    version = run([node, '-p', 'process.versions.node'], capture_output=True, text=True).stdout.strip()
    if version.split('.')[0] != '24':
        raise RuntimeError('Use Node 24 LTS.')
    run(['pg_isready', '-h', '/var/run/postgresql', '-p', '5432'])
    domain = domain_name(input('Dominio do checklist (sem https://): '))
    company = input('Nome da empresa: ').strip()
    name = input('Nome do administrador: ').strip()
    email = input('E-mail do administrador: ').strip()
    password = getpass.getpass('Crie a senha do checklist (12 a 128 caracteres): ')
    if password != getpass.getpass('Repita a senha: '):
        raise ValueError('As senhas nao coincidem.')
    if not 12 <= len(password) <= 128 or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email) or len(name) < 2 or not company:
        raise ValueError('Confira nome, e-mail e senha de pelo menos 12 caracteres.')
    origin = 'https://' + domain
    for user in ['checklist-api', 'checklist-web']:
        account(user)
    owned(Path('/var/cache/checklist-web'), 'checklist-web', 0o700)
    build_env = {'PATH': os.environ['PATH'], 'HOME': '/var/cache/checklist-web', 'LANG': 'C.UTF-8',
                 'CI': 'true', 'NEXT_TELEMETRY_DISABLED': '1', 'FROTA_STANDALONE': '1',
                 'NEXT_PUBLIC_FROTA_API_URL': origin, 'NEXT_PUBLIC_SUPABASE_URL': '',
                 'NEXT_PUBLIC_SUPABASE_ANON_KEY': '', 'NODE_OPTIONS': '--max-old-space-size=1536'}
    # Install/build as an unprivileged account; deployed source becomes read-only.
    run(['chown', '-R', 'checklist-web:checklist-web', ROOT])
    try:
        prefix = ['runuser', '-u', 'checklist-web', '--', 'env', 'HOME=/var/cache/checklist-web']
        run(prefix + ['pnpm', 'install', '--frozen-lockfile', '--ignore-scripts', '--store-dir', '/var/cache/checklist-web/pnpm'], cwd=ROOT, env=build_env)
        run(prefix + [node, 'node_modules/next/dist/bin/next', 'build', '--webpack'], cwd=ROOT, env=build_env)
        run(prefix + ['npm', 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], cwd=ROOT / 'servidor-local', env=build_env)
    finally:
        run(['chown', '-R', 'root:root', ROOT])
    shutil.copytree(ROOT / '.next/standalone', WEB, symlinks=True)
    shutil.copytree(ROOT / 'public', WEB / 'public', dirs_exist_ok=True)
    shutil.copytree(ROOT / '.next/static', WEB / '.next/static', dirs_exist_ok=True)
    owned(WEB / '.next/cache', 'checklist-web', 0o700)
    owned(DATA, 'checklist-api', 0o700)
    values = {'empresa': company, 'adminName': name, 'adminEmail': email, 'adminPassword': password,
              'siteUrl': origin, 'pgSocket': '/var/run/postgresql', 'pgPort': 5432,
              'pgBin': '/usr/lib/postgresql/18/bin', 'backupDir': str(DATA / 'backups')}
    # No postgres password or trust rule: peer authentication as the OS postgres user.
    with tempfile.TemporaryDirectory(prefix='checklist-provision-', dir='/var/lib') as temporary:
        stage = Path(temporary)
        postgres = pwd.getpwnam('postgres')
        os.chown(stage, postgres.pw_uid, postgres.pw_gid)
        env = {'PATH': os.environ['PATH'], 'FROTA_CONFIG_PATH': str(stage / 'config.json')}
        run(['runuser', '-u', 'postgres', '--', node, ROOT / 'servidor-local/configure.mjs'],
            input=json.dumps(values), text=True, cwd=ROOT / 'servidor-local', env=env)
        shutil.copyfile(stage / 'config.json', DATA / 'config.json')
    values['adminPassword'] = password = ''
    user = pwd.getpwnam('checklist-api')
    os.chown(DATA / 'config.json', user.pw_uid, user.pw_gid)
    (DATA / 'config.json').chmod(0o600)
    units = Path('/etc/systemd/system')
    (units / 'checklist-api.service').write_text(unit('Checklist - API e tarefas', 'checklist-api', ROOT / 'servidor-local',
        f'{node} server.mjs', DATA, f'Environment=FROTA_CONFIG_PATH={DATA}/config.json'))
    (units / 'checklist-web.service').write_text(unit('Checklist - site', 'checklist-web', WEB,
        f'{node} server.js', WEB / '.next/cache', 'Environment=HOSTNAME=127.0.0.1\nEnvironment=PORT=3000'))
    Path('/etc/checklist-frota-domain').write_text(domain + '\n')
    run(['systemctl', 'daemon-reload'])
    run(['systemctl', 'enable', '--now', 'checklist-api.service', 'checklist-web.service'])
    print('Instalacao privada concluida. Banco novo; Supabase e notebook preservados.')
    print('Confira: systemctl status checklist-api checklist-web')
    print('Proximo passo: configurar DNS e executar servidor-vps/3-PUBLICAR-HTTPS.sh')

if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, ValueError, OSError, subprocess.CalledProcessError) as error:
        print('Instalacao interrompida:', error)
        raise SystemExit(1)
