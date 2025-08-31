const {
  ChannelType,
  PermissionsBitField,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require('discord.js');
const ms = require('ms');
const GuildConfig = require('../models/GuildConfig');
const Department = require('../models/Department');
const Ticket = require('../models/Ticket');
const Counter = require('../models/Counter');
const { generateTranscript } = require('./transcript');

const cooldownMap = new Map(); // key: `${guildId}:${userId}` => timestamp

const PriorityIcon = {
  low: '🟢',
  normal: '🟡',
  high: '🟠',
  urgent: '🔴'
};

async function ensureCounter(guildId) {
  let c = await Counter.findOne({ guildId });
  if (!c) c = await Counter.create({ guildId, next: 1 });
  return c;
}
async function nextTicketNumber(guildId) {
  const c = await ensureCounter(guildId);
  const next = c.next;
  c.next = next + 1;
  await c.save();
  return next;
}

function sanitizeUsername(u) {
  return (u?.username || 'user').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
}
function ticketName(number, owner) {
  const n = String(number).padStart(4, '0');
  return `ticket-${n}-${sanitizeUsername(owner)}`;
}

async function getGuildConfig(guildId) {
  let cfg = await GuildConfig.findOne({ guildId });
  if (!cfg) cfg = await GuildConfig.create({ guildId });
  return cfg;
}

async function getDepartment(guildId, keyOrName) {
  let dep = await Department.findOne({ guildId, key: keyOrName });
  if (!dep) dep = await Department.findOne({ guildId, name: keyOrName });
  return dep;
}

async function userHasOpenTicket(guildId, userId) {
  return !!(await Ticket.findOne({ guildId, ownerId: userId, status: { $in: ['open', 'locked'] } }));
}

function controlButtons(ticket) {
  const isLocked = ticket.status === 'locked';
  const isClosed = ticket.status === 'closed';

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket:close').setStyle(ButtonStyle.Danger).setLabel('Close').setDisabled(isClosed),
    new ButtonBuilder().setCustomId(isLocked ? 'ticket:unlock' : 'ticket:lock').setStyle(ButtonStyle.Secondary).setLabel(isLocked ? 'Unlock' : 'Lock').setDisabled(isClosed),
    new ButtonBuilder().setCustomId('ticket:transcript').setStyle(ButtonStyle.Secondary).setLabel('Transcript'),
    new ButtonBuilder().setCustomId('ticket:quickhelp').setStyle(ButtonStyle.Secondary).setLabel('Help'),
    new ButtonBuilder().setCustomId('ticket:reopen').setStyle(ButtonStyle.Success).setLabel('Reopen').setDisabled(!isClosed)
  );
  return row;
}

async function updateTicketChannelMeta(channel, ticket, ownerUser, dep) {
  const icon = PriorityIcon[ticket.priority] || '';
  const base = ticket.nameOverride ? ticket.nameOverride : ticketName(ticket.number, ownerUser);
  const lockedText = ticket.status === 'locked' ? ' | [LOCKED]' : '';
  const priText = ticket.priority !== 'normal' ? ` | Priority: ${ticket.priority.toUpperCase()}` : '';
  const tagsText = ticket.tags?.length ? ` | Tags: ${ticket.tags.join(',').slice(0, 60)}` : '';
  const topic = `Ticket #${ticket.number} | Owner: ${ownerUser?.tag || ticket.ownerId} | Dept: ${dep?.name || ticket.departmentKey}${priText}${lockedText}${tagsText}`;

  try {
    await channel.setTopic(topic).catch(() => {});
    const targetName = `${icon ? icon + '-' : ''}${base}`.slice(0, 95);
    await channel.setName(targetName).catch(() => {});
  } catch (_) {}
}

async function postControlPanel(channel, ticket, guild, ownerUser, dep) {
  const fields = [];
  if (ticket.extraData && Object.keys(ticket.extraData).length) {
    fields.push({ name: 'Form Bilgileri', value: '```json\n' + JSON.stringify(ticket.extraData, null, 2).slice(0, 1000) + '\n```' });
  }

  const embed = new EmbedBuilder()
    .setColor(0x2b2d31)
    .setTitle(`🎫 Ticket #${ticket.number}`)
    .setDescription(
      [
        `Departman: ${dep?.emoji || '📝'} ${dep?.name || ticket.departmentKey}`,
        `Sahip: <@${ticket.ownerId}>`,
        `Öncelik: ${ticket.priority.toUpperCase()}`,
        `Durum: ${ticket.status.toUpperCase()}`,
        ticket.tags?.length ? `Etiketler: ${ticket.tags.join(', ')}` : null,
        '',
        'Butonları kullanabilir veya /ticket komutlarını deneyebilirsiniz.'
      ].filter(Boolean).join('\n')
    )
    .setFooter({ text: guild.name }).setTimestamp();

  await channel.send({ content: `<@${ticket.ownerId}>`, embeds: [embed], components: [controlButtons(ticket)] });
}

