# BUILD FRANCE — Site vitrine

Site vitrine statique + backend Express/Nodemailer pour le formulaire de contact.

---

## Structure du projet

```
Construction-Renovation-BuildFrance/
├── assets/
│   ├── css/site.css        ← styles
│   ├── js/site.js          ← animations + soumission du formulaire
│   └── img/                ← logos, photos
├── server/
│   └── index.js            ← serveur Express + route /api/contact
├── index.html
├── domaines.html
├── contact.html
├── robots.txt
├── sitemap.xml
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

### 3. Installer PM2 (gestionnaire de processus)

```bash
sudo npm install -g pm2
```

### 4. Cloner le dépôt et installer les dépendances

```bash
# Remplacez l'URL par votre dépôt Git
git clone https://github.com/Adameelmadani/Construction-Renovation-BuildFrance.git /var/www/construction-renovation-buildfrance
cd /var/www/construction-renovation-buildfrance
npm install --omit=dev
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
| `ALLOWED_ORIGINS` | `https://construction-renovation.build-france.fr,https://construction-renovation.build-france.fr` | Domaines autorisés (CORS) |
| `MAIL_TO` | `contact@build-france.fr` | Adresse qui reçoit les devis |
| `SMTP_HOST` | `mail.construction-renovation.build-france.fr` | Hôte SMTP de votre hébergeur |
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

Collez ce contenu (remplacez `construction-renovation.build-france.fr` par votre domaine) :

```nginx
server {
    listen 80;
    server_name construction-renovation.build-france.fr;

    # Rediriger vers HTTPS
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name construction-renovation.build-france.fr;

    # Certificat SSL — rempli automatiquement par Certbot
    ssl_certificate     /etc/letsencrypt/live/construction-renovation.build-france.fr/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/construction-renovation.build-france.fr/privkey.pem;
    include             /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam         /etc/letsencrypt/ssl-dhparams.pem;

    # En-têtes de sécurité
    add_header X-Frame-Options           "SAMEORIGIN"   always;
    add_header X-Content-Type-Options    "nosniff"      always;
    add_header Referrer-Policy           "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy        "geolocation=()" always;

    # Route API → Node.js
    location /api/ {
        proxy_pass         http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header   Upgrade $http_upgrade;
        proxy_set_header   Connection 'upgrade';
        proxy_set_header   Host $host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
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
```

Activer et recharger Nginx :

```bash
sudo ln -s /etc/nginx/sites-available/construction-renovation-buildfrance /etc/nginx/sites-enabled/
sudo nginx -t          # vérifie la syntaxe
sudo systemctl reload nginx
```

### 8. Certificat SSL gratuit avec Let's Encrypt

```bash
sudo certbot --nginx -d construction-renovation.build-france.fr
```

Certbot modifie automatiquement la configuration Nginx. Le renouvellement est automatique via le timer systemd `certbot.timer`.

Vérification :

```bash
sudo certbot renew --dry-run
```

### 9. Mettre à jour le site

```bash
cd /var/www/construction-renovation-buildfrance
git pull
npm install --omit=dev    # si de nouveaux packages ont été ajoutés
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
npm install
npm start
# Ouvrir http://localhost:3000
```

---

## Notes de sécurité

- Le fichier `.env` est dans `.gitignore` : ne le commitez jamais.
- Le rate-limiting est configuré à **5 soumissions / 15 min par IP** (`server/index.js`).
- La route `/api/contact` accepte uniquement les origines listées dans `ALLOWED_ORIGINS`.
- Toutes les entrées utilisateur sont échappées avant d'être insérées dans le corps de l'e-mail.
