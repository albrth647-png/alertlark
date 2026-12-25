export const APP_CSS = `:root {
  --color-primary: #0f172a;
  --color-on-primary: #ffffff;
  --color-secondary: #1e293b;
  --color-accent: #22c55e;
  --color-on-accent: #0f172a;
  --color-background: #020617;
  --color-foreground: #f8fafc;
  --color-card: #0e1223;
  --color-muted: #1a1e2f;
  --color-muted-foreground: #94a3b8;
  --color-border: #334155;
  --color-destructive: #ef4444;
  --space-xs: 4px;
  --space-sm: 8px;
  --space-md: 16px;
  --space-lg: 24px;
  --space-xl: 32px;
  --space-2xl: 48px;
  --space-3xl: 64px;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  --font-sans: "IBM Plex Sans", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  color-scheme: dark;
  scroll-behavior: smooth;
}

body {
  margin: 0;
  background: var(--color-background);
  color: var(--color-foreground);
  font-family: var(--font-sans);
  font-size: 16px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

h1,
h2,
h3,
h4,
.eyebrow,
.plan-price,
.metric-value,
.btn,
.step-number,
.method-badge,
.signature-tag,
.brand,
code,
pre {
  font-family: var(--font-mono);
}

h1,
h2,
h3,
h4 {
  margin: 0 0 12px;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

h1 {
  font-size: clamp(2.25rem, 6vw, 4rem);
  font-weight: 700;
}

h2 {
  font-size: clamp(1.6rem, 3.5vw, 2.4rem);
  font-weight: 700;
}

h3 {
  font-size: 1.15rem;
  font-weight: 600;
}

h4 {
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--color-muted-foreground);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

p {
  margin: 0 0 12px;
}

a {
  color: inherit;
}

code {
  font-size: 0.88em;
  background: var(--color-muted);
  border: 1px solid var(--color-border);
  border-radius: 4px;
  padding: 1px 5px;
  overflow-wrap: anywhere;
}

.container {
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: 0 24px;
}

.skip-link {
  position: absolute;
  top: -100px;
  left: 16px;
  z-index: 20;
  background: var(--color-accent);
  color: var(--color-on-accent);
  padding: 10px 14px;
  border-radius: 8px;
  font-weight: 600;
}

.skip-link:focus {
  top: 12px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

:focus-visible {
  outline: 2px solid var(--color-foreground);
  outline-offset: 3px;
}

/* Header */
.site-header {
  border-bottom: 1px solid var(--color-border);
  background: rgba(2, 6, 23, 0.92);
}

.header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 68px;
  flex-wrap: wrap;
  padding-top: 10px;
  padding-bottom: 10px;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-weight: 700;
  font-size: 1.05rem;
  text-decoration: none;
  letter-spacing: -0.01em;
}

.brand-mark {
  display: block;
  flex: none;
}

.site-nav {
  display: flex;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
  font-size: 0.92rem;
}

.site-nav a {
  color: var(--color-muted-foreground);
  text-decoration: none;
  transition: color 160ms ease;
}

.site-nav a:hover {
  color: var(--color-foreground);
}

/* Buttons */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 10px 20px;
  border-radius: 8px;
  border: 1px solid transparent;
  font-size: 0.92rem;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  transition:
    background-color 180ms ease,
    border-color 180ms ease,
    color 180ms ease,
    transform 180ms ease;
}

.btn-primary {
  background: var(--color-accent);
  color: var(--color-on-accent);
}

.btn-primary:hover {
  background: #16a34a;
  transform: translateY(-1px);
}

.btn-secondary {
  background: transparent;
  color: var(--color-foreground);
  border-color: var(--color-border);
}

.btn-secondary:hover {
  background: var(--color-card);
  border-color: var(--color-muted-foreground);
}

.btn-danger {
  background: rgba(239, 68, 68, 0.16);
  border-color: rgba(239, 68, 68, 0.55);
  color: #fecaca;
}

.btn-danger:hover {
  background: rgba(239, 68, 68, 0.28);
  border-color: #f87171;
}

.report-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
  margin: 0 0 16px;
}

.report-facts dt {
  color: var(--color-muted-foreground);
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.report-facts dd {
  margin: 4px 0 0;
  font-weight: 600;
}

.legal-page {
  max-width: 860px;
}

.legal-page section {
  margin: 22px 0;
}

.legal-page ul {
  padding-left: 20px;
}

.btn-sm {
  min-height: 38px;
  padding: 7px 14px;
  font-size: 0.84rem;
}

.btn-block {
  width: 100%;
}

.btn-inline-disabled {
  color: var(--color-muted-foreground);
  border-bottom: 1px dotted var(--color-border);
  cursor: not-allowed;
}

.hero-beta-note {
  margin-top: 14px;
  font-size: 0.88rem;
  color: var(--color-muted-foreground);
}

.inline-form {
  display: inline-flex;
  margin: 0;
}

/* Sections */
.section {
  padding: 72px 0;
  border-top: 1px solid rgba(51, 65, 85, 0.45);
}

.section--tight {
  padding: 40px 0;
}

.section-header {
  max-width: 760px;
  margin-bottom: 36px;
}

.eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  color: var(--color-accent);
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.eyebrow-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--color-accent);
  flex: none;
}

.section-lead {
  color: var(--color-muted-foreground);
  font-size: 1.02rem;
  max-width: 720px;
}

/* Hero */
.hero {
  padding: 72px 0 64px;
  background:
    radial-gradient(ellipse 60% 50% at 50% -10%, rgba(34, 197, 94, 0.1), transparent 70%);
}

.hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 48px;
  align-items: center;
}

.hero-lead {
  color: var(--color-muted-foreground);
  font-size: 1.1rem;
  max-width: 620px;
}

.text-accent {
  color: var(--color-accent);
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin: 24px 0 8px;
}

.proof-list {
  list-style: none;
  margin: 24px 0 0;
  padding: 0;
  display: grid;
  gap: 8px;
  color: var(--color-muted-foreground);
  font-size: 0.92rem;
}

.proof-list li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.proof-list .icon {
  color: var(--color-accent);
  flex: none;
  margin-top: 3px;
}

.proof-list--stack {
  margin-top: 20px;
}

/* Terminal */
.hero-figure {
  margin: 0;
}

.terminal {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 20px 25px rgba(0, 0, 0, 0.25);
}

.terminal-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--color-border);
  font-size: 0.72rem;
  color: var(--color-muted-foreground);
  flex-wrap: wrap;
}

.terminal-dots {
  display: inline-flex;
  gap: 5px;
}

.terminal-dots span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-border);
}

.terminal-title {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.terminal-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--color-accent);
  white-space: nowrap;
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--color-accent);
}

.terminal-body {
  padding: 14px;
  overflow-x: auto;
}

.diff {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.65;
  white-space: pre;
}

.diff-line {
  display: block;
  padding: 1px 4px;
  border-radius: 3px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.diff-line--context {
  color: var(--color-muted-foreground);
}

.diff-line--remove {
  background: rgba(239, 68, 68, 0.12);
  color: #fca5a5;
}

.diff-line--add {
  background: rgba(34, 197, 94, 0.12);
  color: #86efac;
}

.diff-line--meta {
  color: var(--color-muted-foreground);
  font-size: 0.78em;
}

.diff-sign {
  display: inline-block;
  width: 1ch;
  margin-right: 4px;
}

.terminal-footer {
  display: grid;
  gap: 6px;
  padding: 12px 14px;
  border-top: 1px solid var(--color-border);
  font-size: 0.7rem;
  color: var(--color-muted-foreground);
  overflow-wrap: anywhere;
}

.method-badge {
  display: inline-block;
  background: rgba(34, 197, 94, 0.15);
  color: var(--color-accent);
  border-radius: 4px;
  padding: 1px 6px;
  margin-right: 8px;
  font-size: 0.7rem;
  font-weight: 600;
}

.signature-tag {
  color: var(--color-muted-foreground);
}

/* Pain cards */
.pain-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.pain-card {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  padding: 24px;
  transition: border-color 180ms ease;
}

.pain-card:hover {
  border-color: var(--color-muted-foreground);
}

.pain-kicker {
  display: inline-block;
  color: var(--color-accent);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  margin-bottom: 10px;
}

.pain-card h3 {
  font-size: 1.12rem;
}

.pain-card p {
  margin: 0;
  color: var(--color-muted-foreground);
  font-size: 0.95rem;
}

/* Steps */
.steps-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 18px;
}

.step {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  padding: 22px;
}

.step-number {
  display: block;
  color: var(--color-accent);
  font-size: 0.8rem;
  font-weight: 600;
  margin-bottom: 12px;
}

.step h3 {
  font-size: 1rem;
}

.step p {
  margin: 0;
  color: var(--color-muted-foreground);
  font-size: 0.9rem;
}

/* Evidence report preview */
.report-preview {
  margin-bottom: 24px;
}

.report-window {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: 16px;
  padding: 28px;
}

.report-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}

.report-head h3 {
  margin: 8px 0 0;
  font-size: 1.1rem;
}

.report-badge {
  display: inline-block;
  background: rgba(245, 158, 11, 0.14);
  color: #fbbf24;
  border: 1px solid rgba(245, 158, 11, 0.4);
  border-radius: 999px;
  padding: 2px 9px;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  white-space: nowrap;
}

.report-meta {
  margin: 0;
  color: var(--color-muted-foreground);
  font-size: 0.85rem;
}

.report-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 20px;
}

.metric {
  background: var(--color-background);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.metric-value {
  color: var(--color-foreground);
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1.15;
}

.metric-label {
  color: var(--color-muted-foreground);
  font-size: 0.8rem;
  line-height: 1.4;
}

.report-block {
  border-top: 1px solid var(--color-border);
  padding-top: 16px;
  margin-top: 16px;
}

.report-block--muted p {
  margin: 0;
  color: var(--color-muted-foreground);
  font-size: 0.92rem;
}

.diff-snippet {
  background: var(--color-background);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 0.82rem;
  overflow-x: auto;
}

.report-footnote {
  margin: 18px 0 0;
  color: var(--color-muted-foreground);
  font-size: 0.84rem;
}

.report-footnote a {
  color: var(--color-accent);
}

.sample-callout {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  background: var(--color-muted);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  padding: 24px;
  flex-wrap: wrap;
}

.sample-callout h3 {
  margin-bottom: 6px;
}

.sample-callout p {
  margin: 0;
  color: var(--color-muted-foreground);
  font-size: 0.92rem;
  max-width: 680px;
}

/* Honesty block */
.honesty {
  background: var(--color-muted);
  border-left: 4px solid var(--color-accent);
  border-radius: 8px;
  padding: 24px;
}

.honesty h2 {
  font-size: 1.2rem;
  margin-bottom: 8px;
}

.honesty p {
  margin: 0;
  color: var(--color-muted-foreground);
  font-size: 0.95rem;
}

/* Pricing */
.pricing-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.plan {
  position: relative;
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  padding: 26px 22px;
  display: flex;
  flex-direction: column;
}

.plan--featured {
  border-color: var(--color-accent);
}

.plan-badge {
  position: absolute;
  top: -11px;
  left: 20px;
  background: var(--color-accent);
  color: var(--color-on-accent);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.plan-name {
  margin: 0 0 6px;
  font-size: 1rem;
  color: var(--color-muted-foreground);
}

.plan-price {
  margin: 0 0 8px;
  font-size: 2rem;
  font-weight: 700;
}

.plan-price span {
  font-size: 0.8rem;
  font-weight: 400;
  color: var(--color-muted-foreground);
}

.plan-desc {
  color: var(--color-muted-foreground);
  font-size: 0.86rem;
  min-height: 2.6em;
}

.plan-features {
  list-style: none;
  margin: 12px 0 22px;
  padding: 0;
  display: grid;
  gap: 8px;
  font-size: 0.86rem;
  flex: 1;
}

.plan-features li {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}

.plan-features .icon {
  color: var(--color-accent);
  flex: none;
  margin-top: 2px;
}

.pricing-note {
  margin: 20px 0 0;
  color: var(--color-muted-foreground);
  font-size: 0.86rem;
}

/* FAQ */
.faq {
  max-width: 820px;
}

.faq details {
  border-bottom: 1px solid var(--color-border);
  padding: 14px 0;
}

.faq summary {
  cursor: pointer;
  font-weight: 600;
  font-size: 0.97rem;
  list-style-position: outside;
  padding-left: 4px;
}

.faq details p {
  margin: 10px 0 0 4px;
  color: var(--color-muted-foreground);
  font-size: 0.92rem;
}

/* Waitlist */
.waitlist-panel {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: 40px;
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: 16px;
  padding: 32px;
}

.waitlist-intro .section-lead {
  margin-bottom: 0;
}

.waitlist-form {
  display: grid;
  gap: 14px;
}

.form-field {
  display: grid;
  gap: 5px;
}

.form-field label {
  font-size: 0.86rem;
  font-weight: 600;
}

.form-field label span[aria-hidden="true"] {
  color: var(--color-accent);
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

input[type="text"],
input[type="email"],
input[type="number"],
select,
textarea {
  width: 100%;
  background: var(--color-background);
  color: var(--color-foreground);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  padding: 10px 12px;
  font: inherit;
  font-size: 0.92rem;
  transition: border-color 160ms ease;
}

input::placeholder,
textarea::placeholder {
  color: #64748b;
}

input:focus,
select:focus,
textarea:focus {
  border-color: var(--color-accent);
  outline: 2px solid rgba(34, 197, 94, 0.35);
  outline-offset: 1px;
}

textarea {
  resize: vertical;
  min-height: 84px;
}

.form-hint {
  margin: 0;
  color: var(--color-muted-foreground);
  font-size: 0.76rem;
}

.stack-form {
  display: grid;
  gap: 12px;
  margin-top: 16px;
}

.field {
  display: grid;
  gap: 5px;
  font-size: 0.86rem;
  font-weight: 600;
}

.ignore-change {
  border-top: 1px solid var(--color-border);
  margin-top: 16px;
  padding-top: 16px;
}

.ignore-change h3 {
  margin: 0 0 6px;
  font-size: 1rem;
}

.monitor-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.stack-form .monitor-actions {
  margin-bottom: 0;
}

.checkbox-field {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-weight: 400 !important;
  font-size: 0.84rem !important;
  color: var(--color-muted-foreground);
  cursor: pointer;
}

.checkbox-field input {
  width: 17px;
  height: 17px;
  margin-top: 3px;
  accent-color: var(--color-accent);
  flex: none;
}

.form-status {
  margin: 0;
  min-height: 1.5em;
  font-size: 0.88rem;
  color: var(--color-muted-foreground);
}

.form-status[data-state="joined"] {
  color: #86efac;
}

.form-status[data-state="error"] {
  color: #fca5a5;
}

.hp {
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}

/* Footer */
.site-footer {
  border-top: 1px solid var(--color-border);
  padding: 28px 0;
  margin-top: 0;
}

.footer-inner {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 20px;
  flex-wrap: wrap;
}

.footer-brand {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  max-width: 420px;
}

.footer-brand p {
  margin: 2px 0 0;
  color: var(--color-muted-foreground);
  font-size: 0.84rem;
}

.footer-nav {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  font-size: 0.84rem;
}

.footer-nav a {
  color: var(--color-muted-foreground);
  text-decoration: none;
}

.footer-nav a:hover {
  color: var(--color-foreground);
}

.footer-meta {
  width: 100%;
  margin: 4px 0 0;
  color: var(--color-muted-foreground);
  font-size: 0.78rem;
}

/* Full sample report page */
.report-container {
  max-width: 960px;
  padding-top: 32px;
  padding-bottom: 64px;
}

.sample-banner {
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.4);
  color: #fde68a;
  border-radius: 8px;
  padding: 12px 16px;
  font-size: 0.88rem;
  margin-bottom: 22px;
}

.report-doc {
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  padding: 36px;
}

.report-title-block {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 28px;
  padding-bottom: 22px;
  border-bottom: 1px solid var(--color-border);
}

.report-title-block h1 {
  font-size: clamp(1.5rem, 3.5vw, 2.1rem);
  margin-bottom: 8px;
}

.report-doc section {
  margin-top: 30px;
}

.report-doc h2 {
  font-size: 1.15rem;
  margin-bottom: 14px;
}

.report-columns {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}

.table-wrap {
  overflow-x: auto;
}

.report-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.86rem;
}

.report-table th,
.report-table td {
  text-align: left;
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-border);
  vertical-align: top;
}

.report-table th {
  color: var(--color-muted-foreground);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.badge {
  display: inline-block;
  border-radius: 999px;
  padding: 2px 8px;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 600;
  white-space: nowrap;
}

.badge-ok {
  background: rgba(34, 197, 94, 0.15);
  color: #86efac;
  border: 1px solid rgba(34, 197, 94, 0.35);
}

.badge-warn {
  background: rgba(245, 158, 11, 0.15);
  color: #fbbf24;
  border: 1px solid rgba(245, 158, 11, 0.35);
}

.change-card {
  background: var(--color-background);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  padding: 18px;
}

.change-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.hash-list {
  margin: 14px 0 0;
  display: grid;
  gap: 6px;
  font-size: 0.82rem;
}

.hash-list div {
  display: grid;
  grid-template-columns: 130px minmax(0, 1fr);
  gap: 10px;
}

.hash-list dt {
  color: var(--color-muted-foreground);
}

.hash-list dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.limits-list {
  margin: 0;
  padding-left: 20px;
  color: var(--color-muted-foreground);
  font-size: 0.88rem;
  display: grid;
  gap: 8px;
}

.sample-footer {
  margin-top: 24px;
  color: var(--color-muted-foreground);
  font-size: 0.9rem;
}

.sample-footer a {
  color: var(--color-accent);
}

@media (max-width: 960px) {
  .hero-grid,
  .waitlist-panel {
    grid-template-columns: 1fr;
  }

  .steps-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pricing-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .report-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .section {
    padding: 52px 0;
  }

  .hero {
    padding: 48px 0 44px;
  }

  .pain-grid,
  .pricing-grid,
  .steps-grid,
  .report-grid,
  .report-columns,
  .form-grid {
    grid-template-columns: 1fr;
  }

  .waitlist-panel,
  .report-window,
  .report-doc {
    padding: 22px;
  }

  .site-nav {
    order: 3;
    width: 100%;
    gap: 14px;
    font-size: 0.86rem;
  }

  .hash-list div {
    grid-template-columns: 1fr;
    gap: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }

  *,
  *::before,
  *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }

  .btn-primary:hover {
    transform: none;
  }
}

@media print {
  html {
    color-scheme: light;
  }

  body {
    background: #ffffff;
    color: #111111;
    font-size: 11pt;
  }

  .no-print {
    display: none !important;
  }

  .report-container {
    max-width: none;
    padding: 0;
  }

  .report-doc {
    background: #ffffff;
    border: 1px solid #cccccc;
    color: #111111;
    padding: 16px;
  }

  .report-doc h2,
  .report-doc h3 {
    color: #111111;
  }

  .report-badge {
    background: #ffffff;
    color: #7c2d12;
    border-color: #7c2d12;
  }

  .report-meta,
  .limits-list,
  .metric-label {
    color: #333333;
  }

  .metric,
  .change-card,
  .diff-snippet {
    background: #ffffff;
    border-color: #cccccc;
    color: #111111;
  }

  .metric-value {
    color: #111111;
  }

  code {
    background: #f3f4f6;
    color: #111111;
    border-color: #dddddd;
  }

  .diff-line--remove {
    background: #fee2e2;
    color: #7f1d1d;
  }

  .diff-line--add {
    background: #dcfce7;
    color: #14532d;
  }

  .diff-line--context,
  .diff-line--meta {
    color: #444444;
  }

  .badge-ok {
    background: #dcfce7;
    color: #14532d;
    border-color: #86efac;
  }

  .badge-warn {
    background: #fef3c7;
    color: #78350f;
    border-color: #fcd34d;
  }

  .report-table th {
    color: #333333;
  }

  .report-table th,
  .report-table td {
    border-color: #cccccc;
  }

  .report-doc section,
  .change-card,
  .metric,
  .report-table tr {
    break-inside: avoid;
  }

  a {
    color: #111111;
    text-decoration: none;
  }
}
`;

export const APP_JS = `(() => {
  const source = document.getElementById('waitlist-source');
  document.querySelectorAll('[data-sample-cta]').forEach((el) => {
    el.addEventListener('click', () => {
      if (source) source.value = 'landing_sample';
    });
  });

  const role = document.getElementById('waitlist-role');
  const clients = document.getElementById('waitlist-clients');
  const syncClientRequirement = () => {
    if (!role || !clients) return;
    const required = role.value === 'agency' || role.value === 'freelancer';
    if (required) {
      clients.setAttribute('required', '');
      clients.setAttribute('aria-required', 'true');
    } else {
      clients.removeAttribute('required');
      clients.removeAttribute('aria-required');
    }
  };
  if (role) {
    role.addEventListener('change', syncClientRequirement);
    syncClientRequirement();
  }

  document.querySelectorAll('[data-print]').forEach((el) => {
    el.addEventListener('click', () => window.print());
  });
})();
`;

export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32"><rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8" fill="#0e1223" stroke="#334155" stroke-width="1.5"/><path d="M8 11h16" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round"/><path d="M8 16h16" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M16 21h8" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><path d="M11 19v4M9 21h4" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/></svg>`;
