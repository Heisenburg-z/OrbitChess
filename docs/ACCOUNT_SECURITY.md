# Account recovery and Google sign-in
OrbitChess retains the existing username/password account ID, ratings, games, and email-verification workflow. This upgrade makes additive SQLite migrations on startup. No database recreation, manual SQL edits, or deletion of the named account-data volume is required.

## Password reset
With the existing verified SMTP mailbox configured, the **Forgot password?** link appears on the account sign-in screen. Enter the verified email address, then copy the reset code from the mail into OrbitChess and choose a new password of at least 12 characters. No mailbox, code, or password is disclosed by the API. Requests for known, unknown, pending, and rate-limited addresses return the same message. Reset codes have 256 random bits, are stored as a hash only, expire after 15 minutes, and are consumed atomically. A new code invalidates the previous one. Password change revokes every existing session and pending Google link. Existing username, ratings, friends, and game history are unchanged. Re-authenticate with the new password.

If the account predates verified email, sign in with the existing password and complete email verification first. No username guessing or support-side password bypass is implemented. Email sending uses the existing DevOrbit SMTP configuration and its authorized From address. Recipient requests are capped at three an hour, at least a minute apart, with a bounded global request budget and concurrency. Do not ask players to forward codes or passwords.

## Enable Google sign-in (optional, operator only)
Google OAuth is intentionally disabled until the operator configures a Web application OAuth client. The existing password and guest options continue to work without Google. Do not add OAuth secrets to GitHub, Vercel environment variables, public frontend source, or chat.

1. Open the [Google Cloud Console Clients page](https://console.cloud.google.com/auth/clients), select/create your project, and configure Google Auth Platform branding, audience, and support/contact details for the real service. Configure the consent screen and test users if the project remains in testing.
2. Create an OAuth client ID, application type **Web application**. Add authorized JavaScript origin `https://chess.devorbit.co.za` and exact authorized redirect URI `https://chess.devorbit.co.za/account`. Do not add wildcard or unrelated origins. The only requested scopes are `openid email`. Publish the consent screen when appropriate and follow Google's applicable verification requirements.
3. On the Ubuntu host, after pulling the merged upgrade and rebuilding the lobby, run (when no games are active):
   ```bash
   cd ~/Documents/OrbitChess
   bash deploy/public/configure-google.sh
   ```
   Enter the client ID and client secret into the local terminal. The prompt hides the secret; it is stored privately at `/data/google.json` in the existing account-data Docker volume with mode 0600. Neither credential is printed nor committed. The script validates configuration syntax, not whether Google has approved the client.
4. Restart **only** the lobby (existing tunnel stays running). Wait for health:
   ```bash
   docker compose -f deploy/public/compose.yml restart lobby
   curl --retry 6 --retry-all-errors --retry-delay 2 -fsS http://127.0.0.1:4290/v1/health
   ```
   `googleSignIn:true` means the credentials loaded, not an externally verified OAuth sign-in. `passwordRecovery:true` means SMTP recovery configuration loaded. For real end-to-end verification, use your own authorized test Google account.

Existing players can sign in with their username or verified email and password, open **Account security**, confirm their current password and select **Link Google account**. Select the Google account with the exact same verified email. Once linked, Google login resolves the stable subject ID, not the email or display name. This does not create a duplicate account or change account IDs/ratings. No automatic email-based linking is allowed. A player who has no account can choose **Create an account**, select a unique username, and use **Create account with Google**. Registration trusts Google's authoritative verified Gmail/Workspace addresses; other addresses must use OrbitChess email verification and explicitly link thereafter. New Google users may set a local password via verified email recovery. Local-password sign-in remains available for all existing users.

The backend generates five-minute, single-use OAuth state, PKCE challenge and nonce, with a separate random secret kept only in the originating browser tab. Completion requires that secret and (for linking) the original authenticated live session, unchanged credential proof, verified email and distinct Google subject. Google exchanges the authorization code and validates ID token signature, issuer, audience and expiry with the official Google Auth Library; nonce and verified email are separately checked. Access/refresh tokens are not stored. The callback's code and state parameters are removed from browser history immediately on processing. No live Google account was used by automated tests.

References: [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect), [Google token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token), [Google OAuth web-server applications](https://developers.google.com/identity/protocols/oauth2/web-server).

New email and Google registrations share the same public-profile checkbox.
It is checked by default, explains the public username and rating visibility,
and can be unchecked before account creation. Verified email is required
before a profile is listed. Google stores the choice in the bound registration
flow; linking or logging into an existing account never changes its privacy.
Old clients omitting the choice are private; existing private accounts, game
history and online status are not automatically made public.
