# Sweep

**Télécharger l'app : [sweepmac.vercel.app](https://sweepmac.vercel.app)** (gratuit)

![L'accueil de Sweep](site/public/img/accueil.webp)

Une petite app Mac qui vit en haut de l'écran. Elle met les caches à la corbeille, montre ce qui prend de la place, surveille la mémoire et teste le Wi-Fi. Écrite en [Blood](https://github.com/anomalyco/blood).

Rien n'est effacé pour de bon : tout part à la corbeille de macOS.

## Lancer l'app

Il faut un Mac avec puce Apple, macOS 15 ou plus récent, et Blood 0.0.25.

```sh
blood check && blood test && blood lint
./scripts/package.sh        # fait dist/Sweep.app et site/files/Sweep.zip
```

## Le site

Le dossier `site/` est la page de téléchargement, hébergée par Vercel. On y laisse son email, puis l'app se télécharge.

```sh
cd site
npm ci
npm test
npm run dev                 # http://localhost:4173, sans rien enregistrer
```

Les adresses vont dans un espace de stockage privé (Vercel Blob), un fichier par adresse dans `emails/`. Chaque envoi sur `main` met le site à jour.

Pour sortir une nouvelle version : lancer `./scripts/package.sh`, puis envoyer le nouveau `site/files/Sweep.zip`.
