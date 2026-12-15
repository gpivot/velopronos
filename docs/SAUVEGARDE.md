# Sauvegarde de chaque nuit sur Google Drive

Chaque nuit vers 3 h (heure de Paris), la GitHub Action `.github/workflows/sauvegarde.yml` copie dans le dossier `velopronos/` du Drive partagé des sauvegardes :

| Quoi                                                     | Fichier                     | Gardé                                              |
| -------------------------------------------------------- | --------------------------- | -------------------------------------------------- |
| La base (la base Supabase de Vélo Pronos), schéma public | `base.dump`                 | 30 jours, plus le 1er de chaque mois pendant un an |
| Les comptes des joueurs (Supabase Auth)                  | `auth.dump`                 | idem                                               |
| Le code, avec tout son historique                        | `code.bundle` et `code.zip` | idem                                               |
| Les fichiers de Supabase Storage                         | dossier `stockage/`         | toujours                                           |

Une nuit où ni la base ni le code n'ont changé depuis la dernière sauvegarde, aucune nouvelle copie n'est faite (l'Action le note « Ni la base ni le code n'ont changé », coche verte). L'empreinte de la dernière sauvegarde est rangée dans `empreinte.txt` du dossier de l'appli. Un lancement à la main sauvegarde toujours, et le 1er du mois aussi. La plus récente sauvegarde quotidienne et la plus récente mensuelle ne sont jamais retirées, même anciennes. Les fichiers de Storage ne partent que s'ils sont nouveaux ou modifiés.

Le compte de service Google et le Drive partagé sont communs à toutes les applis sauvegardées ainsi ; chacune a son dossier.

## Mise en place

Dépôt `velopronos` sur GitHub > « Settings » > « Secrets and variables » > « Actions » > « New repository secret » :

| Nom du secret                 | Valeur                                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_DB_URL`             | Supabase > bouton **Connect** > **Session pooler** (port 5432), avec le mot de passe de la base à la place de `[YOUR-PASSWORD]` |
| `SUPABASE_URL`                | Supabase > Project Settings > Data API > « Project URL » (même valeur que `NEXT_PUBLIC_SUPABASE_URL`)                           |
| `SUPABASE_SERVICE_ROLE_KEY`   | Supabase > Project Settings > API Keys > « Legacy API keys » > `service_role` (ou la clé secrète `sb_secret_…`)                 |
| `GDRIVE_SERVICE_ACCOUNT_JSON` | le contenu du fichier JSON de la clé du compte de service Google des sauvegardes                                                |
| `GDRIVE_SHARED_DRIVE_ID`      | l’identifiant du Drive partagé des sauvegardes (la fin de son adresse, `…/folders/<identifiant>`)                               |

Puis onglet « Actions » > « Sauvegarde » > « Run workflow » pour tester. Si une sauvegarde échoue une nuit, GitHub envoie un e-mail.

Le dépôt est public : le journal de l'Action est visible de tous. Il ne montre ni secret (GitHub les masque) ni nom de fichier, seulement des nombres de tables et de fichiers.

## Restaurer

Toujours d'abord dans un projet neuf, jamais directement sur la base en service.

- **Comptes** : dans un projet Supabase neuf, `pg_restore --data-only --disable-triggers --no-owner --dbname "<adresse du projet neuf>" auth.dump`, avant la base.
- **Base** : `pg_restore --no-owner --no-privileges --dbname "<adresse du projet neuf>" base.dump`.
- **Code** : `git clone code.bundle velopronos` recrée le dépôt avec son historique ; `code.zip` est la dernière version.
- **Fichiers** : renvoyer `stockage/<seau>/` dans le seau du même nom de Supabase Storage.
