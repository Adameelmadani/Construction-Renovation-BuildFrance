'use strict';

const express    = require('express');
const nodemailer = require('nodemailer');
const rateLimit  = require('express-rate-limit');
const helmet     = require('helmet');
const cors       = require('cors');
const path       = require('path');
const fs         = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const app  = express();
app.set('trust proxy', 1);

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, '..');

/* Le site est publié sur https://build-france.fr/construction-renovation/ */
const BASE         = '/construction-renovation';
const SITE_HOST    = (process.env.SITE_HOST || 'build-france.fr').toLowerCase();
const LEGACY_HOSTS = ['construction-renovation.build-france.fr', `www.${SITE_HOST}`];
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
// Ancien sous-domaine et www → https://build-france.fr/construction-renovation/...
app.use((req, res, next) => {
  const host = (req.hostname || '').toLowerCase();
  if (!LEGACY_HOSTS.includes(host)) return next();
  let p = req.path;
  if (host === 'construction-renovation.build-france.fr' && !p.startsWith(BASE)) p = BASE + p;
  p = p.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
  const qs = req.originalUrl.slice(req.path.length);
  return res.redirect(301, `https://${SITE_HOST}${p}${qs}`);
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

/* ── Sanitize basique (retire balises HTML) ─────────────────────────────── */
const esc = s => String(s || '').replace(/[<>&"]/g, c =>
  ({ '<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;' }[c]));

/* ── Route POST /construction-renovation/api/contact ────────────────────────────────────────────── */
app.post(`${BASE}/api/contact`, async (req, res) => {
  const err = validate(req.body);
  if (err) return res.status(422).json({ ok: false, message: err });

  const { nom, societe, email, tel, type, localisation, message } = req.body;

  const typeLabel = typesLabels[type] || esc(type);
  const socTxt    = societe ? `\nSociété : ${esc(societe)}` : '';
  const telTxt    = tel     ? `\nTéléphone : ${esc(tel)}`   : '';

  const textBody = `
Nouvelle demande de devis - build-france.fr/construction-renovation
==========================================

Nom       : ${esc(nom)}${socTxt}
E-mail    : ${esc(email)}${telTxt}
Projet    : ${typeLabel}
Lieu      : ${esc(localisation)}

Message
-------
${esc(message)}

---
Envoyé depuis le formulaire de contact de build-france.fr/construction-renovation
`.trim();

  const htmlBody = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e0e0e0;border-radius:6px">
  <h2 style="margin:0 0 20px;color:#161616;font-size:18px">Nouvelle demande de devis</h2>
  <table style="width:100%;border-collapse:collapse;font-size:14px">
    <tr><td style="padding:8px 12px;background:#f6f6f6;font-weight:bold;width:38%;border-bottom:1px solid #ddd">Nom</td><td style="padding:8px 12px;border-bottom:1px solid #ddd">${esc(nom)}</td></tr>
    ${societe ? `<tr><td style="padding:8px 12px;background:#f6f6f6;font-weight:bold;border-bottom:1px solid #ddd">Société</td><td style="padding:8px 12px;border-bottom:1px solid #ddd">${esc(societe)}</td></tr>` : ''}
    <tr><td style="padding:8px 12px;background:#f6f6f6;font-weight:bold;border-bottom:1px solid #ddd">E-mail</td><td style="padding:8px 12px;border-bottom:1px solid #ddd"><a href="mailto:${esc(email)}">${esc(email)}</a></td></tr>
    ${tel ? `<tr><td style="padding:8px 12px;background:#f6f6f6;font-weight:bold;border-bottom:1px solid #ddd">Téléphone</td><td style="padding:8px 12px;border-bottom:1px solid #ddd"><a href="tel:${esc(tel)}">${esc(tel)}</a></td></tr>` : ''}
    <tr><td style="padding:8px 12px;background:#f6f6f6;font-weight:bold;border-bottom:1px solid #ddd">Type de projet</td><td style="padding:8px 12px;border-bottom:1px solid #ddd">${typeLabel}</td></tr>
    <tr><td style="padding:8px 12px;background:#f6f6f6;font-weight:bold;border-bottom:1px solid #ddd">Localisation</td><td style="padding:8px 12px;border-bottom:1px solid #ddd">${esc(localisation)}</td></tr>
  </table>
  <div style="margin-top:20px;padding:16px;background:#fff4e8;border-left:4px solid #f08a0a;border-radius:0 4px 4px 0">
    <strong style="display:block;margin-bottom:8px;color:#161616">Message</strong>
    <p style="margin:0;white-space:pre-wrap;font-size:14px;color:#3a3a3a">${esc(message)}</p>
  </div>
  <p style="margin:24px 0 0;font-size:12px;color:#666">Message envoyé depuis le formulaire de contact de <a href="https://build-france.fr/construction-renovation/">build-france.fr/construction-renovation</a>.</p>
</div>`;

  try {
    await transporter.sendMail({
      from    : `"Site BUILD FRANCE" <${process.env.SMTP_FROM || process.env.SMTP_USER}>`,
      to      : process.env.MAIL_TO || 'contact@build-france.fr',
      replyTo : email,
      subject : `[Devis] ${typeLabel} - ${esc(nom)}`,
      text    : textBody,
      html    : htmlBody
    });

    // Accusé de réception à l'expéditeur
    await transporter.sendMail({
      from    : `"BUILD FRANCE" <${process.env.SMTP_FROM || process.env.SMTP_USER}>`,
      to      : email,
      subject : 'Votre demande a bien été reçue - BUILD FRANCE',
      text    : `Bonjour ${esc(nom)},\n\nNous avons bien reçu votre demande et revenons vers vous sous 48 h ouvrées.\n\nCordialement,\nL'équipe BUILD FRANCE Construction & Rénovation\n04 66 23 36 51 · contact@build-france.fr`,
      html    : `<p>Bonjour <strong>${esc(nom)}</strong>,</p><p>Nous avons bien reçu votre demande et revenons vers vous sous 48&nbsp;h ouvrées.</p><p>Cordialement,<br><strong>L'équipe BUILD FRANCE Construction &amp; Rénovation</strong><br>04 66 23 36 51 · contact@build-france.fr</p>`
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
