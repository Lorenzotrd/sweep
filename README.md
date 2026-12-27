# Sweep

**Download the app: [sweepmymac.vercel.app](https://sweepmymac.vercel.app)** (free, in English and French)

![The home screen of Sweep](site/public/img/home-en.webp)

A small Mac app that lives at the top of the screen. It moves caches to the Trash, shows what takes up space, keeps an eye on memory and tests the Wi-Fi. Built with [Blood](https://blood-lang.org).

Nothing is deleted for good: everything goes to the macOS Trash.

The app speaks French on a Mac set to French, and English everywhere else.

## Run the app

You need a Mac with Apple silicon, macOS 15 or later, and Blood 0.0.25.

```sh
blood check && blood test && blood lint
./scripts/package.sh        # makes dist/Sweep.app and site/files/Sweep.zip
```

Each text is written in both languages, side by side: `lang.say("Accueil", "Home")`.

## The site

The folder `site/` is the download page, hosted by Vercel. People leave their email, then the app downloads.

```sh
cd site
npm ci
npm test
npm run dev                 # http://localhost:4173, saves nothing
```

All the words of the page are in `site/public/words.js`, in both languages. `site/scripts/pages.js` puts them in `site/pages/page.html` to make `/en` and `/fr`. The address `/` sends French browsers to `/fr` and shows the English page to everyone else.

Emails go to a private store (Vercel Blob), one file per address in `emails/`. Each push to `main` updates the site.

To release a new version, run `./scripts/package.sh`, then push the new `site/files/Sweep.zip`.