async function createTicket({ client, guild, user, departmentKey, reason, actor, extraData = {} }) {
  const dep = await getDepartment(guild.id, departmentKey);
  if (!dep) throw new Error('Bu departman bulunamadı.');

  const cfg = await getGuildConfig(guild.id);
  const key = `${guild.id}:${user.id}`;

  if (!cfg.allowMultipleOpenTickets && await userHasOpenTicket(guild.id, user.id)) {
    throw new Error('Zaten açık bir tiketiniz var. Önce onu kapatın.');
  }

  const now = Date.now();
  const cdUntil = cooldownMap.get(key) || 0;
  if (cfg.cooldownMs > 0 && now < cdUntil) {
    const left = ms(cdUntil - now);
    throw new Error(`Yeni ticket açmak için bekleyin: ${left}`);
  }

  const number = await nextTicketNumber(guild.id);
  const channelName = ticketName(number, user);
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
    { id: user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.AttachFiles] },
    { id: dep.supportRoleId, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
    { id: guild.members.me.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.ManageChannels, PermissionsBitField.Flags.ManageMessages, PermissionsBitField.Flags.AttachFiles, PermissionsBitField.Flags.EmbedLinks, PermissionsBitField.Flags.AddReactions] }
  ];

  const channel = await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: dep.categoryId,
    permissionOverwrites: overwrites,
    topic: `Ticket #${number} | Owner: ${user.tag} | Dept: ${dep.name}`
  });

  const ticket = await Ticket.create({
    guildId: guild.id,
    channelId: channel.id,
    ownerId: user.id,
    number,
    departmentKey: dep.key,
    status: 'open',
    priority: 'normal',
    tags: [],
    extraData,
    createdAt: new Date(),
    updatedAt: new Date(),
    lastActivityAt: new Date()
  });

  cooldownMap.set(key, now + cfg.cooldownMs);

  const openLines = [
    `Departman: ${dep.emoji} ${dep.name}`,
    reason ? `Sebep: ${reason}` : null
  ].filter(Boolean);
  if (extraData && Object.keys(extraData).length) {
    openLines.push('Form verileri eklendi.');
  }

  const openMsg = new EmbedBuilder()
    .setColor(0x57F287)
    .setTitle(`🎫 Ticket #${number} oluşturuldu`)
    .setDescription(openLines.join('\n'))
    .setTimestamp();

  await channel.send({ embeds: [openMsg] });
  await postControlPanel(channel, ticket, guild, user, dep);
  await updateTicketChannelMeta(channel, ticket, user, dep);

  // İsteğe bağlı: support rol ping
  await channel.send({ content: `<@&${dep.supportRoleId}> yeni bir ticket var.`, allowedMentions: { roles: [dep.supportRoleId] } }).catch(() => {});

  return { ticket, channel };
}

async function getLogChannel(guild, cfg) {
  if (!cfg.logChannelId) return null;
  let ch = guild.channels.cache.get(cfg.logChannelId);
  if (!ch) ch = await guild.channels.fetch(cfg.logChannelId).catch(() => null);
  return ch;
}

