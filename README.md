# BUILD FRANCE - Site vitrine Construction & Rénovation

Site vitrine statique + backend Express/Nodemailer pour le formulaire de contact.

**Adresse du site : <https://build-france.fr/construction-renovation/>**

| Page | URL |
|---|---|
| Présentation (accueil) | `https://build-france.fr/construction-renovation/` |
| Domaines de compétences | `https://build-france.fr/construction-renovation/domaines` |
| Contact | `https://build-france.fr/construction-renovation/contact` |
| API du formulaire | `POST https://build-france.fr/construction-renovation/api/contact` |

Redirections 301 gérées par le serveur Node.js (`server/index.js`) :

- `https://build-france.fr/` → `https://build-france.fr/construction-renovation/`
- `https://www.build-france.fr/...` → `https://build-france.fr/...`
- ancien sous-domaine `https://construction-renovation.build-france.fr/...` → `https://build-france.fr/construction-renovation/...`
- `/construction-renovation/domaines.html` → `/construction-renovation/domaines` (URLs sans `.html`)

`/robots.txt` et `/favicon.ico` sont servis à la racine du domaine. Seuls les fichiers publics (pages, `assets/`, `site.webmanifest`, `sitemap.xml`) sont servis : `server/`, `package.json`, `README.md`, `.env`, etc. ne sont jamais exposés.

---

## Structure du projet

```
Construction-Renovation-BuildFrance/
├── assets/
│   ├── css/site.css        ← styles
│   ├── js/site.js          ← animations + soumission du formulaire
│   └── img/
│       ├── logo-build-france.svg   ← logo vectoriel (header + footer)
│       ├── logo-build-france.png   ← logo 1200 px fond transparent (Google, réseaux)
│       ├── favicon.svg             ← « B » vectoriel fond transparent
│       ├── favicon-48/96.png, icon-192/512.png, apple-touch-icon.png
│       └── photos/
├── server/
│   └── index.js            ← serveur Express + route /api/contact
├── index.html
├── domaines.html
├── contact.html
├── favicon.ico             ← servi à la racine : https://build-france.fr/favicon.ico
├── robots.txt              ← servi à la racine : https://build-france.fr/robots.txt
├── sitemap.xml             ← https://build-france.fr/construction-renovation/sitemap.xml
├── site.webmanifest
├── .env.example            ← modèle de configuration (à copier en .env)
├── .gitignore
└── package.json
```

---

## Déploiement sur Ubuntu (serveur dédié / VPS)

### 1. Prérequis système

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git nginx certbot python3-certbot-nginx
```

### 2. Installer Node.js 20 LTS (via NodeSource)

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # doit afficher v20.x.x
```

### 3. Activer pnpm et installer PM2

```bash
corepack enable
pnpm --version
pnpm add -g pm2
```

### 4. Cloner le dépôt et installer les dépendances

```bash
# Remplacez l'URL par votre dépôt Git
git clone https://github.com/Adameelmadani/Construction-Renovation-BuildFrance.git /var/www/construction-renovation-buildfrance
cd /var/www/construction-renovation-buildfrance
pnpm install --prod --frozen-lockfile
```

### 5. Configurer les variables d'environnement

```bash
cp .env.example .env
nano .env     # remplir SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, etc.
chmod 600 .env
```

Variables clés à renseigner dans `.env` :

| Variable | Exemple | Description |
|---|---|---|
| `PORT` | `3000` | Port local du serveur Node.js |
| `ALLOWED_ORIGINS` | `https://build-france.fr,https://www.build-france.fr` | Domaines autorisés (CORS) |
| `SITE_HOST` | `build-france.fr` | (optionnel) Domaine principal utilisé pour les redirections 301 |
| `MAIL_TO` | `contact@build-france.fr` | Adresse qui reçoit les devis |
| `SMTP_HOST` | `mail.build-france.fr` | Hôte SMTP de votre hébergeur |
| `SMTP_PORT` | `587` | 587 pour STARTTLS, 465 pour SSL |
| `SMTP_SECURE` | `false` | `true` si port 465 |
| `SMTP_USER` | `contact@build-france.fr` | Login SMTP |
| `SMTP_PASS` | `•••` | Mot de passe SMTP |
| `SMTP_FROM` | `contact@build-france.fr` | Adresse expéditeur des e-mails |

