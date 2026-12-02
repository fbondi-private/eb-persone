// Indirizzo del database e chiavi PUBBLICHE: da sole non aprono nulla.
// Ogni dato passa dalle regole del database (schema «hr»), dopo l'accesso con
// password e codice dell'app di autenticazione.
window.CONFIG = {
  SUPABASE_URL: 'https://hnndwoigwaigqnlrwstv.supabase.co',
  PUBLISHABLE_KEY: 'sb_publishable_y8IqWK-k0DSL1TT1snGUXw_6wLwC_Cw',
  // controllo anti-robot di Cloudflare: lo stesso widget del cockpit (Supabase
  // ha un solo segreto per progetto); il nome del sito va aggiunto al widget
  TURNSTILE_SITE_KEY: '0x4AAAAAAFJUbDVx1NsKZRIb',
  // nome del bucket dei documenti
  BUCKET: 'personale',
};
