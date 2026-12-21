# Campaign Garden

A fantasy wiki for tabletop RPG campaigns (D&D, Daggerheart and friends), fed by an
[Obsidian](https://obsidian.md) vault and editable by your players from the browser.
Inspired by the [Digital Garden](https://github.com/oleeskild/obsidian-digital-garden) plugin,
with accounts, comments, edit proposals, an interactive map, a 3D cosmos and two calendars on top.

Stack: Next.js 15 (App Router) + TypeScript, Supabase (accounts and data), Vercel.

| Light theme | Dark theme |
|---|---|
| ![Home, light theme](docs/screenshots/home-light.jpg) | ![Home, dark theme](docs/screenshots/home-dark.jpg) |

> The screenshots show the author's own campaign setting (*Harret*). The code is generic: your
> world, your notes, your calendar.

## Features

- **Your vault is the source of truth.** Wikilinks, callouts, image embeds, properties and the common
  part of Dataview work as in Obsidian. A sync script publishes the vault; web edits can be pulled back.
- **Three kinds of account** (plus guests): master (full access), player (proposes edits, full editor on
  their own characters), spectator (read and comment). Pages about real people and DM-only pages are hidden
  from the wrong roles.
- **Comments, edit proposals and review** with a visual diff for the master.
- **Typed properties** per page type: automatic infobox (Wikipedia style), form in the editor, automatic lists.
- **Interactive map** with points, regions, tags you can toggle, several layers, links to pages, and a
  built-in editor.
- **3D cosmos** of your setting (three.js), with every body linked to its page.
- **Two calendars**: an in-game calendar (sessions and events with in-game dates, feasts, birthdays) and
  the pages' own data, shown by month or by year.
- **Page graph**, full-text search, cards (links with images), collapsible sections, themed light/dark mode.
- **PDF and image upload** from the editor; PDFs open as a flip-book.
- **DM-only boxes** inside any page, cut out on the server for everyone else.
- **Reveal panel** (master only, tablet friendly): send a picture of an NPC, item or place to your players'
  Telegram group.

| Cosmos | Calendar |
|---|---|
| ![Cosmos, dark theme](docs/screenshots/cosmo-dark.jpg) | ![Calendar, dark theme](docs/screenshots/calendar-dark.jpg) |
| ![Cosmos, light theme](docs/screenshots/cosmo-light.jpg) | ![Calendar, light theme](docs/screenshots/calendar-light.jpg) |

| Page graph (light) | Page graph (dark) |
|---|---|
| ![Page graph, light theme](docs/screenshots/graph-light.jpg) | ![Page graph, dark theme](docs/screenshots/graph-dark.jpg) |

## Run it locally

Requires Node.js 20 or later.

```bash
npm install
cp .env.example .env.local     # Windows: copy .env.example .env.local
npm run dev                    # http://localhost:3000
```

This repository contains **no notes**. Put your vault's `.md` files in `content/` and images in
`public/img/user/` (same folder layout as in the vault), or use the sync script below.
A page tagged `gardenEntry` is the home page; without notes the site has nothing to show.
Restart `npm run dev` after changing notes.

### Without Supabase (reading only)
In `.env.local` set `AUTH_DISABLED=true` (and optionally `DEV_ROLE=player|spectator|pending`
to preview what that role sees). Comments, editing and proposals need the database and are
hidden in this mode. Refused on Vercel.

## Set up Supabase (accounts, comments, proposals, avatars)

1. Create a project on supabase.com. In the creation form tick **Grant API access to new tables
   automatically** and **Enable RLS on new tables automatically**, and keep **Enable Data API**.
2. SQL editor: run, in order and one at a time, the files in `supabase/migrations/`
   (`0001` to `0007`; run any new one when it appears).
3. Project Settings > API Keys: copy the project URL (Connect button) into `NEXT_PUBLIC_SUPABASE_URL`,
   the publishable key into `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and the **secret** key into
   `SUPABASE_SERVICE_ROLE_KEY` (server-only: never commit it, never prefix it with `NEXT_PUBLIC_`).
4. Comment out `AUTH_DISABLED` and `DEV_ROLE` in `.env.local`, restart `npm run dev`.
5. Authentication > Providers > Email: for a small group you can turn off "Confirm email".
6. Sign up on `/login`, then make yourself master in the SQL editor (click an empty spot first, so no
   text is selected, then Run):
   `update public.profiles set role = 'master' where lower(email) = lower('your@email.here');`
   The master is also the administrator: there is no separate admin role.

## Who can do what

| | guest | pending | spectator | player | master |
|---|---|---|---|---|---|
| read the world (`public` pages) | yes | yes | yes | yes | yes |
| read pages about real people (`players`) | no | no | no | yes | yes |
| read `dm` pages | no | no | no | no | yes |
| comment | no | no | yes | yes | yes |
| propose edits / new pages | no | no | no | yes | , |
| edit own character sheet directly | no | no | no | yes | , |
| edit/create anything, review proposals, manage users | no | no | no | no | yes |

A **guest** is anyone without an account: the login page has a "continue as guest" link.
A **pending** account (just signed up) is treated as a guest until the master approves it.

### Page visibility
Decided in this order: the page's own `visibility: public | players | dm`, then the page's
Template, then its folder, then the default. The rules live in `config/visibility-rules.yaml`
(by default pages with Template `Persona Reale` and the `Giocatori/` folder are `players`; everything
else is `public`). Photos in `public/img/user/(0) Immagini/Giocatori/` are protected the same way
(see `PRIVATE_IMAGE_PREFIXES`).

## Properties

Write them in Obsidian as usual. `config/note-types.yaml` describes each page type (the `Template`
property) and its fields, and the site uses it for:

- **Automatic infobox** on pages of a known type (a hand-written `> [!infobox]` still wins):
  links become links, lists become lists, dates are formatted, `Immagine` becomes the picture.
- **Typed form in the web editor**: date picker, number, checkbox, page search for links. Fields marked
  `readonly` only the master can change; `masterOnly` fields (secrets) never reach players or guests.
- **Automatic lists**, in any page:

````
```lista
tipo: Sessione - riassunto
Campagna: this
ordina: Sessione numero
mostra: Sessione numero, Data sessione
```
````

  `tipo` is required; any other `Property: value` line is a filter (`this`, a `[[link]]` or a text);
  `ordina` (prefix `-` for descending), `mostra`, `limite` and `formato: elenco|tabella` are optional.
  Only pages the viewer is allowed to see are listed.

Dates: use `2026-11-15` (Obsidian's Date type); `15/11/2026` is also understood.

## Images

The site looks for images in **`public/img/user/`**. Keep the same folder names as in your vault,
e.g. `public/img/user/(0) Immagini/...`. Copy them with Explorer, or with the helper (it skips files
already there):

```bash
npm run copy-images -- "C:\path\to\images\folder"
```

Restart `npm run dev` afterwards (the image list is read at start-up). Embeds (`![[Foto.png]]`) find an
image by its file name, so names must be unique. Before publishing, compress the images or move them to
a storage service: hundreds of MB inside the repository and every deploy is a lot.

Image options in notes (Obsidian style, combinable): `![[map.png|300]]` width in px, `|300x200` cropped box,
`|40%` share of the column, `|left` `|right` `|center`, `|small` `|medium` `|large` `|full`.

## Maps

An interactive map is a fenced block in a note:

````
```mappa
{
  "width": 1600, "height": 2263, "zoomOut": 1,
  "layers": [
    {"label": "Political", "image": "Map-Political.png"},
    {"label": "Geographic", "image": "Map-Geographic.png"}
  ],
  "tags": {
    "Cities": {"icon": "building-community", "color": "#8b5a2b"},
    "Kingdoms": {"kind": "region", "color": "#c9302c", "fillColor": "#e8a33d"}
  },
  "markers": [
    {"name": "Castle", "x": 520, "y": 520, "tag": "Cities", "link": "[[Some page]]", "note": "Short note"}
  ],
  "regions": [
    {"name": "Northern Kingdom", "tag": "Kingdoms", "points": [{"x":200,"y":300},{"x":700,"y":300},{"x":700,"y":700}], "link": "[[Another page]]"}
  ]
}
```
````

- **Layers**: maps replace each other (one visible at a time). All must have the
  same proportions; `x`/`y` are pixels of the first base map. `image` is a file name from `public/img/user`.
- **Tags** group points or regions; the map shows a button per tag to show/hide it. A tag can set a default
  `icon` (see `src/lib/maps/icons.ts`, Tabler icons), `color` and `fillColor`; an item can override them.
- **link** is a `[[page]]`, a site path or an https address; links to pages a visitor cannot
  see are dropped. `"visibility": "players"` or `"dm"` on an item hides it from other roles.

**Editor** (master only, `/admin/mappe`): add layers, draw points and regions (new vertices snap to existing
ones, so shared borders stay exact), pick icons and colours, link pages, organise tags, then copy the
generated block into the note. Your work is kept in the browser while you edit; the note is the source of truth.

## Cosmos

`public/cosmo.html` is the interactive cosmos (three.js, served from `public/vendor/`). It is at `/cosmo`,
and any note can show a small version with a `cosmo` block (optional `altezza: 500`, `pannello: sì` keeps the
layer panel). Which page each body opens is set in `config/cosmo-links.yaml`; bodies whose page is missing or
not visible simply have no link. The scene (sky layers, planets, constellations, gods) describes the author's
setting: edit `public/cosmo.html` to build your own.

## Calendars

`/calendario` shows the in-game calendar (12 months x 30 days, 6-day weeks, 6 seasons, years D.I./P.I. in the
author's setting). The rules live in `src/lib/calendar/harret.ts`; the in-game "today" in `config/calendar.yaml`.
Rewrite them for your own world.

- Pages of type **Sessione** and **Evento** have an in-game start and end date.
- Recurring feasts repeat every year; **PG** pages can have a birthday.
- The editor has day / month / year pickers for these fields (types `gdate` and `gday` in `config/note-types.yaml`).

## How web edits work

Your vault files stay the source of truth. A web edit (approved proposal, master edit, or a
player's edit of their own sheet) is saved in the database and laid over the file when the page
is rendered. If you change that note's file afterwards, the web edit is ignored as **stale** and your file
wins; a pending proposal for it can no longer be published and the author must redo it.
Pages created from the web live only in the database until you pull them into the vault (below).
Assign character sheets to players at `/admin/schede` (notes under `Personaggi/PG/`, or `PG_PATH_PREFIX`).

## DM-only boxes

```
> [!DM] Optional title
> Text only the master can read.
```

The master sees a violet box. For everyone else the box is cut out on the server
(`src/lib/content/dmBlocks.ts`): it is not in the page, the search index, the backlinks or the editor.

## Publishing the Obsidian vault (vault -> site)

`npm run sync:vault` copies the vault into the project. Put the vault path in `.env.local`
(`VAULT_PATH=C:\path\to\your\vault`) and run:

```powershell
npm run sync:vault                      # preview: shows what would change, writes nothing
npm run sync:vault -- --apply           # copy notes (content/) and images (public/img/user/)
npm run sync:vault -- --apply --prune   # also remove what is no longer in the vault
npm run sync:vault -- --apply --push    # then git add / commit / push (Vercel redeploys)
```

- Notes are copied as written in Obsidian (same sub-folders). Check the script's report for which notes
  are included: `dg-publish: true` marks a page as visible to everyone, and the folder prefix `(0)` is for
  templates and material that stay in the vault.
- Images: only the ones the published notes mention, downscaled to 1600 px and recompressed (name and
  format are kept, so `![[name.png]]` still works).
- The report lists broken frontmatter, missing images, links to unpublished pages and Dataview code.
- `npm run pubblica` chains the steps (pull web edits, then sync and push); see `Pubblica.cmd`.

## Bringing web edits back into the vault (site -> vault)

Edits approved on the site live in Supabase. `npm run pull:edits` writes them into the vault.
Run it **before** `sync:vault`: a page changed by the sync makes older web edits of that page obsolete.

```powershell
npm run pull:edits                          # preview: lists what would change, writes nothing
npm run pull:edits -- --apply               # asks for confirmation, then writes the vault
npm run pull:edits -- --dismiss <id>        # mark a conflicting edit as done after merging it by hand
```

- Text, properties and new pages. Renames and moves rename the file and rewrite `[[Old]]` to `[[New]]`
  in the other notes.
- Images uploaded from the editor are downloaded into the vault; PDFs stay embeds read from Supabase.
- If the vault page changed after the web edit it is a conflict: nothing is overwritten, the site's version is
  saved in `pull-conflicts/` (git-ignored). Originals are copied to `pull-backup/` before every write.

## Deploying on Vercel

1. vercel.com > Add New > Project > import your repo (framework: Next.js, nothing to change).
2. Environment Variables (Production and Preview), from `.env.example`:
   `NEXT_PUBLIC_SITE_NAME`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY` (mark it Sensitive), `NEXT_PUBLIC_SITE_URL` (the site's address).
   Do NOT set `AUTH_DISABLED` or `DEV_ROLE`. `NEXT_PUBLIC_*` values are baked in at build time: redeploy after changing them.
3. Supabase > Authentication > URL Configuration: Site URL = the site's address; add `https://<address>/**`
   (and keep `http://localhost:3000/**`) and `https://<address>/auth/callback` to Redirect URLs.
4. Set `CRON_SECRET` (any long random string, Production only). `vercel.json` runs `/api/keepalive` every
   day at 06:00 UTC: a tiny database query that stops a free Supabase project from being paused after
   a week of inactivity. Without the secret the endpoint answers 503.
5. The site reads `content/` and `config/` from disk at runtime: `next.config.mjs` lists them for the
   serverless functions.

## Dataview

The site runs the common part of Obsidian's Dataview (`src/lib/markdown/dataview.ts`) when a page is shown:
`TABLE [WITHOUT ID]` / `LIST`, `FROM` (folders, #tags, and/or), `WHERE`, `SORT`, `LIMIT`, and the functions
`contains`, `icontains`, `startswith`, `endswith`, `length`, `lower`, `upper`, `default`, `choice`.
It only sees the pages the visitor may see. `GROUP BY`, `FLATTEN`, `TASK`, `CALENDAR` and `dataviewjs` are not run.
A page with `cssclasses: dg-cards` shows its tables as cards. Supported Obsidian syntax also includes wikilinks
(`[[Folder/Page#Heading|Alias]]`), image embeds, callouts, `> [!infobox|right]` and GFM tables. Raw HTML is never rendered.

## Known limits

- Files in `public/img/` are reachable by direct URL regardless of the note they belong to, except
  the folders in `PRIVATE_IMAGE_PREFIXES`.
- Avatars and uploaded files are public by URL (with unguessable names).
- **Keep your own copy of this repository private** if `content/` holds notes that players must not read:
  anything committed there can be read by anyone with access to the repo. (A GitHub fork of a public
  repository cannot be made private: create a new private repository from the code instead.)
- Top-level names `admin`, `api`, `login`, `auth`, `modifica`, `nuova-pagina`, `proposte`, `profilo`, `cosmo`,
  `vendor`, `img` are used by the app; a vault folder with one of these names would not be reachable.

## Layout

- `src/lib/content/` — note loading, slugs, link resolution, backlinks, tree, web-edit overlay.
- `src/lib/auth/`, `src/lib/supabase/`, `src/lib/data/`, `src/middleware.ts` — viewer, roles, permissions, database access.
- `src/lib/markdown/` — Obsidian → HTML pipeline.
- `src/lib/properties/`, `config/` — page types, typed values, editor form helpers, visibility rules.
- `src/app/` — pages and server actions (`login`, `profilo`, `admin/*`, `modifica`, `nuova-pagina`, `proposte`, `calendario`, `cosmo`, `grafo`).
- `supabase/migrations/` — schema and row-level security.
- `scripts/` — vault sync, pull of web edits, image and icon indexes.

## Credits

Inspired by [obsidian-digital-garden](https://github.com/oleeskild/obsidian-digital-garden) and
[Kanka](https://github.com/owlchester/kanka). Icons by [Tabler Icons](https://tabler.io/icons),
3D by [three.js](https://threejs.org), maps by [Leaflet](https://leafletjs.com).

## License

[MIT](LICENSE).
