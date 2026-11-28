# Skilltree — Explore what connects

A React + Vite starter for an interactive concept map of Computer Engineering and related fields. The visual direction is inspired by the reference: dark knowledge-graph canvas, left branch navigation, search, clickable nodes and a resource detail panel.

## Run locally

1. Install Node.js (LTS).
2. Open a terminal in this folder.
3. Run `npm install`
4. Run `npm run dev`
5. Open the local URL Vite prints (usually http://localhost:5173).

## Included
- Interactive graph powered by Cytoscape (pan, zoom, drag, select).
- Branch filters and concept search.
- Node details with curated learning links.
- Click-through connections to neighboring concepts.
- Specialization pathways (Computational Neuroscience, Bioinformatics, Robotics, AI & Medical Imaging, Cybersecurity, Game/Graphics programming).
- Saved skills persisted in browser localStorage.
- Responsive layout for mobile widths.

## Files
- `src/data.js`: concepts, links/resources, graph edges, and specialization pathways. Edit/add concepts here.
- `src/main.jsx`: app layout and graph interaction.
- `src/style.css`: theme, graph-adjacent UI and responsive styling.

The current project is a front-end prototype; it has no account system or database/backend yet. Resource links are a starter list and should be checked/expanded before publishing.

## Sign-up / login / guest mode

Skilltree includes a guest entry flow and Supabase email/password authentication.

1. Create a Supabase project.
2. In Supabase Project Settings → API, copy the Project URL and anon/public key.
3. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Run `npm install` then `npm run dev`.
5. In Supabase Authentication settings, enable email/password and configure the email confirmation redirect URL(s) for your deployed site.

Guest access works without Supabase configuration. Current graph settings and saved skills are browser-local for both guest and logged-in users; cloud syncing and database-backed profile storage are not implemented yet. Never place a Supabase service-role key in this frontend project.
