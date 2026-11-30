# JTT Lineup Builder

Mobile-first USTA Junior Team Tennis lineup builder, player check-in manager, live scorecard, and season match logger.

## Deploying to GitHub Pages (Phone-Friendly)

Every push to `main` automatically builds and publishes the app using GitHub Actions—no computer or command line required.

1. Push this repository to GitHub.
2. Open the repository on GitHub (mobile browser or desktop) and go to **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Wait ~1 minute for the **Deploy to GitHub Pages** workflow in the **Actions** tab to finish, then open your live link (`https://<your-username>.github.io/<repo-name>/`).
5. For multi-device Cloud Sync on GitHub Pages, add `<your-username>.github.io` once under **Firebase Console → Authentication → Settings → Authorized domains**.
