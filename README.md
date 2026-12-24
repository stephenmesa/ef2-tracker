# EF2 Tracker (Endless Frontier 2)

React + Express web app that authenticates users via **Discord OAuth2** (`identify`, `guilds`, `guilds.members.read`) and verifies whether they hold a specific role in a specific Discord server.

## 1. Create a Discord OAuth2 Application

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and create a **New Application**.
2. Open **OAuth2 → General**:
   - Copy your **Client ID** and **Client Secret**.
   - Under **Redirects**, add:
     ```
     http://localhost:5173/api/auth/callback
     ```
3. In Discord (desktop/web), enable **User Settings → Advanced → Developer Mode** so you can right-click your target server to **Copy Server ID** and right-click the target role (in Server Settings → Roles) to **Copy Role ID**.

## 2. Configure Environment Variables

```bash
cp .env.example .env
```

Fill in `.env` with:
- `DISCORD_CLIENT_ID`
- `DISCORD_CLIENT_SECRET`
- `DISCORD_GUILD_ID`
- `DISCORD_ROLE_ID`
- `SESSION_SECRET`

## 3. Run Locally

```bash
npm install
npm run dev
```

Open http://localhost:5173 in your browser.
