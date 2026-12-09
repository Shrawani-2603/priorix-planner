PRIORIX — PERSONAL PRODUCTIVITY PLANNER
========================================

This project preserves the original Vanilla HTML/CSS/JavaScript planner and its
LocalStorage key: littleByLittlePlanner_v1. Cloud features use Firebase
Authentication and Cloud Firestore.

PROJECT FILES
-------------
index.html             Existing planner interface + account screen
style.css              Existing theme + responsive account/cloud styles
script.js              Existing planner logic + Firebase integration
firebase-config.js     Public Firebase Web App config (replace placeholders)
firebase-config.example.js  Safe template to copy
firestore.rules        User-specific Firestore security rules
.gitignore             Excludes operating-system/editor files

IMPORTANT BEFORE FIRST USE
--------------------------
1. Open firebase-config.js.
2. Replace every PASTE_* value with your Firebase Web App configuration.
3. Never put Firebase Admin SDK credentials, service-account JSON, or private
   keys in this file. The Firebase Web App config is designed for browser use.
4. Enable Email/Password in Firebase Authentication.
5. Create a Firestore database.
6. Publish the rules from firestore.rules in Firebase Console.

FIREBASE SETUP
--------------
1. Visit https://console.firebase.google.com/ and create a project.
2. In Project settings > General > Your apps, add a Web app.
3. Copy the Firebase SDK configuration into firebase-config.js. Keep the
   window.PRIORIX_FIREBASE_CONFIG = { ... } wrapper.
4. Authentication > Sign-in method > enable Email/Password.
5. Firestore Database > Create database. Start in production mode.
6. Open Firestore Rules, replace the rules with the contents of firestore.rules,
   and click Publish.
7. Authentication > Settings > Authorized domains: add localhost for local
   testing and your deployed Vercel domain after deployment.

RUN LOCALLY
-----------
Use VS Code and the Live Server extension:
- Open this folder in VS Code.
- Set firebase-config.js values.
- Right-click index.html > Open with Live Server.
- Visit the local URL, normally http://127.0.0.1:5500.
- Register an account and test login/logout.

DATA PRESERVATION AND MIGRATION
-------------------------------
- The legacy LocalStorage key is unchanged: littleByLittlePlanner_v1.
- The app does not automatically clear LocalStorage.
- If a cloud account is empty and this browser has saved data, a migration
  panel appears after login.
- Export a JSON backup first, then choose Migrate local data to cloud.
- Migration uses a Firestore transaction that checks the destination document
  is still absent. It will stop if cloud data already exists.
- After migration, the app reads the cloud document and verifies it exists.
- If both local and cloud data exist, the app asks you to choose the cloud
  copy; it does not automatically merge or overwrite either copy.
- Export backups regularly. Restore is an explicit user action and requires
  confirmation before replacing the active planner.
- LocalStorage remains as a browser-side working copy/cache. It is not deleted.

CLOUD DATA MODEL
----------------
users/{Firebase Auth UID}/planner/data

Each user can access only their own document. Daily and weekly tasks remain
together in the original tasks array, as in the existing application.
The app checks planner payload size before saving because Firestore documents
have a 1 MiB maximum. Very large historical planner data may need a future
split into multiple documents.

SECURITY
--------
Firebase Web App configuration values (apiKey, authDomain, projectId,
messagingSenderId, appId, storageBucket) are not Admin credentials. Security
comes from Authentication and Firestore Security Rules. Do not use open rules
such as allow read, write: if true. Never put Admin SDK credentials or service-account private keys in frontend files.

GITHUB
------
1. Create a private GitHub repository.
2. Replace the placeholders in firebase-config.js with your Firebase Web App
   configuration before pushing the project.
3. Commit firebase-config.js, firebase-config.example.js and firestore.rules.
   Firebase Web App config is public browser configuration, not a secret.
4. Never commit service-account JSON, Admin SDK private keys, or other server
   credentials. This frontend does not need those credentials.

VERCEL DEPLOYMENT
-----------------
1. Import the GitHub repository in https://vercel.com/.
2. Framework preset: Other.
3. Build command: leave blank.
4. Output directory: daily-planner-website (if the repository root is its
   parent), or leave blank if this folder itself is the repository root.
5. Deploy.
6. Add the deployed domain to Firebase Authentication Authorized domains.
7. Open the Vercel URL on your phone and sign in with the same account.

CROSS-DEVICE TEST
-----------------
1. Sign in on your laptop.
2. Add a test habit and a dated task; wait for the cloud status to say Cloud synced.
3. Open the deployed URL on your phone and sign in with the same account.
4. Confirm the habit and task appear.
5. Complete the task on mobile, then refresh the laptop.
6. Confirm the change appears on the laptop.
7. Test logout and login again.

LIMITATIONS / TEST STATUS
-------------------------
Firebase cannot be fully tested until you add your own Firebase project
configuration and publish the rules. Authentication, Firestore permissions,
live synchronization, migration and deployment therefore require testing in
your Firebase project. Browser-side JavaScript syntax and static project
structure can be checked locally, but no claim is made that a live Firebase
connection has been verified here.