> **Gmail / Google Workspace** : activez la validation en deux étapes puis créez un [mot de passe d'application](https://myaccount.google.com/apppasswords) dédié. N'utilisez pas votre mot de passe principal.

### 6. Lancer l'application avec PM2

```bash
cd /var/www/construction-renovation-buildfrance
pm2 start server/index.js --name construction-renovation-buildfrance
pm2 save                     # sauvegarde la liste des processus
pm2 startup systemd          # (suivre la commande affichée)
```

Vérification :

```bash
pm2 status
pm2 logs construction-renovation-buildfrance --lines 30
```

### 7. Configurer Nginx comme reverse-proxy

Créez le fichier de configuration Nginx :

```bash
sudo nano /etc/nginx/sites-available/construction-renovation-buildfrance
```

Collez ce contenu. Tout le domaine `build-france.fr` est envoyé à Node.js, qui gère lui-même la redirection de la racine vers `/construction-renovation/`, de `www` et de l'ancien sous-domaine :

```nginx
sudo tee /etc/nginx/sites-available/construction-renovation-buildfrance > /dev/null <<'EOF'
server {
    listen 80;
    listen [::]:80;
    server_name build-france.fr www.build-france.fr construction-renovation.build-france.fr;

    # En-têtes de sécurité
    add_header X-Frame-Options        "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy        "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy     "geolocation=()" always;

    # Route API → Node.js
    location /api/ {
        proxy_pass           http://127.0.0.1:3000;
        proxy_http_version   1.1;
        proxy_set_header     Upgrade $http_upgrade;
        proxy_set_header     Connection 'upgrade';
        proxy_set_header     Host $host;
        proxy_set_header     X-Real-IP $remote_addr;
        proxy_set_header     X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header     X-Forwarded-Proto $scheme;
        proxy_cache_bypass   $http_upgrade;
        client_max_body_size 32k;
    }

    # Fichiers statiques → Node.js (sert les HTML, CSS, JS, images)
    location / {
        proxy_pass         http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header   Host $host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
    }
}
EOF
```

Activer et recharger Nginx :

```bash
sudo ln -s /etc/nginx/sites-available/construction-renovation-buildfrance /etc/nginx/sites-enabled/
sudo nginx -t          # vérifie la syntaxe
sudo systemctl reload nginx
```

### 8. Certificat SSL gratuit avec Let's Encrypt

```bash
sudo certbot --nginx -d build-france.fr -d www.build-france.fr -d construction-renovation.build-france.fr
```

> Gardez l'ancien sous-domaine `construction-renovation.build-france.fr` (DNS + certificat) : il redirige en 301 vers la nouvelle adresse, ce qui conserve le référencement déjà acquis. Les enregistrements DNS `A` de `build-france.fr` et `www.build-france.fr` doivent pointer vers l'IP du serveur.

Certbot modifie automatiquement la configuration Nginx. Le renouvellement est automatique via le timer systemd `certbot.timer`.

Vérification :

```bash
sudo certbot renew --dry-run
```

### 9. Mettre à jour le site

```bash
cd /var/www/construction-renovation-buildfrance
git pull
corepack pnpm install --prod --frozen-lockfile    # si de nouveaux packages ont été ajoutés
pm2 reload construction-renovation-buildfrance
```

### 10. Consulter les logs

```bash
pm2 logs construction-renovation-buildfrance          # logs en temps réel
pm2 logs construction-renovation-buildfrance --lines 100   # 100 dernières lignes
journalctl -u nginx -n 50     # logs Nginx
```

---

## Test local

```bash
cp .env.example .env
# Remplir les variables SMTP dans .env
pnpm install
pnpm start
# Ouvrir http://localhost:3000/construction-renovation/
```

> En local, mettez `ALLOWED_ORIGINS=http://localhost:3000` dans `.env` pour pouvoir tester le formulaire.

---

## Logo et icônes

- Header et footer utilisent `assets/img/logo-build-france.svg` (vectoriel : net sur tous les écrans, y compris Retina).
- Les favicons (`favicon.ico`, `favicon.svg`, `favicon-48/96.png`, `icon-192/512.png`, `apple-touch-icon.png`) contiennent uniquement le « B », sur fond transparent.
- Après un changement de logo ou d'icône, incrémentez le paramètre `?v=` de `site.css` / `site.js` dans les 3 pages HTML pour forcer le rafraîchissement du cache navigateur.

---

## Référencement (SEO)

Déjà en place dans le code :

- Titres et descriptions de page commençant par la marque « Build France ».
- Données structurées JSON-LD (`WebSite`, `Organization` / `GeneralContractor` avec logo, adresse, téléphone, horaires, SIRET, `BreadcrumbList`, `ContactPage`).
- Balises Open Graph / Twitter, `canonical`, `hreflang`, `sitemap.xml` (avec images), `robots.txt`.
- URLs propres sans `.html` et redirections 301 depuis les anciennes adresses.

Si vous ajoutez une page : ajoutez-la dans `sitemap.xml` (avec la date du jour dans `<lastmod>`), donnez-lui une balise `canonical` en `https://build-france.fr/construction-renovation/...` et liez-la depuis le menu.

---

## Notes de sécurité

- Le fichier `.env` est dans `.gitignore` : ne le commitez jamais.
- Le rate-limiting est configuré à **5 soumissions / 15 min par IP** (`server/index.js`).
- La route `/api/contact` accepte uniquement les origines listées dans `ALLOWED_ORIGINS`.
- Toutes les entrées utilisateur sont échappées avant d'être insérées dans le corps de l'e-mail.
