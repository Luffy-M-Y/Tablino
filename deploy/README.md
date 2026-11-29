# Mise en ligne de MyTablino (VPS + tunnel Cloudflare)

Procédure pour un VPS Ubuntu (Contabo prévu), domaine `mytablino.com` chez Cloudflare.
Rien ici n'a encore été exécuté sur un vrai serveur : voir « Non prouvé » en fin de fichier.

## 1. Vue d'ensemble

```
Visiteur ──HTTPS──> Cloudflare ──tunnel (sortant)──> cloudflared ──> nginx 127.0.0.1:8080
                                                                      ├─ *-admin.mytablino.com ──> admin :3001
                                                                      └─ autres hôtes          ──> web   :3000
minuteur systemd (2 min) ──> admin 127.0.0.1:3001/api/internal/admin-invitation-outbox
```

- Aucun port web ouvert sur le VPS : le tunnel sort vers Cloudflare. Le pare-feu n'ouvre que SSH.
- `cf-connecting-ip` vient donc toujours de Cloudflare (l'IP du visiteur sert aux limites d'inscription).
- Le tunnel ne sait pas distinguer `{slug}-admin` de `{slug}` (joker sur un label entier seulement) : nginx trie.
- Fichiers de ce dossier :

| Fichier | Copie sur le VPS |
| --- | --- |
| `systemd/mytablino-web.service` | `/etc/systemd/system/` |
| `systemd/mytablino-admin.service` | `/etc/systemd/system/` |
| `systemd/mytablino-outbox.service` | `/etc/systemd/system/` |
| `systemd/mytablino-outbox.timer` | `/etc/systemd/system/` |
| `nginx/mytablino.conf` | `/etc/nginx/conf.d/` |
| `cloudflared/config.example.yml` | `/etc/cloudflared/config.yml` |
| `production.env.example` | modèle de `/etc/mytablino/web.env` et `admin.env` |

## 2. Hôtes

- Domaine racine `mytablino.com` : vitrine (web).
- Étudiants : `{slug}.mytablino.com` (web).
- Admins : `sup-admin`, `auth-admin`, `inscription-admin`, `{slug}-admin` `.mytablino.com` (admin).
- Un seul niveau de sous-domaine : couvert par le certificat gratuit de Cloudflare (Universal SSL).

## 3. Prérequis (une fois)

- Ubuntu LTS à jour, accès SSH par clé.
- Node **v24.15.0** exactement (archive officielle de nodejs.org, binaire en `/usr/local/bin/node`).
- pnpm **v11.22.0** exactement (`corepack` ou archive officielle, version épinglée).
- Paquets : `git`, `curl`, `nginx`.
- cloudflared : dépôt officiel de Cloudflare (documentation « Install cloudflared »).
- Mémoire : le build local utilise `--max-old-space-size=6144`. Prévoir un fichier d'échange (swap) de 4 Go sur un VPS de 6 Go.

Utilisateur et dossiers :

```bash
sudo useradd --system --create-home --home-dir /opt/mytablino --shell /usr/sbin/nologin mytablino
sudo mkdir -p /opt/mytablino/releases /etc/mytablino
sudo chown mytablino:mytablino /opt/mytablino/releases
```

## 4. Variables

- Copier `production.env.example` en `/etc/mytablino/web.env` et `/etc/mytablino/admin.env`, garder les blocs voulus, remplir.
- Droits : `sudo chown root:mytablino /etc/mytablino/*.env; sudo chmod 640 /etc/mytablino/*.env`.
- `/etc/mytablino/outbox.header` : une ligne `Authorization: Bearer ` suivie de `ADMIN_INVITATION_OUTBOX_SECRET`. Propriétaire `mytablino`, droits `600`.
- Lues AU BUILD (donc présentes avant `pnpm build`) : `NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY`, `AUTH_CENTRAL_HOST` (web), `AUTH_ADMIN_CENTRAL_HOST` (admin). La CSP est calculée au build.
- Jamais `HOSTNAME` : avec `HOSTNAME=127.0.0.1`, la vitrine devient « Adresse inconnue » (mesuré le 29/11).

## 5. Migrations AVANT le code

Toute nouvelle version applique d'abord ses migrations à la base de production, puis seulement le nouveau code.
`db:migrate` vise la base de `packages/db` : vérifier la cible avant de lancer. `db:push` et `db:studio` : jamais.

## 6. Construire et installer une version