async function closeTicket({ client, ticket, closedBy, reason = '—', deleteChannel = null }) {
  const guild = await client.guilds.fetch(ticket.guildId).catch(() => null);
  if (!guild) return;

  const cfg = await getGuildConfig(ticket.guildId);
  const channel = ticket.channelId ? (guild.channels.cache.get(ticket.channelId) || await guild.channels.fetch(ticket.channelId).catch(() => null)) : null;
  const owner = await client.users.fetch(ticket.ownerId).catch(() => null);

  // Transcript üret
  let transcript = null;
  if (channel) {
    try {
      const fileBase = `ticket-${ticket.number}-${channel.id}.html`;
      transcript = await generateTranscript(channel, fileBase);
    } catch (err) {
      console.error('[TRANSCRIPT] Oluşturulamadı:', err);
    }
  }

  // Log
  try {
    const logCh = await getLogChannel(guild, cfg);
    if (logCh) {
      const embed = new EmbedBuilder()
        .setColor(0xED4245)
        .setTitle(`Ticket #${ticket.number} kapatıldı`)
        .setDescription([
          channel ? `Kanal: <#${channel.id}>` : null,
          `Sahip: ${owner ? `${owner.tag} (${owner.id})` : ticket.ownerId}`,
          `Kapatan: <@${closedBy}>`,
          `Sebep: ${reason}`
        ].filter(Boolean).join('\n'))
        .setTimestamp();

      const canAttach = transcript && transcript.buffer && transcript.buffer.length < 7.5 * 1024 * 1024;
      if (canAttach) {
        await logCh.send({ embeds: [embed], files: [{ attachment: transcript.buffer, name: transcript.name }] });
      } else {
        await logCh.send({
          embeds: [embed],
          content: transcript
            ? 'Not: Transcript dosyası boyutu büyük olduğu için eklenemedi.'
            : 'Not: Transcript oluşturulamadı.'
        });
      }
    }
  } catch (err) {
    console.error('[LOG] Gönderilemedi:', err);
  }

  // DM transcript
  if (cfg.dmTranscripts && owner && transcript) {
    try {
      const canAttachDM = transcript.buffer.length < 7.5 * 1024 * 1024;
      if (canAttachDM) {
        await owner.send({
          content: `Ticket #${ticket.number} kapatıldı. Transcript ektedir.`,
          files: [{ attachment: transcript.buffer, name: transcript.name }]
        }).catch(() => {});
      } else {
        await owner.send({ content: `Ticket #${ticket.number} kapatıldı. Transcript dosyası büyük olduğu için gönderilemedi.` }).catch(() => {});
      }
    } catch (err) {
      console.warn('[DM] Gönderilemedi:', err?.message);
    }
  }

  ticket.status = 'closed';
  ticket.updatedAt = new Date();
  ticket.closedAt = new Date();
  await ticket.save().catch(() => {});

  if (channel) {
    await channel.send({ content: 'Ticket kapatılıyor...' }).catch(() => {});
  }

  // Arşiv mi sil mi?
  const shouldDelete = deleteChannel === null
    ? !cfg.archiveInsteadOfDelete
    : !!deleteChannel;

  if (shouldDelete && channel) {
    setTimeout(async () => {
      await channel.delete().catch(() => {});
    }, 1500);
    return;
  }

  // Arşivle (kapalı kategori varsa oraya taşı, owner yazmayı kapat)
  if (channel && cfg.closedCategoryId) {
    await channel.setParent(cfg.closedCategoryId).catch(() => {});
  }
  if (channel) {
    await channel.permissionOverwrites.edit(ticket.ownerId, { SendMessages: false }).catch(() => {});
    await channel.send({ content: 'Ticket kapatıldı. Gerekirse Reopen ile tekrar açabilirsiniz.' }).catch(() => {});
    const dep = await getDepartment(ticket.guildId, ticket.departmentKey);
    const ownerUser = await client.users.fetch(ticket.ownerId).catch(() => null);
    await updateTicketChannelMeta(channel, ticket, ownerUser, dep);
    await refreshControls(channel, ticket);
  }
}

