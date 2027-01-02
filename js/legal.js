// The legal details the site must show, and what people agree to. Pages: js/pages/legal.js.
// Names, contacts and the record period come from Admin → Setup → Settings → Legal & complaints.
import { phonesOf } from './ui.js';

/** Change this (and the text on the page) together: it is saved with every agreement. */
export const POLICY_VERSION = '2027-01-02';

/** Who answers complaints. The lab's own phone and email stand in until the officer's are filled in. */
export const officerOf = (s = {}) => ({
  name: String(s.grievance_name || '').trim(),
  role: String(s.grievance_role || '').trim() || 'Grievance Officer',
  phone: String(s.grievance_phone || '').trim() || phonesOf(s)[0] || '',
  email: String(s.grievance_email || '').trim() || String(s.email || '').trim(),
});

/** Details the law asks for that are still empty: shown to the admin, never to patients. */
export const legalMissing = (s = {}) => [
  ['legal_name', 'the legal name of the business or its owner'],
  ['grievance_name', 'the Grievance Officer’s name'],
  ['email', 'an email address'],
].filter(([k]) => !String(s[k] || '').trim()).map(([, t]) => t);

export const REQUEST_KINDS = {
  copy: 'A copy of my data',
  correct: 'Correct my data',
  delete: 'Delete my account',
  withdraw: 'Withdraw my consent',
  nominate: 'Name someone to act for me',
  complaint: 'Make a complaint',
};

/** Under 18 in Indian data law. An empty age isn't a child: the form asks for the age itself. */
export const isChild = (age) => age !== '' && age != null && Number(age) >= 0 && Number(age) < 18;

/** The signed-in person's own data as plain text they can read, print or keep. */
export function dataAsText({ settings = {}, profile = {}, family = [], bookings = [], invoices = [], consents = [] }) {
  const skip = new Set(['id', 'user_id', 'family_member_id', 'invoice_id', 'booking_id', 'report_path', 'prescription_path', 'notify_prefs', 'role', 'lab_id']);
  const show = (v) => (v && typeof v === 'object' ? (Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? [x.name, x.final ?? x.amount, x.mode].filter((y) => y != null && y !== '').join(' ') : String(x))).join('; ') : JSON.stringify(v)) : String(v));
  const rows = (o) => Object.entries(o || {}).filter(([k, v]) => !skip.has(k) && v != null && v !== '' && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `  ${k.replace(/_/g, ' ')}: ${show(v)}`).join('\n');
  const part = (title, list) => `${title}\n${'-'.repeat(title.length)}\n${list.length ? list.map(rows).join('\n\n') : '  None'}\n`;
  return [`${settings.lab_name || 'The lab'}: your data`, '', part('Your profile', [profile]), part('Family members', family), part('Bookings', bookings), part('Bills', invoices), part('What you agreed to', consents),
    'Reports and prescriptions are files: download them from My tests.'].join('\n');
}