En tant que `mytablino` (`sudo -u mytablino -s /bin/bash`), dans un clone du dépôt (dépôt privé : clé de déploiement GitHub en lecture seule, propre au VPS). Branche `main` = production (à confirmer par M-Y) :

```bash
git fetch origin && git checkout --detach origin/main
pnpm install --frozen-lockfile
export NODE_OPTIONS=--max-old-space-size=6144
(set -a; . /etc/mytablino/web.env; set +a; pnpm --filter @tablino/web build)
(set -a; . /etc/mytablino/admin.env; set +a; pnpm --filter @tablino/admin build)

R=/opt/mytablino/releases/$(git rev-parse --short HEAD)
mkdir -p "$R"
cp -a apps/web/.next/standalone "$R/web"
cp -a apps/web/.next/static "$R/web/apps/web/.next/static"
cp -a apps/web/public "$R/web/apps/web/public"
cp -a apps/admin/.next/standalone "$R/admin"
cp -a apps/admin/.next/static "$R/admin/apps/admin/.next/static"
cp -a apps/admin/public "$R/admin/apps/admin/public"
```

Puis, en administrateur : `sudo ln -sfn "$R" /opt/mytablino/current && sudo systemctl restart mytablino-web mytablino-admin`.
Retour arrière : refaire le lien vers la version précédente de `releases/`, puis redémarrer.
`.next/static` et `public` ne sont pas copiés par Next dans `standalone` : sans eux, pages sans style ni OCR.

## 7. Services

```bash
sudo cp deploy/systemd/mytablino-*.service deploy/systemd/mytablino-outbox.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now mytablino-web mytablino-admin mytablino-outbox.timer
systemctl status mytablino-web mytablino-admin --no-pager
journalctl -u mytablino-outbox --since "10 min ago" --no-pager
```

## 8. nginx

```bash
sudo cp deploy/nginx/mytablino.conf /etc/nginx/conf.d/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

## 9. Tunnel et DNS

```bash
cloudflared tunnel login
cloudflared tunnel create mytablino
```

- Copier le fichier d'identifiants créé vers `/etc/cloudflared/`, puis `config.example.yml` en `/etc/cloudflared/config.yml` (remplacer `REMPLACER_UUID`).
- `sudo cloudflared tunnel --config /etc/cloudflared/config.yml ingress validate`
- `sudo cloudflared --config /etc/cloudflared/config.yml service install`, puis `sudo systemctl status cloudflared`.
- DNS (tableau de bord Cloudflare, enregistrements « Proxied ») : `mytablino.com` et `*.mytablino.com` en CNAME vers `REMPLACER_UUID.cfargotunnel.com`.
- Le CNAME joker vers un tunnel n'est pas décrit dans la documentation lue le 29/11 : à tester en premier. Sinon, un CNAME par hôte (deux par université : `{slug}` et `{slug}-admin`).

## 10. Pare-feu

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw enable
sudo ufw status verbose
```

Ports 3000, 3001 et 8080 : jamais ouverts. Next écoute sur toutes les interfaces (pas de `HOSTNAME`) : le pare-feu est la barrière.

## 11. Vérifications après installation

- Depuis le VPS : `curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: sup-admin.mytablino.com' http://127.0.0.1:8080/login` → 200.
- Depuis le VPS : `curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Host: sup-admin.mytablino.com' http://127.0.0.1:8080/api/internal/admin-invitation-outbox` → 404 (bloqué par nginx).
- Depuis un autre ordinateur : l'IP du VPS sur les ports 3000, 3001, 8080 ne répond pas.
- Navigateur : `https://mytablino.com` (vitrine), `https://sup-admin.mytablino.com/login`, `https://iscom.mytablino.com/connexion` si l'université existe en production.
- Turnstile : ajouter les hôtes de production (dont `inscription-admin.mytablino.com`) dans le tableau de bord Cloudflare.
- Google : URI de redirection des deux hôtes centraux.

## 12. Non prouvé (29/11)

- Aucun fichier de ce dossier n'a tourné sur Linux (systemd, nginx, cloudflared, ufw).
- CNAME joker vers un tunnel.
- Build sur le VPS (mémoire) et build sans fichier `.env` dans les dossiers des applications.
- Minuteur de l'outbox : hôte `sup-admin` déduit de `apps/admin/src/lib/admin-host.mjs`, jamais exécuté avec le vrai secret.
- Rendu en flux à travers nginx et le tunnel.