async function reopenTicket({ client, ticket, reopenedBy }) {
  if (ticket.status !== 'closed') throw new Error('Bu ticket zaten açık veya kilitli.');

  const guild = await client.guilds.fetch(ticket.guildId).catch(() => null);
  if (!guild) throw new Error('Sunucu bulunamadı.');

  const dep = await getDepartment(ticket.guildId, ticket.departmentKey);
  const cfg = await getGuildConfig(ticket.guildId);
  const owner = await client.users.fetch(ticket.ownerId).catch(() => null);

  let channel = ticket.channelId ? (guild.channels.cache.get(ticket.channelId) || await guild.channels.fetch(ticket.channelId).catch(() => null)) : null;

  if (channel) {
    // Kanal var ve muhtemelen kapalı kategoride; aç kategoriye taşı
    await channel.setParent(dep.categoryId).catch(() => {});
    await channel.permissionOverwrites.edit(ticket.ownerId, { SendMessages: true }).catch(() => {});
    ticket.status = 'open';
    ticket.updatedAt = new Date();
    ticket.reopenedCount = (ticket.reopenedCount || 0) + 1;
    await ticket.save();

    await channel.send({ content: `Ticket yeniden açıldı. (by <@${reopenedBy}>)` }).catch(() => {});
    await updateTicketChannelMeta(channel, ticket, owner, dep);
    await refreshControls(channel, ticket);
    return { channel };
  }

  // Kanal yoksa yeniden oluştur
  const channelName = ticket.nameOverride || ticketName(ticket.number, owner);
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
    { id: ticket.ownerId, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.AttachFiles] },
    { id: dep.supportRoleId, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
    { id: guild.members.me.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.ManageChannels, PermissionsBitField.Flags.ManageMessages, PermissionsBitField.Flags.AttachFiles, PermissionsBitField.Flags.EmbedLinks, PermissionsBitField.Flags.AddReactions] }
  ];

  channel = await guild.channels.create({
    name: channelName.slice(0, 95),
    type: ChannelType.GuildText,
    parent: dep.categoryId,
    permissionOverwrites: overwrites,
    topic: `Ticket #${ticket.number} | Owner: ${owner?.tag || ticket.ownerId} | Dept: ${dep.name}`
  });

  ticket.channelId = channel.id;
  ticket.status = 'open';
  ticket.updatedAt = new Date();
  ticket.reopenedCount = (ticket.reopenedCount || 0) + 1;
  await ticket.save();

  await channel.send({
    embeds: [
      new EmbedBuilder()
        .setColor(0x57F287)
        .setTitle(`🎫 Ticket #${ticket.number} yeniden oluşturuldu`)
        .setDescription(`Yeniden açan: <@${reopenedBy}>`)
        .setTimestamp()
    ]
  });

  await postControlPanel(channel, ticket, guild, owner, dep);
  await updateTicketChannelMeta(channel, ticket, owner, dep);

  return { channel };
}

async function lockTicket({ client, ticket, lockerId }) {
  if (ticket.status === 'locked') return;
  ticket.status = 'locked';
  ticket.updatedAt = new Date();
  await ticket.save();

  const guild = client.guilds.cache.get(ticket.guildId);
  const channel = guild?.channels.cache.get(ticket.channelId);
  if (channel) {
    await channel.permissionOverwrites.edit(ticket.ownerId, { SendMessages: false }).catch(() => {});
    await channel.send({ content: 'Ticket kilitlendi. Sadece yetkililer yazabilir.' }).catch(() => {});
    const dep = await getDepartment(ticket.guildId, ticket.departmentKey);
    const owner = await client.users.fetch(ticket.ownerId).catch(() => null);
    await updateTicketChannelMeta(channel, ticket, owner, dep);
    await refreshControls(channel, ticket);
  }
}

async function unlockTicket({ client, ticket, unlockerId }) {
  if (ticket.status !== 'locked') return;
  ticket.status = 'open';
  ticket.updatedAt = new Date();
  await ticket.save();

  const guild = client.guilds.cache.get(ticket.guildId);
  const channel = guild?.channels.cache.get(ticket.channelId);
  if (channel) {
    await channel.permissionOverwrites.edit(ticket.ownerId, { SendMessages: true }).catch(() => {});
    await channel.send({ content: 'Ticket kilidi kaldırıldı.' }).catch(() => {});
    const dep = await getDepartment(ticket.guildId, ticket.departmentKey);
    const owner = await client.users.fetch(ticket.ownerId).catch(() => null);
    await updateTicketChannelMeta(channel, ticket, owner, dep);
    await refreshControls(channel, ticket);
  }
}

async function setPriority({ client, ticket, level }) {
  ticket.priority = level;
  ticket.updatedAt = new Date();
  await ticket.save();

  const guild = client.guilds.cache.get(ticket.guildId);
  const channel = guild?.channels.cache.get(ticket.channelId);
  const dep = await getDepartment(ticket.guildId, ticket.departmentKey);
  const owner = await client.users.fetch(ticket.ownerId).catch(() => null);

  if (channel) {
    await channel.send({ content: `Öncelik ${level.toUpperCase()} olarak ayarlandı.` }).catch(() => {});
    await updateTicketChannelMeta(channel, ticket, owner, dep);
  }
}

async function renameTicket({ client, ticket, newName }) {
  ticket.nameOverride = newName;
  ticket.updatedAt = new Date();
  await ticket.save();

  const guild = client.guilds.cache.get(ticket.guildId);
  const channel = guild?.channels.cache.get(ticket.channelId);
  const dep = await getDepartment(ticket.guildId, ticket.departmentKey);
  const owner = await client.users.fetch(ticket.ownerId).catch(() => null);

  if (channel) {
    await updateTicketChannelMeta(channel, ticket, owner, dep);
  }
}

