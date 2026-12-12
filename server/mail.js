'use strict';

/* ── Modèles d'e-mails BUILD FRANCE ─────────────────────────────────────────
   Même charte que le site : blanc, filets gris, un seul accent orange,
   Montserrat pour les titres, Source Sans 3 pour le texte.
   HTML « e-mail safe » (tableaux, styles en ligne). Le logo est joint en
   pièce inline (CID) : il s'affiche même si les images distantes sont bloquées.
   Les polices web s'affichent dans Apple Mail, iOS, Outlook Mac, Samsung Mail… ;
   Gmail et Outlook Windows utilisent la police de repli (Segoe UI / Arial). */

const path = require('path');

const SITE_URL  = 'https://build-france.fr/construction-renovation/';
const PHONE     = '04 66 23 36 51';
const PHONE_URI = '+33466233651';
const EMAIL     = 'contact@build-france.fr';
const LOGO_CID  = 'logo-build-france@build-france.fr';

/* Couleurs du site (assets/css/site.css) */
const C = {
  orange : '#f08a0a',
  link   : '#a84a00',   // --orange-ink : lisible sur blanc
  ink    : '#161616',
  ink2   : '#3a3a3a',
  muted  : '#666666',
  line   : '#dddddd',
  bgAlt  : '#f6f6f6'
};
const TITLE = "'Montserrat', 'Segoe UI', Arial, sans-serif";
const TEXT  = "'Source Sans 3', 'Segoe UI', Arial, sans-serif";
const FONTS_URL = 'https://fonts.googleapis.com/css2?family=Montserrat:wght@700&family=Source+Sans+3:wght@400;600&display=swap';

