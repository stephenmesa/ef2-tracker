export interface AppConfig {
  configured: boolean;
  dbConfigured: boolean;
  missing: string[];
  guildId: string;
  roleId: string;
  redirectUri: string;
}

export interface DiscordUser {
  id: string;
  username: string;
  globalName: string | null;
  discriminator: string;
  avatar: string | null;
}

export interface GuildInfo {
  id: string;
  name: string;
  icon: string | null;
}

export interface GuildCheck {
  guildId: string;
  roleId: string;
  guild: GuildInfo | null;
  inGuild: boolean;
  hasRole: boolean;
  roles: string[];
  nick: string | null;
  joinedAt: string | null;
}

export interface MeResponse {
  authenticated: boolean;
  user?: DiscordUser;
  guildCheck?: GuildCheck | null;
  error?: string;
}

export interface KlEntry {
  id: number;
  discordUserId: string;
  knightLevel: number;
  note: string | null;
  recordedAt: string;
}