async function addUser({ client, ticket, userId }) {
  const guild = client.guilds.cache.get(ticket.guildId);
  const channel = guild?.channels.cache.get(ticket.channelId);
  if (!channel) return;
  await channel.permissionOverwrites.edit(userId, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }).catch(() => {});
  await channel.send({ content: `<@${userId}> ticket'a eklendi.` }).catch(() => {});
}

async function removeUser({ client, ticket, userId }) {
  const guild = client.guilds.cache.get(ticket.guildId);
  const channel = guild?.channels.cache.get(ticket.channelId);
  if (!channel) return;
  await channel.permissionOverwrites.delete(userId).catch(() => {});
  await channel.send({ content: `<@${userId}> ticket'tan çıkarıldı.` }).catch(() => {});
}

async function addTag({ client, ticket, tag }) {
  const t = (tag || '').toLowerCase().trim().replace(/\s+/g, '-').slice(0, 20);
  if (!t) throw new Error('Geçersiz tag.');
  if (!ticket.tags.includes(t)) ticket.tags.push(t);
  ticket.updatedAt = new Date();
  await ticket.save();

  const guild = client.guilds.cache.get(ticket.guildId);
  const channel = guild?.channels.cache.get(ticket.channelId);
  const dep = await getDepartment(ticket.guildId, ticket.departmentKey);
  const owner = await client.users.fetch(ticket.ownerId).catch(() => null);
  if (channel) {
    await updateTicketChannelMeta(channel, ticket, owner, dep);
    await channel.send({ content: `Tag eklendi: ${t}` }).catch(() => {});
  }
}

async function removeTag({ client, ticket, tag }) {
  const t = (tag || '').toLowerCase().trim();
  ticket.tags = ticket.tags.filter(x => x !== t);
  ticket.updatedAt = new Date();
  await ticket.save();

  const guild = client.guilds.cache.get(ticket.guildId);
  const channel = guild?.channels.cache.get(ticket.channelId);
  const dep = await getDepartment(ticket.guildId, ticket.departmentKey);
  const owner = await client.users.fetch(ticket.ownerId).catch(() => null);
  if (channel) {
    await updateTicketChannelMeta(channel, ticket, owner, dep);
    await channel.send({ content: `Tag kaldırıldı: ${t}` }).catch(() => {});
  }
}

async function clearTags({ client, ticket }) {
  ticket.tags = [];
  ticket.updatedAt = new Date();
  await ticket.save();

  const guild = client.guilds.cache.get(ticket.guildId);
  const channel = guild?.channels.cache.get(ticket.channelId);
  const dep = await getDepartment(ticket.guildId, ticket.departmentKey);
  const owner = await client.users.fetch(ticket.ownerId).catch(() => null);
  if (channel) {
    await updateTicketChannelMeta(channel, ticket, owner, dep);
    await channel.send({ content: `Tüm taglar temizlendi.` }).catch(() => {});
  }
}

async function getTicketByChannel(channelId) {
  return await Ticket.findOne({ channelId });
}

async function refreshControls(channel, ticket) {
  await channel.send({ content: 'Kontrol paneli güncellendi.', components: [controlButtons(ticket)] }).catch(() => {});
}

function startAutoCloser(client) {
  setInterval(async () => {
    const guilds = client.guilds.cache.map(g => g.id);
    for (const guildId of guilds) {
      const cfg = await getGuildConfig(guildId);
      if (!cfg.autoCloseAfterMs || cfg.autoCloseAfterMs <= 0) continue;

      const threshold = Date.now() - cfg.autoCloseAfterMs;
      const stale = await Ticket.find({ guildId, status: { $in: ['open', 'locked'] }, lastActivityAt: { $lt: new Date(threshold) } }).limit(10);
      for (const t of stale) {
        try {
          await closeTicket({ client, ticket: t, closedBy: client.user.id, reason: 'Otomatik kapanış', deleteChannel: null });
        } catch (e) {
          // ignore
        }
      }
    }
  }, 60_000);
}

module.exports = {
  createTicket,
  closeTicket,
  reopenTicket,
  lockTicket,
  unlockTicket,
  setPriority,
  renameTicket,
  addUser,
  removeUser,
  addTag,
  removeTag,
  clearTags,
  getTicketByChannel,
  startAutoCloser,
  getGuildConfig,
  getDepartment
};