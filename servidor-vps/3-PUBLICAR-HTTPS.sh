#!/usr/bin/env bash
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo 'Execute com sudo na VPS.'; exit 1; }
domain=$(cat /etc/checklist-frota-domain)
[[ "$domain" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$ ]] || { echo 'Dominio invalido.'; exit 1; }
[[ ! -e /etc/nginx/sites-available/checklist-frota ]] || { echo 'Configuracao Nginx existente. Preserve-a e confira antes de continuar.'; exit 1; }
read -r -p 'E-mail para avisos do certificado HTTPS: ' email
install -d -m 755 /var/www/checklist-acme
cat >/etc/nginx/sites-available/checklist-frota <<EOF
server {
    listen 80;
    server_name $domain;
    location ^~ /.well-known/acme-challenge/ { root /var/www/checklist-acme; }
    location / { return 503; }
}
EOF
ln -s /etc/nginx/sites-available/checklist-frota /etc/nginx/sites-enabled/checklist-frota
nginx -t
systemctl enable --now nginx
systemctl reload nginx
echo 'O Certbot pedira a aceitacao dos termos do certificado.'
certbot certonly --webroot --webroot-path /var/www/checklist-acme --domain "$domain" --email "$email"
cat >/etc/nginx/sites-available/checklist-frota <<EOF
server {
    listen 80;
    server_name $domain;
    location ^~ /.well-known/acme-challenge/ { root /var/www/checklist-acme; }
    location / { return 301 https://\$host\$request_uri; }
}
server {
    listen 443 ssl;
    server_name $domain;
    ssl_certificate /etc/letsencrypt/live/$domain/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$domain/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    client_max_body_size 6m;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;
    location /api/ {
        proxy_pass http://127.0.0.1:3210;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_read_timeout 60s;
        proxy_buffering off;
    }
    location = /health {
        proxy_pass http://127.0.0.1:3210;
        proxy_set_header Host \$host;
    }
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_buffering off;
    }
}
EOF
nginx -t
systemctl reload nginx
install -d /etc/letsencrypt/renewal-hooks/deploy
printf '%s\n' '#!/bin/sh' '/usr/sbin/nginx -t && /usr/bin/systemctl reload nginx' >/etc/letsencrypt/renewal-hooks/deploy/checklist-nginx
chmod 755 /etc/letsencrypt/renewal-hooks/deploy/checklist-nginx
systemctl enable --now certbot.timer
curl --fail --silent --show-error "https://$domain/health"
printf '\nPublicado em https://%s . Agora execute os testes do guia antes da troca dos motoristas.\n' "$domain"
