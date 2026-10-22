# Vendored offline dependencies

These files are copied into `dist/MooreStudio.offline.html` by `bun run build`.
They are not loaded in the regular builds, which keep using their CDNs.

| File | Version | Source | License |
|---|---|---|---|
| `tailwind-3.4.17.js` | 3.4.17 | https://cdn.tailwindcss.com/3.4.17 | MIT |
| `lucide-0.469.0.min.js` | 0.469.0 | https://unpkg.com/lucide@0.469.0/dist/umd/lucide.min.js | ISC |
| `jspdf-2.5.1.umd.min.js` | 2.5.1 | https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js | MIT |

License texts are stored next to the bundles as `LICENSE-*.txt`.

Google Fonts is intentionally omitted from the offline build. The editor falls
back to the system sans-serif and monospace fonts without network access.
