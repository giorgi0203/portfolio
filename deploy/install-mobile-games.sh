#!/usr/bin/env bash
# Static-only rollout scoped to the two pocket arcade hosts. No app services restart.
set -euo pipefail
stage=${1:?staging directory required}; release_id=${2:?source SHA required}
[[ $release_id =~ ^[a-f0-9]{40}$ && $stage == "/var/tmp/giorgi-mobile-games-$release_id" ]]
ip -4 -o addr show | grep '138.68.64.163/' >/dev/null
for app in khinkali-stack one-more-stop; do [[ -s $stage/apps/$app/index.html ]]; done
nginx -t
base=/var/www/giorgi-mobile-games
release=$base/releases/$release_id-$(date -u +%Y%m%dT%H%M%S)-$$
backup=/var/backups/giorgi-mobile-games/$(date -u +%Y%m%dT%H%M%S)-$$
install -d -m 755 "$release" /var/www/giorgi-arcade-acme
install -d -m 700 "$backup"
previous=$(readlink "$base/current" || true)
for host in stack minibus; do
 name=giorgi-arcade-$host
 if [[ -e /etc/nginx/sites-available/$name ]]; then cp -p "/etc/nginx/sites-available/$name" "$backup/$name";fi
 # Refuse to take over any existing host owned by another configuration.
 if nginx -T 2>/dev/null | grep -E "server_name[[:space:]]+$host\.giorgi\.app" >/dev/null && [[ ! -f $backup/$name ]]; then
  echo "Host $host already has a configuration; review required" >&2;exit 1
 fi
done
rollback(){
 if [[ -n $previous ]];then ln -sfn "$previous" "$base/current";else rm -f "$base/current";fi
 for host in stack minibus;do
  name=giorgi-arcade-$host
  if [[ -f $backup/$name ]];then cp -p "$backup/$name" "/etc/nginx/sites-available/$name";
  else rm -f "/etc/nginx/sites-enabled/$name" "/etc/nginx/sites-available/$name";fi
 done
 nginx -t && systemctl reload nginx
}
finish(){ result=$?;trap - EXIT;if (( result != 0 ));then rollback || true;fi;exit "$result"; }
trap finish EXIT
cp -a "$stage/apps/." "$release/";chmod -R a+rX "$release"
ln -sfn "$release" "$base/current"
for host in stack minibus;do
 name=giorgi-arcade-$host
 if [[ ! -f /etc/nginx/sites-available/$name ]];then
  printf 'server {listen 80;listen [::]:80;server_name %s.giorgi.app;location /.well-known/acme-challenge/ {root /var/www/giorgi-arcade-acme;}location / {return 503;}}\n' "$host" > "/etc/nginx/sites-available/$name"
 fi
 ln -sfn "/etc/nginx/sites-available/$name" "/etc/nginx/sites-enabled/$name"
done
nginx -t;systemctl reload nginx
if [[ ! -f /etc/letsencrypt/live/giorgi-mobile-games/fullchain.pem ]];then
 certbot certonly --webroot -w /var/www/giorgi-arcade-acme --cert-name giorgi-mobile-games -d stack.giorgi.app -d minibus.giorgi.app --non-interactive --agree-tos
fi
python3 - "$base/current" <<'PY'
from pathlib import Path
import sys
root=sys.argv[1]
for host,app in [('stack','khinkali-stack'),('minibus','one-more-stop')]:
 content=f'''server {{listen 80;listen [::]:80;server_name {host}.giorgi.app;
location /.well-known/acme-challenge/ {{root /var/www/giorgi-arcade-acme;}}
location / {{return 301 https://{host}.giorgi.app$request_uri;}}}}
server {{listen 443 ssl;listen [::]:443 ssl;server_name {host}.giorgi.app;
ssl_certificate /etc/letsencrypt/live/giorgi-mobile-games/fullchain.pem;
ssl_certificate_key /etc/letsencrypt/live/giorgi-mobile-games/privkey.pem;
root {root}/{app};index index.html;
add_header X-Content-Type-Options nosniff always;
add_header X-Frame-Options DENY always;
add_header Referrer-Policy strict-origin-when-cross-origin always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" always;
location /assets/ {{try_files $uri =404;}}
location / {{try_files $uri $uri/ =404;}}
}}
'''
 p=Path('/etc/nginx/sites-available')/f'giorgi-arcade-{host}'
 tmp=p.with_suffix('.next');tmp.write_text(content);tmp.replace(p)
PY
nginx -t;systemctl reload nginx
for host in stack minibus;do
 curl -fsS --retry 4 --retry-all-errors --retry-delay 2 --max-time 20 "https://$host.giorgi.app/" >/dev/null
done
for host in giorgi.app smart-todolist.giorgi.app auth.giorgi.app hls-player.giorgi.app;do curl -fsS --max-time 20 "https://$host/" >/dev/null;done
printf 'PASS both HTTPS arcade hosts and existing sites. Rollback backup: %s\n' "$backup"
