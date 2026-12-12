'use strict';

const express    = require('express');
const nodemailer = require('nodemailer');
const rateLimit  = require('express-rate-limit');
const helmet     = require('helmet');
const cors       = require('cors');
const path       = require('path');
const fs         = require('fs');
const { internalEmail, clientEmail, logoAttachment, EMAIL } = require('./mail');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const app  = express();
app.set('trust proxy', 1);

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, '..');

/* Le site est publié sur https://build-france.fr/construction-renovation/ */
const BASE         = '/construction-renovation';
const SITE_HOST    = (process.env.SITE_HOST || 'build-france.fr').toLowerCase();
const typesLabels = {
  construction: 'Construction neuve',
  renovation: 'Rénovation / Réhabilitation',
  extension: 'Extension / Surélévation',
  amenagement: "Aménagement d'espace",
  autre: 'Autre'
};

/* ── Sécurité de base ──────────────────────────────────────────────────── */
app.use(helmet({
  contentSecurityPolicy: false   // Les pages statiques gèrent leur propre CSP
}));

/* ── Autoriser uniquement votre domaine (CORS) ──────────────────────────── */
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000')
  .split(',')
  .map(o => o.trim());

app.use(cors({
  origin (origin, cb) {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error('CORS refusé'));
  },
  methods: ['POST']
}));

/* ── Redirections 301 (SEO) ────────────────────────────────────────────── */
// www.build-france.fr → https://build-france.fr/...
app.use((req, res, next) => {
  if ((req.hostname || '').toLowerCase() !== `www.${SITE_HOST}`) return next();
  return res.redirect(301, `https://${SITE_HOST}${req.originalUrl}`);
});

// Racine du domaine → page d'accueil du site
app.get('/', (req, res) => res.redirect(301, `${BASE}/`));

// /construction-renovation → /construction-renovation/ (liens relatifs)
// /x.html → /x et /index.html → / (URLs propres, sans doublons)
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const qs = req.originalUrl.slice(req.path.length);
  if (req.path === BASE) return res.redirect(301, `${BASE}/${qs}`);
  if (req.path.startsWith(`${BASE}/`) && /\.html$/.test(req.path)) {
    return res.redirect(301, req.path.replace(/\/index\.html$/, '/').replace(/\.html$/, '') + qs);
  }
  next();
});

/* ── Fichiers à la racine du domaine (lus par Google et les navigateurs) ── */
const LONG_CACHE = 'public, max-age=604800';
app.get('/robots.txt',  (req, res) => res.type('text/plain').sendFile(path.join(ROOT, 'robots.txt')));
app.get('/favicon.ico', (req, res) => res.set('Cache-Control', LONG_CACHE).sendFile(path.join(ROOT, 'favicon.ico')));
app.get('/sitemap.xml', (req, res) => res.redirect(301, `${BASE}/sitemap.xml`));

/* ── Rate-limiting : 5 soumissions / 15 min par IP ─────────────────────── */
const limiter = rateLimit({
  windowMs : 15 * 60 * 1000,
  max      : 5,
  message  : { ok: false, message: 'Trop de demandes. Réessayez dans 15 minutes.' }
});
app.use(`${BASE}/api/contact`, limiter);

/* ── Body JSON ──────────────────────────────────────────────────────────── */
app.use(express.json({ limit: '32kb' }));

/* ── Fichiers statiques sous /construction-renovation/ ──────────────────────
   Seuls les fichiers publics sont servis (jamais server/, package.json, README…). */
const PUBLIC_PATH = /^\/(?:$|assets\/|[a-z0-9-]+$|site\.webmanifest$|sitemap\.xml$)/;
const serveSite = express.static(ROOT, {
  extensions: ['html'],
  index: 'index.html',
  redirect: false,
  dotfiles: 'ignore',
  setHeaders (res, filePath) {
    if (/\.(webp|png|jpg|jpeg|svg|ico|css|js)$/i.test(filePath)) {
      res.setHeader('Cache-Control', LONG_CACHE);
    } else if (/\.(html|xml|webmanifest)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    }
  }
});
app.use(BASE, (req, res, next) => (PUBLIC_PATH.test(req.path) ? serveSite(req, res, next) : next()));

