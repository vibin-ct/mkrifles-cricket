# Google Drive export: one-time setup

The **Export to Google Drive** button on Nets › Attendance & Payments saves the session as an `.xlsx` file in one Drive folder. If you export the same session again, it overwrites the earlier file. The button stays greyed out until these four secrets are set. **Download .xlsx** always works without them.

| Secret | Where it comes from |
|---|---|
| `GOOGLE_CLIENT_ID` | Google Cloud Console › APIs & Services › Credentials › OAuth client ID (type: Web application) |
| `GOOGLE_CLIENT_SECRET` | Same OAuth client |
| `GOOGLE_REFRESH_TOKEN` | OAuth Playground (steps below) |
| `DRIVE_FOLDER_ID` | The part of the folder's URL after `/folders/` |

## Steps

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project (for example "MK Rifles app"). Then:
   - Turn on the **Google Drive API**.
   - On the OAuth consent screen, choose External and add your Google account as a test user.
   - Create an **OAuth client ID** of type Web application.
   - Add `https://developers.google.com/oauthplayground` as an authorised redirect URI.
2. Open the [OAuth Playground](https://developers.google.com/oauthplayground):
   - Click the gear icon, tick **Use your own OAuth credentials**, and paste the client ID and secret.
   - Select the scope `https://www.googleapis.com/auth/drive`, click **Authorize APIs** and sign in with the club's Google account.
   - Click **Exchange authorization code for tokens** and copy the **refresh token**.
3. In Drive, create the folder the exports should go into, open it, and copy the ID from the address bar.
4. Add the four values to the app's Secrets. On Streamlit Cloud that's **Manage app › Settings › Secrets**; locally it's `.streamlit/secrets.toml`:

   ```toml
   GOOGLE_CLIENT_ID = "..."
   GOOGLE_CLIENT_SECRET = "..."
   GOOGLE_REFRESH_TOKEN = "..."
   DRIVE_FOLDER_ID = "..."
   ```

While the consent screen stays in "Testing", Google expires refresh tokens after 7 days. Click **Publish app** on the consent screen so the token keeps working.

## Passwords (for reference)

- **Nets** and **Admin** each have their own password. Captains can use **Team** without one.
- The admin changes passwords, or turns the Nets password off, in **Admin › Access**. Passwords are stored hashed.
- On first start, the app takes its passwords from the `NETS_PASSWORD` and `ADMIN_PASSWORD` secrets. If those aren't set, it uses `APP_PASSWORD`. After that, the app's own settings are used.
- The `ADMIN_PASSWORD` secret (or `APP_PASSWORD` if it isn't set) always unlocks Admin. This is the recovery path if the admin password is forgotten.