const esc = s => String(s == null ? '' : s).replace(/[<>&"']/g, c =>
  ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
const nl2br = s => esc(s).replace(/\r?\n/g, '<br>');
const telUri = t => String(t).replace(/[^\d+]/g, '');

/* Pièce jointe inline du logo, à passer dans `attachments` de nodemailer */
const logoAttachment = {
  filename   : 'build-france.png',
  path       : path.join(__dirname, 'assets', 'logo-email.png'),
  cid        : LOGO_CID,
  contentDisposition: 'inline'
};

const P = (html, extra = '') =>
  `<p style="margin:0 0 16px;font-family:${TEXT};font-size:16px;line-height:1.6;color:${C.ink2};${extra}">${html}</p>`;
const A = (href, label) => `<a href="${href}" style="color:${C.link};text-decoration:underline">${label}</a>`;

/* ── Gabarit commun ─────────────────────────────────────────────────────── */
function layout ({ title, preheader, content, logoSrc = `cid:${LOGO_CID}` }) {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(title)}</title>
<link href="${FONTS_URL}" rel="stylesheet">
<style>
  @import url('${FONTS_URL}');
  @media (max-width: 620px) { .px { padding-left: 20px !important; padding-right: 20px !important; } }
</style>
</head>
<body style="margin:0;padding:0;background:#ffffff;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
    <tr><td class="px" style="padding:32px 32px 20px">
      <a href="${SITE_URL}"><img src="${logoSrc}" width="150" height="57" alt="BUILD FRANCE" style="display:block;width:150px;height:auto;border:0;font-family:${TITLE};font-size:20px;font-weight:700;color:${C.orange}"></a>
    </td></tr>
    <tr><td class="px" style="padding:0 32px">
      <div style="height:1px;line-height:1px;font-size:0;background:${C.line}">&nbsp;</div>
    </td></tr>
    <tr><td class="px" style="padding:28px 32px 8px">
      ${content}
    </td></tr>
    <tr><td class="px" style="padding:8px 32px 0">
      <div style="height:1px;line-height:1px;font-size:0;background:${C.line}">&nbsp;</div>
    </td></tr>
    <tr><td class="px" style="padding:16px 32px 32px;font-family:${TEXT};font-size:13px;line-height:1.6;color:${C.muted}">
      <strong style="font-family:${TITLE};font-weight:700;color:${C.ink}">BUILD FRANCE SAS</strong><br>
      6 impasse Jean Macé, 30900 Nîmes<br>
      ${A(`tel:${PHONE_URI}`, PHONE)} · ${A(`mailto:${EMAIL}`, EMAIL)} · ${A(SITE_URL, 'build-france.fr')}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

function details (rows) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border-top:1px solid ${C.line}">
    ${rows.filter(r => r[1]).map(([k, v]) => `<tr>
      <td valign="top" width="130" style="padding:10px 12px 10px 0;width:130px;border-bottom:1px solid ${C.line};font-family:${TEXT};font-size:15px;color:${C.muted}">${k}</td>
      <td valign="top" style="padding:10px 0;border-bottom:1px solid ${C.line};font-family:${TEXT};font-size:15px;color:${C.ink}">${v}</td>
    </tr>`).join('')}
  </table>`;
}

function quote (body) {
  return `<div style="margin:0 0 24px;padding:14px 18px;background:${C.bgAlt};border-left:3px solid ${C.orange};font-family:${TEXT};font-size:15px;line-height:1.6;color:${C.ink2}">${body}</div>`;
}

/* ── E-mail interne : nouvelle demande de devis ─────────────────────────── */
function internalEmail (d, opts = {}) {
  const received = new Date().toLocaleString('fr-FR', {
    timeZone: 'Europe/Paris', dateStyle: 'full', timeStyle: 'short'
  });
  const reply = `mailto:${encodeURIComponent(d.email)}?subject=${encodeURIComponent(`Votre demande de devis - BUILD FRANCE`)}`;

  const content = `
    <h1 style="margin:0 0 6px;font-family:${TITLE};font-size:20px;font-weight:700;line-height:1.3;color:${C.ink}">Nouvelle demande de devis</h1>
    ${P(`${esc(d.typeLabel)} · ${esc(d.localisation)}`, `color:${C.muted};margin-bottom:22px`)}
    ${details([
      ['Nom', esc(d.nom)],
      ['Société', d.societe ? esc(d.societe) : ''],
      ['E-mail', A(`mailto:${esc(d.email)}`, esc(d.email))],
      ['Téléphone', d.tel ? A(`tel:${esc(telUri(d.tel))}`, esc(d.tel)) : ''],
      ['Projet', esc(d.typeLabel)],
      ['Localisation', esc(d.localisation)]
    ])}
    <h2 style="margin:0 0 10px;font-family:${TITLE};font-size:15px;font-weight:700;color:${C.ink}">Message</h2>
    ${quote(nl2br(d.message))}
    ${P(`${A(esc(reply), `Répondre à ${esc(d.nom)}`)}${d.tel ? ` ou appeler le ${A(`tel:${esc(telUri(d.tel))}`, esc(d.tel))}` : ''}.`)}
    ${P(`Reçu le ${esc(received)} depuis le formulaire de contact du site.`, `font-size:13px;color:${C.muted}`)}`;

  const text = `Nouvelle demande de devis
${d.typeLabel} · ${d.localisation}

Nom          : ${d.nom}${d.societe ? `\nSociété      : ${d.societe}` : ''}
E-mail       : ${d.email}${d.tel ? `\nTéléphone    : ${d.tel}` : ''}
Projet       : ${d.typeLabel}
Localisation : ${d.localisation}

Message :
${d.message}

Reçu le ${received} depuis le formulaire de contact de build-france.fr/construction-renovation`;

  return {
    subject: `[Devis] ${d.typeLabel} - ${d.nom}`,
    html: layout({ title: 'Nouvelle demande de devis', preheader: `${d.nom} · ${d.typeLabel} · ${d.localisation}`, content, logoSrc: opts.logoSrc }),
    text
  };
}

/* ── Accusé de réception envoyé au client ───────────────────────────────── */
/* « votre projet de construction neuve », « votre projet d'extension », « votre projet » (Autre) */
function projectPhrase (label) {
  if (!label || label === 'Autre') return 'votre projet';
  const l = label.toLowerCase();
  return `votre projet ${/^[aeiouyhàâéèêëîïôûü]/i.test(l) ? 'd’' : 'de '}${l}`;
}

function clientEmail (d, opts = {}) {
  const content = `
    ${P(`Bonjour ${esc(d.nom)},`)}
    ${P(`Merci pour votre message. Nous avons bien reçu votre demande concernant ${esc(projectPhrase(d.typeLabel))} à ${esc(d.localisation)}.`)}
    ${P(`Nous vous recontactons sous 48&nbsp;heures ouvrées pour en parler avec vous et, si nécessaire, convenir d'une visite sur place avant d'établir notre offre.`)}
    ${P('Pour mémoire, voici votre message&nbsp;:', 'margin-bottom:10px')}
    ${quote(nl2br(d.message))}
    ${P(`Pour ajouter une précision, répondez simplement à cet e-mail ou appelez-nous au ${A(`tel:${PHONE_URI}`, PHONE)}, du lundi au vendredi.`)}
    ${P(`Cordialement,<br><strong style="font-family:${TITLE};font-weight:700;color:${C.ink}">L'équipe BUILD FRANCE</strong><br>Construction &amp; Rénovation`, 'margin-bottom:24px')}`;

  const text = `Bonjour ${d.nom},

Merci pour votre message. Nous avons bien reçu votre demande concernant ${projectPhrase(d.typeLabel)} à ${d.localisation}.

Nous vous recontactons sous 48 heures ouvrées pour en parler avec vous et, si nécessaire, convenir d'une visite sur place avant d'établir notre offre.

Pour mémoire, voici votre message :
${d.message}

Pour ajouter une précision, répondez simplement à cet e-mail ou appelez-nous au ${PHONE}, du lundi au vendredi.

Cordialement,
L'équipe BUILD FRANCE
Construction & Rénovation

BUILD FRANCE SAS · 6 impasse Jean Macé, 30900 Nîmes
${PHONE} · ${EMAIL} · ${SITE_URL}`;

  return {
    subject: 'Votre demande a bien été reçue - BUILD FRANCE',
    html: layout({ title: 'Votre demande a bien été reçue', preheader: 'Nous vous recontactons sous 48 heures ouvrées.', content, logoSrc: opts.logoSrc }),
    text
  };
}

module.exports = { internalEmail, clientEmail, logoAttachment, EMAIL };