/* ── Transporteur SMTP ───────────────────────────────────────────────────── */
const transporter = nodemailer.createTransport({
  host   : process.env.SMTP_HOST,
  port   : parseInt(process.env.SMTP_PORT || '587', 10),
  secure : process.env.SMTP_SECURE === 'true',   // true = port 465, false = STARTTLS
  auth   : {
    user : process.env.SMTP_USER,
    pass : process.env.SMTP_PASS
  }
});

/* ── Validation minimale ─────────────────────────────────────────────────── */
function validate (body) {
  const { nom, societe, tel, email, type, localisation, message, consent } = body;
  if (typeof nom !== 'string' || nom.trim().length < 2 || nom.trim().length > 120) return 'Nom invalide.';
  if (typeof societe !== 'undefined' && (typeof societe !== 'string' || societe.length > 160)) return 'Nom de société trop long.';
  if (typeof tel !== 'undefined' && (typeof tel !== 'string' || tel.length > 40)) return 'Numéro de téléphone trop long.';
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'E-mail invalide.';
  if (!Object.prototype.hasOwnProperty.call(typesLabels, type)) return 'Type de projet invalide.';
  if (typeof localisation !== 'string' || localisation.trim().length < 2 || localisation.trim().length > 200) return 'Localisation invalide.';
  if (typeof message !== 'string' || message.trim().length < 10 || message.length > 4000) return 'Message invalide.';
  if (consent !== true) return 'Consentement obligatoire.';
  return null;
}

/* ── Route POST /construction-renovation/api/contact ────────────────────────────────────────────── */
app.post(`${BASE}/api/contact`, async (req, res) => {
  const err = validate(req.body);
  if (err) return res.status(422).json({ ok: false, message: err });

  const { nom, societe, email, tel, type, localisation, message } = req.body;
  const data = {
    nom: nom.trim(), societe: (societe || '').trim(), email: email.trim(), tel: (tel || '').trim(),
    typeLabel: typesLabels[type], localisation: localisation.trim(), message: message.trim()
  };
  const from   = process.env.SMTP_FROM || process.env.SMTP_USER;
  const mailTo = process.env.MAIL_TO || EMAIL;

  try {
    // Demande transmise à l'entreprise
    const internal = internalEmail(data);
    await transporter.sendMail({
      from        : `"Site BUILD FRANCE" <${from}>`,
      to          : mailTo,
      replyTo     : data.email,
      subject     : internal.subject,
      text        : internal.text,
      html        : internal.html,
      attachments : [logoAttachment]
    });

    // Accusé de réception au client
    const confirm = clientEmail(data);
    await transporter.sendMail({
      from        : `"BUILD FRANCE" <${from}>`,
      to          : data.email,
      replyTo     : mailTo,
      subject     : confirm.subject,
      text        : confirm.text,
      html        : confirm.html,
      attachments : [logoAttachment]
    });

    return res.json({ ok: true, message: 'Votre demande a bien été envoyée. Nous revenons vers vous sous 48 h ouvrées.' });
  } catch (e) {
    console.error('[mailer]', e);
    return res.status(500).json({ ok: false, message: "Une erreur est survenue lors de l'envoi. Contactez-nous directement au 04 66 23 36 51." });
  }
});

/* ── 404 pour les routes inconnues ──────────────────────────────────────── */
// Page d'accueil renvoyée avec un statut 404 (non indexée) ; <base> pour que
// CSS et images se chargent quelle que soit la profondeur de l'URL demandée.
let notFoundHtml = null;
app.use((req, res) => {
  if (!req.accepts('html')) return res.status(404).json({ ok: false, message: 'Route introuvable.' });
  if (!notFoundHtml) {
    notFoundHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
      .replace('<head>', `<head>\n  <base href="${BASE}/">\n  <meta name="robots" content="noindex">`)
      .replace(/\s*<link rel="canonical"[^>]*>/, '');
  }
  return res.status(404).type('html').send(notFoundHtml);
});

/* ── Démarrage ───────────────────────────────────────────────────────────── */
app.listen(PORT, () => console.log(`BUILD FRANCE server → http://localhost:${PORT}${BASE}/`));
