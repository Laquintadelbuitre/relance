# Relance

Analyse vidéo de football dans le navigateur : suivi des joueurs et du ballon, possession, passes, terrain 3D, actions et statistiques.

Site entièrement statique. Les vidéos importées ne sont envoyées nulle part : l'analyse se fait sur l'ordinateur de la personne.

## Mettre en ligne

GitHub : Settings > Pages > Deploy from a branch > `main` / `(root)`.
Tout autre hébergement statique en HTTPS convient aussi.

## Fichiers

- `index.html`, `app.js` : interface
- `worker.js` : détection des joueurs, du ballon et des lignes
- `phases.js` : phases de jeu par équipe
- `core.js`, `camera.js`, `actions.js`, `scene.js`, `calw.js` : suivi, possession, caméra, actions, 3D
- `moteur.bin`, `modele-*.onnx` : moteur de calcul (compressé) et modèles
- `sw.js` : fonctionnement hors connexion. Changer `relance-2` en cas de mise à jour du moteur ou des modèles.

Licences des composants : `licences.txt`.
