# Relance

Analyse vidéo de football dans le navigateur : suivi des joueurs et du ballon, possession, passes, terrain 3D, actions, statistiques et projets de match.

Site entièrement statique. L'analyse se fait sur l'ordinateur de la personne, et les vidéos n'en sortent pas. Une personne qui a installé son propre serveur de calcul peut choisir de l'utiliser : ses vidéos y sont alors envoyées, puis effacées à la fin. La sauvegarde en ligne, facultative, enregistre matchs et analyses (jamais les vidéos) dans le projet Firebase de la personne.

## Mettre en ligne

GitHub : Settings > Pages > Deploy from a branch > `main` / `(root)`.
Tout autre hébergement statique en HTTPS convient aussi.

## Fichiers

- `index.html`, `app.js` : interface
- `worker.js` : détection des joueurs, du ballon et des lignes
- `phases.js` : phases de jeu par équipe
- `match.js` : projets de match (effectifs, séquences, cumul par joueur)
- `ident.js`, `numw.js` : reconnaissance des joueurs et lecture des numéros
- `pano.js` : calage d'une vidéo panoramique
- `nuage.js` : sauvegarde en ligne facultative sur Firebase
- `serveur.js` : lien facultatif avec un serveur de calcul personnel
- `core.js`, `camera.js`, `actions.js`, `scene.js`, `calw.js` : suivi, possession, caméra, actions, 3D
- `moteur.bin`, `modele-*.onnx` : moteur de calcul (compressé) et modèles
- `sw.js` : fonctionnement hors connexion. Changer `relance-8` en cas de mise à jour du moteur ou des modèles.

Licences des composants : `licences.txt`.
