import type { DiscordUser } from '../types';

export function getDiscordAvatarUrl(user: DiscordUser): string {
  if (user.avatar) {
    const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
  }
  const index = Number((BigInt(user.id) >> 22n) % 6n);
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

export function getDiscordDisplayName(
  user: DiscordUser,
  serverNick?: string | null
): string {
  return serverNick || user.globalName || user.username;
}
